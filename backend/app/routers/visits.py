"""Field verification and offline PWA batch sync endpoints (Section 4.6)."""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import get_current_user, log_access, require_roles
from ..database import get_db
from ..models import Building, Finding, User, Visit, Ward
from ..schemas import AssignVisitRequest, BatchSyncRequest, VisitOut, VisitSubmitRequest
from ..services.sync_bus import sync_bus
from .dashboard import build_findings_list

router = APIRouter(prefix="/api/visits", tags=["visits"])

OUTCOME_TO_REVIEW = {
    "confirm": "confirmed",
    "false_positive": "false_positive",
    "need_revisit": "need_revisit",
}


@router.post("/assign/{finding_id}")
def assign_for_visit(
    finding_id: str,
    payload: AssignVisitRequest,
    user: User = Depends(require_roles("commissioner", "tax_superintendent")),
    db: Session = Depends(get_db),
):
    finding = db.get(Finding, finding_id)
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")

    finding.assigned_to = payload.inspector_id
    finding.review_status = "assigned"
    finding.reviewed_by = user.id
    db.commit()
    log_access(db, user.id, "assign_visit", "finding", {"finding_id": finding_id, "inspector_id": payload.inspector_id})
    sync_bus.publish(user.ulb_id, "visit_assigned", user.full_name, f"Assigned finding {finding_id}")
    return {"finding_id": finding.id, "review_status": finding.review_status, "assigned_to": finding.assigned_to}


@router.get("/my-queue")
def inspector_queue(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return findings assigned to inspector or flagged for verification in their ULB."""
    items = build_findings_list(db, ulb_id=user.ulb_id)
    if user.role == "inspector":
        # Show assigned items first, plus high-gap unreviewed items so inspector always has actionable work
        return [
            i
            for i in items
            if i.assigned_to == user.id or (i.status != "matched" and i.review_status in {"pending", "assigned", "need_revisit"})
        ]
    return [i for i in items if i.status != "matched"]


def _save_single_visit(db: Session, user: User, payload: VisitSubmitRequest) -> Visit:
    finding = db.get(Finding, payload.finding_id)
    if not finding:
        raise HTTPException(status_code=404, detail=f"Finding {payload.finding_id} not found")

    visit_id = payload.client_visit_id or f"vst_{uuid.uuid4().hex[:12]}"
    existing = db.get(Visit, visit_id)
    if existing:
        return existing

    visit = Visit(
        id=visit_id,
        finding_id=finding.id,
        inspector_id=user.id,
        photos=payload.photos,
        gps=payload.gps,
        measured_area=payload.measured_area,
        measured_floors=payload.measured_floors,
        measured_use=payload.measured_use,
        outcome=payload.outcome,
        notes=payload.notes,
    )
    db.add(visit)

    finding.review_status = OUTCOME_TO_REVIEW[payload.outcome]
    finding.reviewed_by = user.id
    if not finding.assigned_to:
        finding.assigned_to = user.id

    db.commit()
    db.refresh(visit)
    return visit


@router.post("/submit", response_model=VisitOut)
def submit_visit(
    payload: VisitSubmitRequest,
    user: User = Depends(require_roles("inspector", "tax_superintendent", "commissioner")),
    db: Session = Depends(get_db),
):
    visit = _save_single_visit(db, user, payload)
    log_access(db, user.id, "submit_visit", "visit", {"visit_id": visit.id, "outcome": visit.outcome})
    sync_bus.publish(user.ulb_id, "visit_submitted", user.full_name, f"Field outcome: {visit.outcome}")
    return VisitOut(
        id=visit.id,
        finding_id=visit.finding_id,
        inspector_id=visit.inspector_id,
        photos=visit.photos or [],
        gps=visit.gps,
        measured_area=visit.measured_area,
        measured_floors=visit.measured_floors,
        measured_use=visit.measured_use,
        outcome=visit.outcome,
        notes=visit.notes,
        visited_at=visit.visited_at,
    )


@router.post("/sync-batch")
def sync_offline_batch(
    payload: BatchSyncRequest,
    user: User = Depends(require_roles("inspector", "tax_superintendent", "commissioner")),
    db: Session = Depends(get_db),
):
    """Idempotent offline-first PWA sync endpoint for queued field visits."""
    synced_ids: list[str] = []
    for item in payload.visits:
        visit = _save_single_visit(db, user, item)
        synced_ids.append(visit.id)
    log_access(db, user.id, "sync_offline_visits", "visit", {"count": len(synced_ids)})
    if synced_ids:
        sync_bus.publish(user.ulb_id, "visits_synced", user.full_name, f"Synced {len(synced_ids)} offline visit(s)")
    return {"synced_count": len(synced_ids), "visit_ids": synced_ids}
