"""Dashboard query helpers and endpoints (KPIs, filtered buildings, tax config)."""

from datetime import datetime, timezone
import json
from pathlib import Path
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
import uuid
from sqlalchemy.orm import Session

from ..auth import get_current_user, log_access, require_roles
from ..config import ROOT_DIR
from ..database import get_db
from ..models import Building, Finding, Match, Property, ULB, User, Visit, Ward
from ..schemas import (
    BuildingFindingOut,
    KPIOut,
    LinkedPropertyOut,
    TaxConfigUpdate,
    UserOut,
    VisitOut,
    WardCreateRequest,
)
from ..services.sync_bus import sync_bus
from ..services.tax_gap import DEFAULT_TAX_CONFIG, recalculate_findings

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


def build_findings_list(
    db: Session,
    ulb_id: str,
    ward_id: str | None = None,
    status_filter: str | None = None,
    use_filter: str | None = None,
    min_gap: float | None = None,
    max_gap: float | None = None,
    review_status: str | None = None,
) -> list[BuildingFindingOut]:
    """Assemble full building + finding + linked properties + field visits payload."""
    q = (
        db.query(Finding, Building, Ward)
        .join(Building, Finding.building_id == Building.id)
        .join(Ward, Building.ward_id == Ward.id)
        .filter(Ward.ulb_id == ulb_id)
    )
    if ward_id and ward_id != "all":
        q = q.filter(Building.ward_id == ward_id)
    if status_filter and status_filter != "all":
        q = q.filter(Finding.status == status_filter)
    if use_filter and use_filter != "all":
        q = q.filter(Building.detected_use == use_filter)
    if min_gap is not None:
        q = q.filter(Finding.estimated_gap >= min_gap)
    if max_gap is not None:
        q = q.filter(Finding.estimated_gap <= max_gap)
    if review_status and review_status != "all":
        q = q.filter(Finding.review_status == review_status)

    rows = q.order_by(Finding.estimated_gap.desc()).all()
    results: list[BuildingFindingOut] = []

    for finding, building, ward in rows:
        matches = db.query(Match).filter(Match.building_id == building.id).all()
        linked_props: list[LinkedPropertyOut] = []
        for m in matches:
            p = db.get(Property, m.property_id)
            if p:
                linked_props.append(
                    LinkedPropertyOut(
                        id=p.id,
                        property_id=p.property_id,
                        owner=p.owner,
                        address=p.address,
                        plot_area=p.plot_area,
                        builtup_area=p.builtup_area,
                        floors=p.floors,
                        use=p.use,
                        tax_assessed=p.tax_assessed,
                        tax_paid=p.tax_paid,
                        method=m.method,
                        match_confidence=m.match_confidence,
                        score=m.score,
                    )
                )

        visits = (
            db.query(Visit)
            .filter(Visit.finding_id == finding.id)
            .order_by(Visit.visited_at.desc())
            .all()
        )
        visits_out = [
            VisitOut(
                id=v.id,
                finding_id=v.finding_id,
                inspector_id=v.inspector_id,
                photos=v.photos or [],
                gps=v.gps,
                measured_area=v.measured_area,
                measured_floors=v.measured_floors,
                measured_use=v.measured_use,
                outcome=v.outcome,
                notes=v.notes,
                visited_at=v.visited_at,
            )
            for v in visits
        ]

        results.append(
            BuildingFindingOut(
                finding_id=finding.id,
                building_id=building.id,
                ward_id=ward.id,
                ward_name=ward.name,
                geometry=building.geometry,
                centroid_lat=building.centroid_lat,
                centroid_lon=building.centroid_lon,
                detected_area=building.detected_area,
                detected_floors=building.detected_floors,
                detected_use=building.detected_use,
                confidence=building.confidence,
                imagery_date=building.imagery_date,
                source=building.source,
                previous_area=building.previous_area,
                shadow_length_m=building.shadow_length_m,
                status=finding.status,
                estimated_gap=finding.estimated_gap,
                expected_tax=finding.expected_tax,
                register_tax=finding.register_tax,
                gap_reason=finding.gap_reason,
                review_status=finding.review_status,
                reviewed_by=finding.reviewed_by,
                assigned_to=finding.assigned_to,
                linked_properties=linked_props,
                visits=visits_out,
            )
        )

    return results


def compute_kpis(db: Session, ulb_id: str, ward_id: str | None = None) -> KPIOut:
    ulb = db.get(ULB, ulb_id)
    ulb_name = ulb.name if ulb else "ULB"
    items = build_findings_list(db, ulb_id=ulb_id, ward_id=ward_id)

    total = len(items)
    missing = sum(1 for i in items if i.status == "not_in_register")
    under = sum(1 for i in items if i.status == "under_assessed")
    matched = sum(1 for i in items if i.status == "matched")
    yearly_gap = round(sum(i.estimated_gap for i in items), 2)
    expected_total = round(sum(i.expected_tax for i in items), 2)
    register_total = round(sum(i.register_tax for i in items), 2)

    confirmed = sum(1 for i in items if i.review_status == "confirmed")
    fp = sum(1 for i in items if i.review_status == "false_positive")
    verified_total = confirmed + fp
    precision = round((confirmed / verified_total) * 100, 1) if verified_total > 0 else None
    matching_rate = round(((total - missing) / total) * 100, 1) if total > 0 else 0.0

    return KPIOut(
        ulb_name=ulb_name,
        yearly_tax_gap=yearly_gap,
        expected_total_tax=expected_total,
        register_total_tax=register_total,
        total_buildings=total,
        missing_buildings=missing,
        under_assessed=under,
        matched=matched,
        matching_rate_pct=matching_rate,
        confirmed_count=confirmed,
        false_positive_count=fp,
        detection_precision_pct=precision,
    )


@router.get("/kpis", response_model=KPIOut)
def get_kpis(
    ward_id: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return compute_kpis(db, ulb_id=user.ulb_id, ward_id=ward_id)


@router.get("/wards")
def get_wards(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    wards = db.query(Ward).filter(Ward.ulb_id == user.ulb_id).all()
    return [{"id": w.id, "name": w.name, "geometry": w.geometry} for w in wards]


@router.post("/wards")
def create_ward(
    payload: WardCreateRequest,
    user: User = Depends(require_roles("commissioner", "tax_superintendent")),
    db: Session = Depends(get_db),
):
    ward = Ward(
        id=f"ward_{uuid.uuid4().hex[:8]}",
        ulb_id=user.ulb_id,
        name=payload.name.strip(),
        geometry=payload.geometry,
    )
    db.add(ward)
    db.commit()
    db.refresh(ward)
    log_access(db, user.id, "create_ward", "ward", {"ward_id": ward.id, "name": ward.name})
    sync_bus.publish(user.ulb_id, "wards_updated", user.full_name, f"Created {ward.name}")
    return {"id": ward.id, "name": ward.name, "geometry": ward.geometry}


@router.get("/buildings", response_model=list[BuildingFindingOut])
def get_buildings(
    ward_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    use: str | None = Query(default=None),
    min_gap: float | None = Query(default=None),
    max_gap: float | None = Query(default=None),
    review_status: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return build_findings_list(
        db,
        ulb_id=user.ulb_id,
        ward_id=ward_id,
        status_filter=status,
        use_filter=use,
        min_gap=min_gap,
        max_gap=max_gap,
        review_status=review_status,
    )


@router.get("/inspectors", response_model=list[UserOut])
def list_inspectors(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    inspectors = db.query(User).filter(User.ulb_id == user.ulb_id, User.role == "inspector").all()
    return [
        UserOut(id=u.id, username=u.username, full_name=u.full_name, role=u.role, ulb_id=u.ulb_id)
        for u in inspectors
    ]


@router.get("/team", response_model=list[UserOut])
def list_ulb_team(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return every registered officer and inspector in this ULB so all users see their shared team."""
    members = db.query(User).filter(User.ulb_id == user.ulb_id).order_by(User.full_name.asc()).all()
    return [
        UserOut(id=u.id, username=u.username, full_name=u.full_name, role=u.role, ulb_id=u.ulb_id)
        for u in members
    ]


@router.get("/tax-config")
def get_tax_config(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ulb = db.get(ULB, user.ulb_id)
    return {**DEFAULT_TAX_CONFIG, **(ulb.tax_config if ulb and ulb.tax_config else {})}


@router.put("/tax-config")
def update_tax_config(
    payload: TaxConfigUpdate,
    user: User = Depends(require_roles("commissioner", "tax_superintendent")),
    db: Session = Depends(get_db),
):
    ulb = db.get(ULB, user.ulb_id)
    ulb.tax_config = {**(ulb.tax_config or DEFAULT_TAX_CONFIG), **payload.model_dump()}
    db.commit()
    recalculate_findings(db, ulb_id=user.ulb_id)
    log_access(db, user.id, "update_tax_config", "ulb", {"ulb_id": user.ulb_id})
    sync_bus.publish(user.ulb_id, "tax_config_updated", user.full_name, "Updated ULB tax formula")
    return {"status": "updated", "tax_config": ulb.tax_config}


@router.post("/app-release")
async def publish_app_release(
    version: str = Form(...),
    version_code: int = Form(...),
    release_notes: str = Form(""),
    force_update: bool = Form(False),
    apk_file: UploadFile | None = File(default=None),
    user: User = Depends(require_roles("commissioner")),
    db: Session = Depends(get_db),
):
    """Publish a new KarNetra app version/APK and notify connected Web & APK users."""
    clean_version = version.strip()
    if not clean_version or version_code < 1:
        raise HTTPException(status_code=400, detail="Valid version and version_code >= 1 required")

    apk_path = ROOT_DIR / "frontend" / "public" / "downloads" / "KarNetra.apk"
    if apk_file is not None and apk_file.filename:
        if not apk_file.filename.lower().endswith(".apk"):
            raise HTTPException(status_code=400, detail="Uploaded file must be a .apk binary")
        raw = await apk_file.read()
        if not raw:
            raise HTTPException(status_code=400, detail="Uploaded APK file is empty")
        apk_path.parent.mkdir(parents=True, exist_ok=True)
        apk_path.write_bytes(raw)
        dist_apk = ROOT_DIR / "frontend" / "dist" / "downloads" / "KarNetra.apk"
        if (ROOT_DIR / "frontend" / "dist").is_dir():
            dist_apk.parent.mkdir(parents=True, exist_ok=True)
            dist_apk.write_bytes(raw)

    release_data = {
        "version": clean_version,
        "version_code": int(version_code),
        "release_notes": release_notes.strip() or f"KarNetra v{clean_version} update.",
        "apk_url": "/api/public/download-apk",
        "force_update": bool(force_update),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    release_file = ROOT_DIR / "app_release.json"
    release_file.write_text(json.dumps(release_data, indent=2), encoding="utf-8")

    log_access(db, user.id, "publish_app_release", "app", {"version": clean_version, "version_code": version_code})
    sync_bus.publish(user.ulb_id, "app_update", user.full_name, f"New App update v{clean_version} published")

    return {
        **release_data,
        "apk_available": apk_path.is_file(),
        "apk_size_bytes": apk_path.stat().st_size if apk_path.is_file() else 0,
    }
