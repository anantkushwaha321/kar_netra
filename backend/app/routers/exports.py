"""Excel and PDF Commissioner report export endpoints (Section 4.5)."""

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..auth import get_current_user, log_access
from ..database import get_db
from ..models import User
from ..services.exporter import export_findings_excel, export_findings_pdf
from .dashboard import build_findings_list, compute_kpis

router = APIRouter(prefix="/api/exports", tags=["exports"])


@router.get("/excel")
def download_excel(
    ward_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    kpis = compute_kpis(db, ulb_id=user.ulb_id, ward_id=ward_id)
    rows = build_findings_list(db, ulb_id=user.ulb_id, ward_id=ward_id, status_filter=status)
    content = export_findings_excel(kpis, rows)
    log_access(db, user.id, "export_excel", "finding", {"ward_id": ward_id, "rows": len(rows)})
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="karnetra_tax_gap_report.xlsx"'},
    )


@router.get("/pdf")
def download_pdf(
    ward_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    kpis = compute_kpis(db, ulb_id=user.ulb_id, ward_id=ward_id)
    rows = build_findings_list(db, ulb_id=user.ulb_id, ward_id=ward_id, status_filter=status)
    content = export_findings_pdf(kpis, rows)
    log_access(db, user.id, "export_pdf", "finding", {"ward_id": ward_id, "rows": len(rows)})
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="karnetra_commissioner_report.pdf"'},
    )
