"""Building detection, floor/use estimation, and change detection pipeline (Section 4.2)."""

from dataclasses import dataclass
import math
from typing import Any

import numpy as np
from PIL import Image
from shapely.geometry import Polygon, mapping, shape

SQM_TO_SQFT = 10.7639104


@dataclass
class DetectedBuilding:
    geometry: dict[str, Any]
    centroid_lat: float
    centroid_lon: float
    detected_area_sqft: float
    detected_floors: int
    detected_use: str
    confidence: float
    source: str
    shadow_length_m: float | None = None
    previous_area_sqft: float | None = None


def polygon_area_sqft(geom_dict: dict[str, Any]) -> float:
    """Approximate planar area in sq ft from WGS84 lon/lat polygon."""
    geom = shape(geom_dict)
    if geom.is_empty:
        return 0.0
    centroid = geom.centroid
    lat_rad = math.radians(centroid.y)
    meters_per_deg_lat = 111_132.92 - 559.82 * math.cos(2 * lat_rad)
    meters_per_deg_lon = 111_412.84 * math.cos(lat_rad)

    coords = list(geom.exterior.coords)
    if len(coords) < 3:
        return 0.0
    # Shoelace in local meter coordinates
    pts = [(x * meters_per_deg_lon, y * meters_per_deg_lat) for x, y in coords]
    area_sqm = 0.5 * abs(sum(pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1] for i in range(len(pts) - 1)))
    return round(area_sqm * SQM_TO_SQFT, 2)


def estimate_floors(
    shadow_length_m: float | None = None,
    solar_elevation_deg: float = 52.0,
    photogrammetry_height_m: float | None = None,
    floor_height_m: float = 3.1,
) -> tuple[int, float]:
    """
    Estimate building floor count from drone 3D photogrammetry height or shadow length.
    Returns (floors, confidence_modifier).
    """
    if photogrammetry_height_m is not None and photogrammetry_height_m > 0:
        floors = max(1, min(15, round(photogrammetry_height_m / floor_height_m)))
        return floors, 0.92

    if shadow_length_m is not None and shadow_length_m > 0:
        height_m = shadow_length_m * math.tan(math.radians(solar_elevation_deg))
        floors = max(1, min(12, round(height_m / floor_height_m)))
        return floors, 0.78

    return 1, 0.65


def classify_building_use(
    footprint_sqft: float,
    road_type: str = "residential_lane",
    has_rooftop_signage: bool = False,
    floors: int = 1,
) -> tuple[str, float]:
    """
    Heuristic + feature classifier for residential vs commercial vs mixed use.
    Matches Section 4.2 guidance: rooftop signage, plot size, and road type.
    """
    score_commercial = 0.15
    if has_rooftop_signage:
        score_commercial += 0.45
    if road_type in {"main_road", "arterial", "market_road", "commercial_street"}:
        score_commercial += 0.30
    elif road_type == "collector":
        score_commercial += 0.12
    if footprint_sqft >= 2600:
        score_commercial += 0.15
    if floors >= 3 and road_type != "residential_lane":
        score_commercial += 0.10

    if score_commercial >= 0.72:
        return "commercial", round(min(0.96, score_commercial), 2)
    if score_commercial >= 0.48:
        return "mixed", round(min(0.88, 0.65 + (score_commercial - 0.48)), 2)
    return "residential", round(min(0.95, 0.95 - score_commercial * 0.4), 2)


def detect_change_delta(current_area_sqft: float, previous_area_sqft: float | None) -> dict[str, Any]:
    """Compare current and historical footprint area to flag new construction or extensions."""
    if previous_area_sqft is None or previous_area_sqft <= 0:
        return {"changed": True, "change_type": "new_construction", "delta_sqft": current_area_sqft}
    delta = current_area_sqft - previous_area_sqft
    pct = delta / previous_area_sqft
    if pct >= 0.15 and delta >= 150:
        return {"changed": True, "change_type": "horizontal_extension", "delta_sqft": round(delta, 2)}
    return {"changed": False, "change_type": "unchanged", "delta_sqft": round(delta, 2)}


def ingest_geojson_footprints(
    geojson_fc: dict[str, Any],
    default_source: str = "open_buildings",
) -> list[DetectedBuilding]:
    """
    Ingest GeoJSON FeatureCollection (Google Open Buildings / Microsoft Footprints / OSM / SAM output)
    and enrich each polygon with floor, use, and calibrated confidence estimates.
    """
    features = geojson_fc.get("features", [])
    results: list[DetectedBuilding] = []

    for feat in features:
        geom_dict = feat.get("geometry")
        if not geom_dict or geom_dict.get("type") not in {"Polygon", "MultiPolygon"}:
            continue
        geom = shape(geom_dict)
        if geom.geom_type == "MultiPolygon":
            geom = max(geom.geoms, key=lambda g: g.area)
            geom_dict = mapping(geom)

        props = feat.get("properties") or {}
        area_sqft = float(props.get("detected_area") or polygon_area_sqft(geom_dict))
        if area_sqft < 80:
            # Filter tiny tin-shed / noise polygons below threshold (Section 12 conservative threshold)
            continue

        shadow_len = props.get("shadow_length_m")
        height_m = props.get("height_m")
        if props.get("detected_floors"):
            floors = int(props["detected_floors"])
            floor_conf = 0.88
        else:
            floors, floor_conf = estimate_floors(
                shadow_length_m=float(shadow_len) if shadow_len is not None else None,
                photogrammetry_height_m=float(height_m) if height_m is not None else None,
            )

        if props.get("detected_use"):
            use = str(props["detected_use"]).lower()
            use_conf = float(props.get("confidence", 0.85))
        else:
            use, use_conf = classify_building_use(
                footprint_sqft=area_sqft,
                road_type=str(props.get("road_type", "residential_lane")),
                has_rooftop_signage=bool(props.get("has_rooftop_signage", False)),
                floors=floors,
            )

        raw_conf = float(props.get("confidence", round((floor_conf + use_conf) / 2, 2)))
        centroid = geom.centroid
        results.append(
            DetectedBuilding(
                geometry=geom_dict,
                centroid_lat=round(centroid.y, 7),
                centroid_lon=round(centroid.x, 7),
                detected_area_sqft=round(area_sqft, 2),
                detected_floors=floors,
                detected_use=use,
                confidence=round(min(0.99, max(0.35, raw_conf)), 2),
                source=str(props.get("source", default_source)),
                shadow_length_m=float(shadow_len) if shadow_len is not None else None,
                previous_area_sqft=float(props["previous_area"]) if props.get("previous_area") else None,
            )
        )

    return results


def extract_rooftop_bboxes_from_raster(
    image_bytes: bytes,
    bounds: tuple[float, float, float, float],
    min_area_px: int = 120,
) -> list[dict[str, Any]]:
    """
    Lightweight raster building-blob extractor (NumPy connected-component bounding boxes)
    for drone orthomosaic PNG/JPEG tiles when SAM GPU weights are not attached.
    `bounds` = (min_lon, min_lat, max_lon, max_lat).
    """
    import io

    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    arr = np.asarray(img, dtype=np.float32)
    h, w, _ = arr.shape
    # Detect bright concrete/tin/terrace rooftops relative to vegetation & dark asphalt
    brightness = arr.mean(axis=2)
    green_excess = arr[:, :, 1] - 0.5 * (arr[:, :, 0] + arr[:, :, 2])
    mask = (brightness > 135.0) & (green_excess < 12.0)

    # Downsample grid for fast connected components without OpenCV dependency
    step = max(1, min(h, w) // 128)
    grid = mask[::step, ::step]
    gh, gw = grid.shape
    visited = np.zeros_like(grid, dtype=bool)
    min_lon, min_lat, max_lon, max_lat = bounds
    features: list[dict[str, Any]] = []

    for r in range(gh):
        for c in range(gw):
            if not grid[r, c] or visited[r, c]:
                continue
            stack = [(r, c)]
            visited[r, c] = True
            pixels = []
            while stack:
                cr, cc = stack.pop()
                pixels.append((cr, cc))
                for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nr, nc = cr + dr, cc + dc
                    if 0 <= nr < gh and 0 <= nc < gw and grid[nr, nc] and not visited[nr, nc]:
                        visited[nr, nc] = True
                        stack.append((nr, nc))

            if len(pixels) * (step * step) < min_area_px:
                continue
            rs = [p[0] for p in pixels]
            cs = [p[1] for p in pixels]
            r0, r1 = min(rs) * step, min(h, (max(rs) + 1) * step)
            c0, c1 = min(cs) * step, min(w, (max(cs) + 1) * step)

            lon0 = min_lon + (c0 / w) * (max_lon - min_lon)
            lon1 = min_lon + (c1 / w) * (max_lon - min_lon)
            lat1 = max_lat - (r0 / h) * (max_lat - min_lat)
            lat0 = max_lat - (r1 / h) * (max_lat - min_lat)
            poly = Polygon([(lon0, lat0), (lon1, lat0), (lon1, lat1), (lon0, lat1), (lon0, lat0)])
            features.append(
                {
                    "type": "Feature",
                    "geometry": mapping(poly),
                    "properties": {"source": "raster_prototype", "confidence": 0.74},
                }
            )
    return features
