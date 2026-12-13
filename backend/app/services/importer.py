"""Property tax register importer and data-cleaning module (Sections 4.1, 4.3, 12)."""

import csv
import io
import re
from typing import Any

from openpyxl import load_workbook

# Common Hindi / Hinglish / English municipal address abbreviations
ADDRESS_SYNONYMS: dict[str, str] = {
    "gali": "street",
    "galli": "street",
    "gl": "street",
    "st": "street",
    "lane": "street",
    "marg": "road",
    "rd": "road",
    "sadak": "road",
    "path": "road",
    "makan": "house",
    "makaan": "house",
    "mk": "house",
    "hno": "house",
    "h.no": "house",
    "plot": "plot",
    "pl": "plot",
    "bhawan": "bhavan",
    "bhavan": "bhavan",
    "nagar": "nagar",
    "ngr": "nagar",
    "col": "colony",
    "clny": "colony",
    "chk": "chowk",
    "chauk": "chowk",
    "bazar": "bazaar",
    "bazaar": "bazaar",
    "no": "",
    "number": "",
    "num": "",
    "near": "",
    "nr": "",
    "opp": "opposite",
    "khasra": "khasra",
    "kh": "khasra",
    "ward": "ward",
    "w": "ward",
    "flat": "flat",
    "flt": "flat",
    "shop": "shop",
    "dukan": "shop",
    "dukaan": "shop",
}

COLUMN_ALIASES: dict[str, str] = {
    "property_id": "property_id",
    "prop_id": "property_id",
    "pid": "property_id",
    "assessment_id": "property_id",
    "holding_no": "property_id",
    "owner": "owner",
    "owner_name": "owner",
    "kar_data": "owner",
    "address": "address",
    "pata": "address",
    "location": "address",
    "plot_area": "plot_area",
    "builtup_area": "builtup_area",
    "built_up_area": "builtup_area",
    "area_sqft": "builtup_area",
    "floors": "floors",
    "manzil": "floors",
    "use": "use",
    "usage": "use",
    "property_type": "use",
    "tax_assessed": "tax_assessed",
    "assessed_tax": "tax_assessed",
    "demand": "tax_assessed",
    "tax_paid": "tax_paid",
    "paid": "tax_paid",
    "lat": "lat",
    "latitude": "lat",
    "lon": "lon",
    "lng": "lon",
    "longitude": "lon",
    "zone": "zone",
    "age_band": "age_band",
    "ward_id": "ward_id",
    "ward": "ward_id",
}


def normalize_indian_address(address: str) -> str:
    """
    Normalize Hindi/English spelling variations so 'Gali No. 4, Makan 12'
    aligns cleanly with 'Street 4 House 12'.
    """
    if not address:
        return ""
    cleaned = address.lower().strip()
    cleaned = re.sub(r"[/,;|]+", " ", cleaned)
    cleaned = re.sub(r"\bh\.?\s*no\.?\b", "house", cleaned)
    cleaned = re.sub(r"\bno\.?\b", " ", cleaned)
    cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
    # Separate number suffixes like "4th" -> "4"
    cleaned = re.sub(r"\b(\d+)(st|nd|rd|th)\b", r"\1", cleaned)
    tokens = []
    for tok in cleaned.split():
        mapped = ADDRESS_SYNONYMS.get(tok, tok)
        if mapped:
            tokens.append(mapped)
    return " ".join(tokens)


def normalize_use_value(raw_use: str | None) -> str:
    val = (raw_use or "residential").strip().lower()
    if any(k in val for k in ("comm", "shop", "vyavsay", "dukan", "office", "hotel", "godown")):
        return "commercial"
    if any(k in val for k in ("mix", "mishrit", "res+comm")):
        return "mixed"
    return "residential"


def _to_float(value: Any, default: float = 0.0) -> float:
    if value is None or value == "":
        return default
    if isinstance(value, (int, float)):
        return float(value)
    text = re.sub(r"[^0-9.\-]", "", str(value))
    try:
        return float(text) if text else default
    except ValueError:
        return default


def _to_int(value: Any, default: int = 1) -> int:
    val = _to_float(value, float(default))
    return max(1, int(round(val)))


def parse_register_bytes(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse CSV or XLSX property tax register bytes into cleaned records."""
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else "csv"
    raw_rows: list[dict[str, Any]] = []

    if ext in {"xlsx", "xlsm"}:
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        rows_iter = ws.iter_rows(values_only=True)
        headers = [str(h or "").strip().lower().replace(" ", "_") for h in next(rows_iter, [])]
        for row in rows_iter:
            if not any(row):
                continue
            raw_rows.append({headers[i]: row[i] for i in range(min(len(headers), len(row)))})
    else:
        text = content.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        for row in reader:
            raw_rows.append({(k or "").strip().lower().replace(" ", "_"): v for k, v in row.items()})

    cleaned_records: list[dict[str, Any]] = []
    for idx, row in enumerate(raw_rows, start=1):
        mapped: dict[str, Any] = {}
        for k, v in row.items():
            canonical = COLUMN_ALIASES.get(k)
            if canonical:
                mapped[canonical] = v

        prop_id = str(mapped.get("property_id") or f"PROP-IMP-{idx:04d}").strip()
        address = str(mapped.get("address") or "").strip()
        lat = mapped.get("lat")
        lon = mapped.get("lon")
        lat_f = _to_float(lat, 0.0) if lat not in (None, "") else None
        lon_f = _to_float(lon, 0.0) if lon not in (None, "") else None
        if lat_f == 0.0:
            lat_f = None
        if lon_f == 0.0:
            lon_f = None

        cleaned_records.append(
            {
                "property_id": prop_id,
                "owner": str(mapped.get("owner") or "Unknown Owner").strip(),
                "address": address,
                "normalized_address": normalize_indian_address(address),
                "plot_area": _to_float(mapped.get("plot_area"), 0.0),
                "builtup_area": _to_float(mapped.get("builtup_area"), 0.0),
                "floors": _to_int(mapped.get("floors"), 1),
                "use": normalize_use_value(mapped.get("use")),
                "tax_assessed": _to_float(mapped.get("tax_assessed"), 0.0),
                "tax_paid": _to_float(mapped.get("tax_paid"), 0.0),
                "lat": lat_f,
                "lon": lon_f,
                "zone": str(mapped.get("zone") or "B").strip().upper(),
                "age_band": str(mapped.get("age_band") or "10_20_yrs").strip(),
                "ward_id": str(mapped.get("ward_id")).strip() if mapped.get("ward_id") else None,
            }
        )

    return cleaned_records
