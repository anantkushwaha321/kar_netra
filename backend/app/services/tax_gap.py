"""Config-driven ULB property tax gap calculator (Section 4.4)."""

import uuid

from sqlalchemy.orm import Session

from ..models import Building, Finding, Match, Property, ULB, Ward

DEFAULT_TAX_CONFIG = {
    "rate_per_sqft_residential": 2.5,
    "rate_per_sqft_commercial": 9.0,
    "rate_per_sqft_mixed": 5.5,
    "conservative_factor": 0.85,  # Section 4.4: conservative estimate so officers trust the figure
    "zone_factors": {"A": 1.25, "B": 1.0, "C": 0.80},
    "age_factors": {"0_10_yrs": 1.0, "10_20_yrs": 0.90, "20_plus_yrs": 0.80},
    "min_reportable_gap_inr": 1000.0,
}


def compute_expected_annual_tax(
    builtup_area_sqft: float,
    use: str,
    zone: str,
    age_band: str,
    tax_config: dict,
) -> float:
    """Compute annual property tax in INR using ULB-specific formula config."""
    cfg = {**DEFAULT_TAX_CONFIG, **(tax_config or {})}
    rate_key = f"rate_per_sqft_{use if use in {'residential', 'commercial', 'mixed'} else 'residential'}"
    base_rate = float(cfg.get(rate_key, cfg["rate_per_sqft_residential"]))
    zone_factor = float(cfg.get("zone_factors", {}).get(zone, 1.0))
    age_factor = float(cfg.get("age_factors", {}).get(age_band, 1.0))
    conservative = float(cfg.get("conservative_factor", 0.85))
    return round(builtup_area_sqft * base_rate * zone_factor * age_factor * conservative, 2)


def recalculate_findings(db: Session, ulb_id: str, ward_id: str | None = None) -> list[Finding]:
    """Recompute findings (status + estimated gap) for every building in the ULB/ward."""
    ulb = db.get(ULB, ulb_id)
    if not ulb:
        return []
    tax_config = ulb.tax_config or DEFAULT_TAX_CONFIG

    b_query = db.query(Building).join(Ward).filter(Ward.ulb_id == ulb_id)
    if ward_id:
        b_query = b_query.filter(Building.ward_id == ward_id)
    buildings = b_query.all()

    findings: list[Finding] = []
    min_gap = float(tax_config.get("min_reportable_gap_inr", 1000.0))

    for building in buildings:
        matches = db.query(Match).filter(Match.building_id == building.id).all()
        matched_props = [db.get(Property, m.property_id) for m in matches]
        matched_props = [p for p in matched_props if p is not None]

        detected_builtup = round(building.detected_area * building.detected_floors, 2)
        dominant_zone = matched_props[0].zone if matched_props else "B"
        dominant_age = matched_props[0].age_band if matched_props else "0_10_yrs"

        expected_tax = compute_expected_annual_tax(
            builtup_area_sqft=detected_builtup,
            use=building.detected_use,
            zone=dominant_zone,
            age_band=dominant_age,
            tax_config=tax_config,
        )

        if not matched_props:
            status = "not_in_register"
            register_tax = 0.0
            gap = expected_tax
            reason = f"Unassessed {building.detected_use} structure ({detected_builtup:,.0f} sq.ft, {building.detected_floors}F) missing from ULB register"
        else:
            # Aggregate across all properties inside the building (handles multi-flat apartments)
            register_tax = round(sum(p.tax_assessed for p in matched_props), 2)
            reg_area = sum(p.builtup_area for p in matched_props)
            reg_max_floors = max(p.floors for p in matched_props)
            reg_uses = {p.use for p in matched_props}

            # Also check if one property spans multiple buildings in a compound
            compound_buildings_count = db.query(Match).filter(Match.property_id == matched_props[0].id).count()
            if compound_buildings_count > 1 and len(matched_props) == 1:
                # Prorate register tax across compound buildings by footprint share
                register_tax = round(register_tax / compound_buildings_count, 2)

            gap = round(max(0.0, expected_tax - register_tax), 2)
            reasons: list[str] = []
            if building.detected_use == "commercial" and "commercial" not in reg_uses:
                reasons.append("Use changed residential -> commercial")
            elif building.detected_use == "mixed" and reg_uses == {"residential"}:
                reasons.append("Ground-floor commercial conversion")
            if building.detected_floors > reg_max_floors:
                reasons.append(f"Extra floor(s): {building.detected_floors}F detected vs {reg_max_floors}F in register")
            if reg_area > 0 and detected_builtup > reg_area * 1.18:
                reasons.append(f"Built-up area +{int(detected_builtup - reg_area):,} sq.ft undeclared")

            if gap >= min_gap and (reasons or gap > register_tax * 0.15):
                status = "under_assessed"
                reason = "; ".join(reasons) if reasons else "Assessed tax below conservative GIS estimate"
            else:
                status = "matched"
                gap = 0.0
                reason = "Imagery footprint, floors & use align with tax register"

        existing = db.query(Finding).filter(Finding.building_id == building.id).first()
        if existing:
            existing.status = status
            existing.estimated_gap = gap
            existing.expected_tax = expected_tax
            existing.register_tax = register_tax
            existing.gap_reason = reason
            findings.append(existing)
        else:
            finding = Finding(
                id=f"fnd_{uuid.uuid4().hex[:12]}",
                building_id=building.id,
                status=status,
                estimated_gap=gap,
                expected_tax=expected_tax,
                register_tax=register_tax,
                gap_reason=reason,
                review_status="pending",
            )
            db.add(finding)
            findings.append(finding)

    db.commit()
    return findings
