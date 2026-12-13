"""Tests for config-driven ULB tax gap calculation and detector helpers."""

from app.services.detector import classify_building_use, detect_change_delta, estimate_floors
from app.services.tax_gap import DEFAULT_TAX_CONFIG, compute_expected_annual_tax


def test_conservative_tax_formula():
    tax = compute_expected_annual_tax(
        builtup_area_sqft=1000.0,
        use="commercial",
        zone="A",
        age_band="0_10_yrs",
        tax_config=DEFAULT_TAX_CONFIG,
    )
    # 1000 * 9.0 * 1.25 * 1.0 * 0.85 = 9562.5
    assert tax == 9562.5


def test_detector_floors_use_and_change():
    floors, conf = estimate_floors(photogrammetry_height_m=9.3)
    assert floors == 3
    assert conf > 0.85

    use, use_conf = classify_building_use(footprint_sqft=3000, road_type="market_road", has_rooftop_signage=True, floors=3)
    assert use == "commercial"
    assert use_conf >= 0.72

    chg = detect_change_delta(1800.0, 950.0)
    assert chg["changed"] is True
    assert chg["change_type"] == "horizontal_extension"
