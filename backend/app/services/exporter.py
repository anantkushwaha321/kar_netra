"""Excel and PDF report exporter for Municipal Commissioners (Section 4.5)."""

import io
from typing import Iterable

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..schemas import BuildingFindingOut, KPIOut


def export_findings_excel(kpis: KPIOut, rows: Iterable[BuildingFindingOut]) -> bytes:
    """Generate formatted Excel workbook with KPI summary sheet and ranked gap register."""
    wb = Workbook()
    ws_sum = wb.active
    ws_sum.title = "Commissioner Summary"

    navy_fill = PatternFill(start_color="12263A", end_color="12263A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    title_font = Font(color="12263A", bold=True, size=15)

    ws_sum["A1"] = f"KarNetra Revenue Audit Summary — {kpis.ulb_name}"
    ws_sum["A1"].font = title_font

    summary_rows = [
        ("Yearly Tax Gap Identified (INR)", f"₹{kpis.yearly_tax_gap:,.0f}"),
        ("Expected Annual Tax (Conservative)", f"₹{kpis.expected_total_tax:,.0f}"),
        ("Current Register Assessed Tax", f"₹{kpis.register_total_tax:,.0f}"),
        ("Total Buildings Analysed", kpis.total_buildings),
        ("Not in Register (Unassessed)", kpis.missing_buildings),
        ("Under-assessed Buildings", kpis.under_assessed),
        ("Matched Buildings", kpis.matched),
        ("Matching Rate (%)", f"{kpis.matching_rate_pct:.1f}%"),
        ("Confirmed by Field Inspectors", kpis.confirmed_count),
        ("False Positives", kpis.false_positive_count),
    ]
    for idx, (label, val) in enumerate(summary_rows, start=3):
        ws_sum.cell(row=idx, column=1, value=label).font = Font(bold=True)
        ws_sum.cell(row=idx, column=2, value=val)
    ws_sum.column_dimensions["A"].width = 40
    ws_sum.column_dimensions["B"].width = 24

    ws = wb.create_sheet(title="Ranked Property Gaps")
    headers = [
        "Building ID",
        "Ward",
        "Status",
        "Yearly Gap (INR)",
        "Expected Tax (INR)",
        "Register Tax (INR)",
        "Detected Area (sq.ft)",
        "Detected Floors",
        "Detected Use",
        "Confidence",
        "Linked Property ID(s)",
        "Owner / Address",
        "Review Status",
        "Gap Reason",
    ]
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col_idx, value=h)
        cell.fill = navy_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")

    for r_idx, item in enumerate(rows, start=2):
        prop_ids = ", ".join(p.property_id for p in item.linked_properties) or "—"
        owner_addr = (
            "; ".join(f"{p.owner} ({p.address})" for p in item.linked_properties)
            or f"GPS {item.centroid_lat:.5f}, {item.centroid_lon:.5f}"
        )
        vals = [
            item.building_id,
            item.ward_name,
            item.status.replace("_", " ").title(),
            round(item.estimated_gap, 2),
            round(item.expected_tax, 2),
            round(item.register_tax, 2),
            round(item.detected_area, 1),
            item.detected_floors,
            item.detected_use.title(),
            f"{int(item.confidence * 100)}%",
            prop_ids,
            owner_addr,
            item.review_status.replace("_", " ").title(),
            item.gap_reason,
        ]
        for c_idx, val in enumerate(vals, start=1):
            ws.cell(row=r_idx, column=c_idx, value=val)

    for col in ws.columns:
        max_len = max(len(str(c.value or "")) for c in col)
        ws.column_dimensions[col[0].column_letter].width = min(44, max(14, max_len + 3))

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_findings_pdf(kpis: KPIOut, rows: list[BuildingFindingOut]) -> bytes:
    """Generate landscape A4 PDF audit report for Commissioner review."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=24, rightMargin=24, topMargin=24, bottomMargin=24)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph(f"<b>KarNetra GIS + AI Property Tax Audit Report — {kpis.ulb_name}</b>", styles["Title"]))
    elements.append(
        Paragraph(
            f"Yearly Leakage Identified: <b>Rs. {kpis.yearly_tax_gap:,.0f}</b> | "
            f"Missing: <b>{kpis.missing_buildings}</b> | "
            f"Under-assessed: <b>{kpis.under_assessed}</b> | "
            f"Matched: <b>{kpis.matched}</b> ({kpis.matching_rate_pct:.1f}% match rate)",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 14))

    table_data = [
        ["Building", "Ward", "Status", "Gap (INR)", "Expected", "Register", "Area/Flr/Use", "Review", "Reason"]
    ]
    for item in rows[:45]:
        table_data.append(
            [
                item.building_id,
                item.ward_name,
                item.status.replace("_", " ").title(),
                f"Rs. {item.estimated_gap:,.0f}",
                f"Rs. {item.expected_tax:,.0f}",
                f"Rs. {item.register_tax:,.0f}",
                f"{int(item.detected_area)} sf / {item.detected_floors}F / {item.detected_use[:4]}",
                item.review_status.replace("_", " ").title(),
                item.gap_reason[:62],
            ]
        )

    tbl = Table(table_data, repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#12263A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5F3")]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    elements.append(tbl)
    doc.build(elements)
    return buf.getvalue()
