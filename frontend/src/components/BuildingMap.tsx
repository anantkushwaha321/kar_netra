import { useEffect, useMemo, useRef } from 'react';
import { Map, NavigationControl, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { BuildingFinding, GeoJsonFeatureCollection, Language, Ward } from '../types';
import { TRANSLATIONS } from '../i18n';

setWorkerUrl(workerUrl);

interface Props {
  buildings: BuildingFinding[];
  wards: Ward[];
  selectedBuildingId: string | null;
  onSelectBuilding: (b: BuildingFinding) => void;
  isDark: boolean;
  lang: Language;
}

export function BuildingMap({
  buildings,
  wards,
  selectedBuildingId,
  onSelectBuilding,
  isDark,
  lang,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const onSelectRef = useRef(onSelectBuilding);
  const buildingsRef = useRef(buildings);

  onSelectRef.current = onSelectBuilding;
  buildingsRef.current = buildings;

  const buildingsGeoJson = useMemo<GeoJsonFeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: buildings.map((b) => ({
        type: 'Feature',
        id: b.building_id,
        geometry: b.geometry,
        properties: {
          building_id: b.building_id,
          status: b.status,
          estimated_gap: b.estimated_gap,
          selected: b.building_id === selectedBuildingId ? 1 : 0,
        },
      })),
    }),
    [buildings, selectedBuildingId]
  );

  const wardsGeoJson = useMemo<GeoJsonFeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: wards.map((w) => ({
        type: 'Feature',
        geometry: w.geometry,
        properties: { id: w.id, name: w.name },
      })),
    }),
    [wards]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap',
          },
        },
        layers: [
          {
            id: 'osm-tiles',
            type: 'raster',
            source: 'osm',
            paint: {
              'raster-saturation': -0.55,
              'raster-brightness-max': isDark ? 0.45 : 0.96,
              'raster-brightness-min': isDark ? 0.05 : 0.0,
            },
          },
        ],
      },
      center: [78.9629, 20.5937],
      zoom: 4.3,
    });

    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    map.on('load', () => {
      map.addSource('wards-src', { type: 'geojson', data: wardsGeoJson as Parameters<GeoJSONSource['setData']>[0] });
      map.addLayer({
        id: 'wards-outline',
        type: 'line',
        source: 'wards-src',
        paint: {
          'line-color': '#12263A',
          'line-width': 2,
          'line-dasharray': [3, 2],
          'line-opacity': 0.7,
        },
      });

      map.addSource('buildings-src', { type: 'geojson', data: buildingsGeoJson as Parameters<GeoJSONSource['setData']>[0] });
      map.addLayer({
        id: 'buildings-fill',
        type: 'fill',
        source: 'buildings-src',
        paint: {
          'fill-color': [
            'match',
            ['get', 'status'],
            'matched',
            '#2F8F83',
            'under_assessed',
            '#E8A317',
            'not_in_register',
            '#C8283D',
            '#2F8F83',
          ],
          'fill-opacity': ['case', ['==', ['get', 'selected'], 1], 0.92, 0.72],
        },
      });

      map.addLayer({
        id: 'buildings-outline',
        type: 'line',
        source: 'buildings-src',
        paint: {
          'line-color': ['case', ['==', ['get', 'selected'], 1], '#12263A', '#FFFFFF'],
          'line-width': ['case', ['==', ['get', 'selected'], 1], 3.2, 1.2],
        },
      });

      map.on('click', 'buildings-fill', (e: MapLayerMouseEvent) => {
        const feat = e.features?.[0];
        const bid = feat?.properties?.building_id;
        const found = buildingsRef.current.find((b) => b.building_id === bid);
        if (found) onSelectRef.current(found);
      });

      map.on('mouseenter', 'buildings-fill', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'buildings-fill', () => {
        map.getCanvas().style.cursor = '';
      });
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const bSrc = map.getSource('buildings-src') as GeoJSONSource | undefined;
    if (bSrc) bSrc.setData(buildingsGeoJson as Parameters<GeoJSONSource['setData']>[0]);
    const wSrc = map.getSource('wards-src') as GeoJSONSource | undefined;
    if (wSrc) wSrc.setData(wardsGeoJson as Parameters<GeoJSONSource['setData']>[0]);
    if (buildings.length > 0 && !selectedBuildingId) {
      const b0 = buildings[0];
      map.jumpTo({ center: [b0.centroid_lon, b0.centroid_lat], zoom: 16.1 });
    }
  }, [buildingsGeoJson, wardsGeoJson, buildings, selectedBuildingId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer('osm-tiles')) return;
    map.setPaintProperty('osm-tiles', 'raster-brightness-max', isDark ? 0.42 : 0.96);
    map.setPaintProperty('osm-tiles', 'raster-brightness-min', isDark ? 0.05 : 0.0);
  }, [isDark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedBuildingId) return;
    const b = buildings.find((item) => item.building_id === selectedBuildingId);
    if (!b) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.flyTo({
      center: [b.centroid_lon, b.centroid_lat],
      zoom: Math.max(map.getZoom(), 16.8),
      duration: prefersReduced ? 0 : 450,
    });
  }, [selectedBuildingId, buildings]);

  const t = TRANSLATIONS[lang];

  return (
    <div
      className="relative h-[420px] lg:h-[540px] w-full overflow-hidden rounded-[20px]"
      style={{ border: '1px solid var(--ed-ln)', background: 'var(--ed-surface)' }}
    >
      <div ref={containerRef} className="h-full w-full" aria-label="Ward Property Tax GIS Map" />

      {buildings.length === 0 && (
        <div
          className="pointer-events-none absolute top-4 left-4 z-10 rounded-full px-3.5 py-1.5 font-mono-label"
          style={{
            fontSize: '0.68rem',
            border: '1px solid var(--ed-ln)',
            background: 'var(--ed-bg)',
            color: 'var(--ed-mut)',
          }}
        >
          No parcel polygons loaded yet
        </div>
      )}

      {/* Colour + text label legend */}
      <div
        className="pointer-events-auto absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-full px-3.5 py-2 font-mono-label shadow-sm backdrop-blur"
        style={{
          fontSize: '0.68rem',
          border: '1px solid var(--ed-ln)',
          background: 'var(--ed-bg)',
          color: 'var(--ed-fg)',
        }}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C8283D]" aria-hidden="true" />
          {t.statusNotInRegister}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#E8A317]" aria-hidden="true" />
          {t.statusUnderAssessed}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#2F8F83]" aria-hidden="true" />
          {t.statusMatched}
        </span>
      </div>
    </div>
  );
}
