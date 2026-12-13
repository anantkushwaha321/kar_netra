"""Public non-sensitive aggregate metrics and demo inquiry endpoints."""

import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import ROOT_DIR
from ..database import get_db
from ..models import Building, DemoRequest, Finding, Property, ULB, User, Visit, Ward
from ..schemas import DemoRequestCreate, PublicStatsOut
from ..services.sync_bus import sync_bus

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/stats", response_model=PublicStatsOut)
def get_public_stats(db: Session = Depends(get_db)):
    """Return real aggregate database counts for the public landing page."""
    wards_mapped = db.query(func.count(Ward.id)).scalar() or 0
    properties_scanned = db.query(func.count(Property.id)).scalar() or 0
    field_audits_done = db.query(func.count(Visit.id)).scalar() or 0
    leakage_flagged_inr = float(db.query(func.coalesce(func.sum(Finding.estimated_gap), 0.0)).scalar() or 0.0)
    expected_total_tax = float(db.query(func.coalesce(func.sum(Finding.expected_tax), 0.0)).scalar() or 0.0)
    register_total_tax = float(db.query(func.coalesce(func.sum(Finding.register_tax), 0.0)).scalar() or 0.0)

    matched_count = db.query(func.count(Finding.id)).filter(Finding.status == "matched").scalar() or 0
    under_assessed_count = db.query(func.count(Finding.id)).filter(Finding.status == "under_assessed").scalar() or 0
    not_in_register_count = db.query(func.count(Finding.id)).filter(Finding.status == "not_in_register").scalar() or 0

    return PublicStatsOut(
        wards_mapped=int(wards_mapped),
        properties_scanned=int(properties_scanned),
        leakage_flagged_inr=round(leakage_flagged_inr, 2),
        field_audits_done=int(field_audits_done),
        matched_count=int(matched_count),
        under_assessed_count=int(under_assessed_count),
        not_in_register_count=int(not_in_register_count),
        expected_total_tax=round(expected_total_tax, 2),
        register_total_tax=round(register_total_tax, 2),
    )


@router.get("/ulbs")
def list_public_ulbs(db: Session = Depends(get_db)):
    """List existing ULB workspaces so new team members can join the shared municipality."""
    ulbs = db.query(ULB).order_by(ULB.created_at.asc()).all()
    results = []
    for u in ulbs:
        ward_count = db.query(func.count(Ward.id)).filter(Ward.ulb_id == u.id).scalar() or 0
        building_count = (
            db.query(func.count(Building.id)).join(Ward).filter(Ward.ulb_id == u.id).scalar() or 0
        )
        member_count = db.query(func.count(User.id)).filter(User.ulb_id == u.id).scalar() or 0
        results.append(
            {
                "id": u.id,
                "name": u.name,
                "state": u.state,
                "ward_count": int(ward_count),
                "building_count": int(building_count),
                "member_count": int(member_count),
            }
        )
    return results


@router.post("/demo-request")
def create_demo_request(payload: DemoRequestCreate, db: Session = Depends(get_db)):
    """Store incoming municipal pilot/demo inquiry email in the database."""
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Valid email address required")

    entry = DemoRequest(id=f"req_{uuid.uuid4().hex[:10]}", email=email)
    db.add(entry)
    db.commit()
    return {"status": "recorded", "id": entry.id, "email": entry.email}


@router.get("/download-apk")
def download_android_apk():
    """Serve the built KarNetra Android APK for direct installation."""
    apk_path = ROOT_DIR / "frontend" / "public" / "downloads" / "KarNetra.apk"
    if not apk_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Android APK has not been built yet",
        )
    return FileResponse(
        path=apk_path,
        media_type="application/vnd.android.package-archive",
        filename="KarNetra.apk",
    )


@router.get("/app-version")
def get_app_version():
    """Return latest app release metadata so installed APKs and PWAs can detect updates."""
    release_file = ROOT_DIR / "app_release.json"
    data = {
        "version": "1.0.0",
        "version_code": 1,
        "release_notes": "Initial KarNetra release.",
        "apk_url": "/api/public/download-apk",
        "force_update": False,
        "updated_at": "",
    }
    if release_file.is_file():
        try:
            loaded = json.loads(release_file.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data.update(loaded)
        except Exception:
            pass

    apk_path = ROOT_DIR / "frontend" / "public" / "downloads" / "KarNetra.apk"
    data["apk_available"] = apk_path.is_file()
    data["apk_size_bytes"] = apk_path.stat().st_size if apk_path.is_file() else 0
    return data
