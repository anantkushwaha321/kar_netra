"""Tests for Hindi/English address normalization, spatial join, and fuzzy matching."""

from app.services.importer import normalize_indian_address
from app.services.matcher import run_matching_engine
from app.database import Base
from app.models import Building, Property, ULB, Ward
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


def test_hindi_english_address_normalization():
    a1 = normalize_indian_address("Gali No. 4, Civil Lines, Makan 104")
    a2 = normalize_indian_address("Street 4 Civil Lines House 104")
    assert a1 == a2
    assert "street 4" in a1
    assert "house 104" in a1


def test_spatial_multi_flat_and_fuzzy_matching():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    db = Session()

    db.add(ULB(id="u1", name="Test ULB", state="MP", tax_config={}))
    db.add(
        Ward(
            id="w1",
            ulb_id="u1",
            name="Ward 1",
            geometry={"type": "Polygon", "coordinates": [[[75.0, 23.0], [75.1, 23.0], [75.1, 23.1], [75.0, 23.1], [75.0, 23.0]]]},
        )
    )
    # Building 1: multi-flat polygon
    db.add(
        Building(
            id="b1",
            ward_id="w1",
            geometry={"type": "Polygon", "coordinates": [[[75.01, 23.01], [75.02, 23.01], [75.02, 23.02], [75.01, 23.02], [75.01, 23.01]]]},
            centroid_lat=23.015,
            centroid_lon=75.015,
            detected_area=2000.0,
            detected_floors=3,
            detected_use="residential",
            confidence=0.92,
            imagery_date="2026-10-01",
            source="test",
        )
    )
    # Building 2: no GPS on property, relies on fuzzy Hindi/English address
    db.add(
        Building(
            id="b2",
            ward_id="w1",
            geometry={"type": "Polygon", "coordinates": [[[75.05, 23.05], [75.06, 23.05], [75.06, 23.06], [75.05, 23.06], [75.05, 23.05]]]},
            centroid_lat=23.055,
            centroid_lon=75.055,
            detected_area=1200.0,
            detected_floors=1,
            detected_use="residential",
            confidence=0.9,
            imagery_date="2026-10-01",
            source="test",
        )
    )
    db.add_all(
        [
            Property(
                id="p1",
                ulb_id="u1",
                ward_id="w1",
                property_id="P-101",
                owner="A",
                address="Flat 101 Block A",
                normalized_address="flat 101 block a",
                builtup_area=1800,
                floors=3,
                use="residential",
                tax_assessed=4000,
                lat=23.015,
                lon=75.015,
            ),
            Property(
                id="p2",
                ulb_id="u1",
                ward_id="w1",
                property_id="P-102",
                owner="B",
                address="Flat 201 Block A",
                normalized_address="flat 201 block a",
                builtup_area=1800,
                floors=3,
                use="residential",
                tax_assessed=4000,
                lat=23.015,
                lon=75.015,
            ),
            Property(
                id="p3",
                ulb_id="u1",
                ward_id="w1",
                property_id="P-201",
                owner="C",
                address="Street 4, H.No. 19, Sadar",
                normalized_address=normalize_indian_address("Street 4, H.No. 19, Sadar"),
                builtup_area=1200,
                floors=1,
                use="residential",
                tax_assessed=2500,
                lat=None,
                lon=None,
            ),
        ]
    )
    db.commit()

    matches = run_matching_engine(db, "u1", building_address_hints={"b2": "Gali No. 4 Makan 19 Sadar"})
    assert len(matches) == 3
    b1_matches = [m for m in matches if m.building_id == "b1"]
    b2_matches = [m for m in matches if m.building_id == "b2"]
    assert len(b1_matches) == 2
    assert len(b2_matches) == 1
    assert b2_matches[0].method == "address_fuzzy_hi_en"
