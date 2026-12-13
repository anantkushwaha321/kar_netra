"""Matching engine linking detected building polygons to ULB property register records (Section 4.3)."""

from dataclasses import dataclass
import uuid

from rapidfuzz import fuzz
from shapely.geometry import Point, shape
from sqlalchemy.orm import Session

from ..models import Building, Match, Property
from .importer import normalize_indian_address


@dataclass
class MatchCandidate:
    property_row: Property
    building_row: Building
    method: str
    confidence_tier: str  # high, medium, low
    score: float


def _confidence_tier(score: float) -> str:
    if score >= 0.85:
        return "high"
    if score >= 0.65:
        return "medium"
    return "low"


def run_matching_engine(
    db: Session,
    ulb_id: str,
    ward_id: str | None = None,
    building_address_hints: dict[str, str] | None = None,
) -> list[Match]:
    """
    Match properties to building polygons:
    1. Spatial join (Point-in-Polygon, plus 6m GPS drift buffer)
    2. Address fuzzy matching (Hindi/English normalized tokens via RapidFuzz)
    Handles 1-building-to-many-properties (flats) and 1-property-to-many-buildings (compounds).
    """
    b_query = db.query(Building)
    if ward_id:
        b_query = b_query.filter(Building.ward_id == ward_id)
    buildings = b_query.all()

    p_query = db.query(Property).filter(Property.ulb_id == ulb_id)
    if ward_id:
        p_query = p_query.filter((Property.ward_id == ward_id) | (Property.ward_id.is_(None)))
    properties = p_query.all()

    # Clear existing matches for scoped buildings so re-runs stay idempotent
    building_ids = [b.id for b in buildings]
    if building_ids:
        db.query(Match).filter(Match.building_id.in_(building_ids)).delete(synchronize_session=False)

    b_geoms = {b.id: shape(b.geometry) for b in buildings}
    # ~0.00006 deg is ~6.5m tolerance for consumer GPS / parcel centroid drift
    b_buffered = {bid: geom.buffer(0.00006) for bid, geom in b_geoms.items()}

    hints = building_address_hints or {}
    created_matches: list[Match] = []
    matched_prop_ids: set[str] = set()

    # Step 1: Spatial join (supports multi-flat buildings naturally: multiple properties can fall in 1 polygon)
    for prop in properties:
        if prop.lat is None or prop.lon is None:
            continue
        pt = Point(prop.lon, prop.lat)

        exact_hits = [b for b in buildings if b_geoms[b.id].contains(pt)]
        if exact_hits:
            for b in exact_hits:
                m = Match(
                    id=f"m_{uuid.uuid4().hex[:12]}",
                    property_id=prop.id,
                    building_id=b.id,
                    method="spatial_contains",
                    match_confidence="high",
                    score=0.96,
                )
                db.add(m)
                created_matches.append(m)
            matched_prop_ids.add(prop.id)
            continue

        # Near-boundary GPS drift check
        near_hits = [b for b in buildings if b_buffered[b.id].contains(pt)]
        if near_hits:
            best_b = min(near_hits, key=lambda b: b_geoms[b.id].distance(pt))
            dist_deg = b_geoms[best_b.id].distance(pt)
            score = round(max(0.68, 0.90 - dist_deg * 3000), 2)
            m = Match(
                id=f"m_{uuid.uuid4().hex[:12]}",
                property_id=prop.id,
                building_id=best_b.id,
                method="spatial_nearest_6m",
                match_confidence=_confidence_tier(score),
                score=score,
            )
            db.add(m)
            created_matches.append(m)
            matched_prop_ids.add(prop.id)

    # Step 2: Address fuzzy matching (for properties without coordinates or outside polygons)
    normalized_hints = {bid: normalize_indian_address(addr) for bid, addr in hints.items() if addr}
    if normalized_hints:
        for prop in properties:
            if prop.id in matched_prop_ids:
                continue
            prop_norm = prop.normalized_address or normalize_indian_address(prop.address)
            if not prop_norm:
                continue

            best_bid = None
            best_score = 0.0
            for bid, b_norm in normalized_hints.items():
                if not b_norm:
                    continue
                token_score = fuzz.token_sort_ratio(prop_norm, b_norm) / 100.0
                partial = fuzz.partial_ratio(prop_norm, b_norm) / 100.0
                area_bonus = 0.0
                b_obj = next((x for x in buildings if x.id == bid), None)
                if b_obj and prop.builtup_area > 0:
                    ratio = min(prop.builtup_area, b_obj.detected_area * b_obj.detected_floors) / max(
                        prop.builtup_area, b_obj.detected_area * b_obj.detected_floors
                    )
                    if ratio >= 0.75:
                        area_bonus = 0.05
                combined = round(min(0.95, 0.7 * token_score + 0.3 * partial + area_bonus), 2)
                if combined > best_score:
                    best_score = combined
                    best_bid = bid

            if best_bid and best_score >= 0.55:
                m = Match(
                    id=f"m_{uuid.uuid4().hex[:12]}",
                    property_id=prop.id,
                    building_id=best_bid,
                    method="address_fuzzy_hi_en",
                    match_confidence=_confidence_tier(best_score),
                    score=best_score,
                )
                db.add(m)
                created_matches.append(m)
                matched_prop_ids.add(prop.id)

    db.commit()
    return created_matches
