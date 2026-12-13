"""Pipeline ingestion endpoints: CSV/Excel tax register, GeoJSON/raster footprints, matching."""

from datetime import date
import json
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..auth import log_access, require_roles
from ..database import get_db
from ..models import Building, Property, User, Ward
from ..services.detector import extract_rooftop_bboxes_from_raster, ingest_geojson_footprints
from ..services.importer import parse_register_bytes
from ..services.matcher import run_matching_engine
from ..services.sync_bus import sync_bus
from ..services.tax_gap import recalculate_findings

router = APIRouter(prefix="/api/pipeline", tags=["pipeline"])


@router.post("/import-register")
async def import_register(
    file: UploadFile = File(...),
    user: User = Depends(require_roles("commissioner", "tax_superintendent")),
    db: Session = Depends(get_db),
):
    """Upload CSV or Excel ULB property tax register, clean records, and re-run matching + gap."""
    content = await file.read()
    records = parse_register_bytes(file.filename or "register.csv", content)
    if not records:
        raise HTTPException(status_code=400, detail="No valid property records parsed from file")

    inserted = 0
    updated = 0
    for rec in records:
        existing = (
            db.query(Property)
            .filter(Property.ulb_id == user.ulb_id, Property.property_id == rec["property_id"])
            .first()
        )
        if existing:
            for k, v in rec.items():
                setattr(existing, k, v)
            updated += 1
        else:
            db.add(Property(id=f"prop_{uuid.uuid4().hex[:10]}", ulb_id=user.ulb_id, **rec))
            inserted += 1
    db.commit()

    matches = run_matching_engine(db, ulb_id=user.ulb_id)
    findings = recalculate_findings(db, ulb_id=user.ulb_id)
    log_access(
        db,
        user.id,
        "import_register",
        "property",
        {"filename": file.filename, "inserted": inserted, "updated": updated},
    )
    sync_bus.publish(
        user.ulb_id,
        "register_imported",
        user.full_name,
        f"Imported register ({inserted} new, {updated} updated)",
    )
    return {
        "inserted": inserted,
        "updated": updated,
        "matches_created": len(matches),
        "findings_updated": len(findings),
    }


@router.post("/ingest-footprints")
async def ingest_footprints(
    file: UploadFile = File(...),
    ward_id: str | None = Form(default=None),
    ward_name: str = Form(default="Primary Audit Ward"),
    imagery_date: str = Form(default_factory=lambda: date.today().isoformat()),
    bounds_json: str | None = Form(default=None),
    user: User = Depends(require_roles("commissioner", "tax_superintendent")),
    db: Session = Depends(get_db),
):
    """
    Ingest GeoJSON building footprints (Open Buildings / OSM / SAM output)
    OR a drone orthomosaic PNG/JPEG with bounding box to extract rooftop polygons.
    """
    content = await file.read()
    fname = (file.filename or "").lower()

    if fname.endswith((".png", ".jpg", ".jpeg")):
        if not bounds_json:
            raise HTTPException(status_code=400, detail="bounds_json [min_lon,min_lat,max_lon,max_lat] required for raster")
        bounds = tuple(json.loads(bounds_json))
        features = extract_rooftop_bboxes_from_raster(content, bounds)  # type: ignore[arg-type]
        fc = {"type": "FeatureCollection", "features": features}
        detected = ingest_geojson_footprints(fc, default_source="drone_raster")
    else:
        fc = json.loads(content.decode("utf-8"))
        detected = ingest_geojson_footprints(fc, default_source="geojson_import")

    if not detected:
        raise HTTPException(status_code=400, detail="No valid building polygons detected in uploaded file")

    target_ward = db.get(Ward, ward_id) if ward_id else None
    if not target_ward:
        target_ward = db.query(Ward).filter(Ward.ulb_id == user.ulb_id).first()
    if not target_ward:
        lons = [d.centroid_lon for d in detected]
        lats = [d.centroid_lat for d in detected]
        pad = 0.001
        min_lon, max_lon = min(lons) - pad, max(lons) + pad
        min_lat, max_lat = min(lats) - pad, max(lats) + pad
        target_ward = Ward(
            id=ward_id or f"ward_{uuid.uuid4().hex[:8]}",
            ulb_id=user.ulb_id,
            name=ward_name.strip() or "Primary Audit Ward",
            geometry={
                "type": "Polygon",
                "coordinates": [[[min_lon, min_lat], [max_lon, min_lat], [max_lon, max_lat], [min_lon, max_lat], [min_lon, min_lat]]],
            },
        )
        db.add(target_ward)
        db.flush()

    resolved_ward_id = target_ward.id
    added = 0
    for item in detected:
        bid = f"BLD-{uuid.uuid4().hex[:6].upper()}"
        db.add(
            Building(
                id=bid,
                ward_id=resolved_ward_id,
                geometry=item.geometry,
                centroid_lat=item.centroid_lat,
                centroid_lon=item.centroid_lon,
                detected_area=item.detected_area_sqft,
                detected_floors=item.detected_floors,
                detected_use=item.detected_use,
                confidence=item.confidence,
                imagery_date=imagery_date,
                source=item.source,
                previous_area=item.previous_area_sqft,
                shadow_length_m=item.shadow_length_m,
            )
        )
        added += 1
    db.commit()

    matches = run_matching_engine(db, ulb_id=user.ulb_id, ward_id=resolved_ward_id)
    findings = recalculate_findings(db, ulb_id=user.ulb_id, ward_id=resolved_ward_id)
    log_access(db, user.id, "ingest_footprints", "building", {"ward_id": resolved_ward_id, "added": added})
    sync_bus.publish(
        user.ulb_id,
        "footprints_ingested",
        user.full_name,
        f"Uploaded {added} building footprints",
    )
    return {"ward_id": resolved_ward_id, "buildings_added": added, "matches": len(matches), "findings": len(findings)}


@router.post("/run-matching")
def trigger_matching(
    ward_id: str | None = None,
    user: User = Depends(require_roles("commissioner", "tax_superintendent")),
    db: Session = Depends(get_db),
):
    matches = run_matching_engine(db, ulb_id=user.ulb_id, ward_id=ward_id)
    findings = recalculate_findings(db, ulb_id=user.ulb_id, ward_id=ward_id)
    sync_bus.publish(user.ulb_id, "matching_ran", user.full_name, f"Matched {len(matches)} records")
    return {"matches": len(matches), "findings": len(findings)}
