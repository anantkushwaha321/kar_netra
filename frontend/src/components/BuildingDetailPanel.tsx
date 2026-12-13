import { useEffect, useState } from 'react';
import { ClipboardCheck, MapPin, ShieldAlert, UserCheck } from 'lucide-react';
import type { BuildingFinding, Language, Role, User } from '../types';
import { TRANSLATIONS } from '../i18n';
import { StatusBadge } from './StatusBadge';

interface Props {
  building: BuildingFinding | null;
  lang: Language;
  role: Role;
  inspectors: User[];
  onAssignVisit: (findingId: string, inspectorId?: string) => Promise<void>;
  onOpenFieldForm: (b: BuildingFinding) => void;
  assigningId: string | null;
}

const STATUS_HEX = {
  matched: '#2F8F83',
  under_assessed: '#E8A317',
  not_in_register: '#C8283D',
};

export function BuildingDetailPanel({
  building,
  lang,
  role,
  inspectors,
  onAssignVisit,
  onOpenFieldForm,
  assigningId,
}: Props) {
  const t = TRANSLATIONS[lang];
  const [selectedInspectorId, setSelectedInspectorId] = useState<string>('');

  useEffect(() => {
    if (inspectors.length > 0 && !inspectors.some((i) => i.id === selectedInspectorId)) {
      setSelectedInspectorId(inspectors[0].id);
    }
  }, [inspectors, selectedInspectorId]);

  if (!building) {
    return (
      <aside
        className="flex h-[420px] lg:h-[540px] flex-col items-center justify-center rounded-[20px] p-6 text-center"
        style={{ border: '1px solid var(--ed-ln)' }}
      >
        <MapPin className="mb-3 h-8 w-8 opacity-50" />
        <h3 className="font-display text-xl font-medium">{t.buildingDetail}</h3>
        <p className="mt-1 max-w-xs text-sm" style={{ color: 'var(--ed-mut)' }}>
          {t.selectBuildingPrompt}
        </p>
      </aside>
    );
  }

  const regArea = building.linked_properties.reduce((sum, p) => sum + p.builtup_area, 0);
  const regFloors = building.linked_properties.length
    ? Math.max(...building.linked_properties.map((p) => p.floors))
    : 0;
  const regUses = Array.from(new Set(building.linked_properties.map((p) => p.use))).join(', ') || '—';
  const detectedBuiltup = Math.round(building.detected_area * building.detected_floors);
  const primaryMatch = building.linked_properties[0];

  const ring: number[][] = building.geometry.coordinates[0] || [];
  const lons = ring.map((c: number[]) => c[0]);
  const lats = ring.map((c: number[]) => c[1]);
  const minX = Math.min(...lons);
  const maxX = Math.max(...lons);
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const span = Math.max(maxX - minX, maxY - minY, 0.00008);
  const svgPoints = ring
    .map(([x, y]: number[]) => {
      const px = 45 + ((x - minX) / span) * 150;
      const py = 105 - ((y - minY) / span) * 75;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');

  return (
    <aside
      className="flex h-auto lg:h-[540px] flex-col justify-between overflow-y-auto rounded-[20px] p-5"
      style={{ border: '1px solid var(--ed-ln)' }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3" style={{ borderBottom: '1px solid var(--ed-ln)' }}>
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="font-display text-2xl font-medium tracking-tight">{building.building_id}</h3>
              <StatusBadge status={building.status} lang={lang} />
            </div>
            <p className="mt-1 font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.68rem' }}>
              {building.ward_name}
            </p>
          </div>
          <div className="text-right">
            <div className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.68rem' }}>
              {t.gapCol}
            </div>
            <div className="font-display text-2xl font-medium" style={{ color: 'var(--ed-ac)' }}>
              ₹{Math.round(building.estimated_gap).toLocaleString('en-IN')}
              <span className="text-xs font-normal" style={{ color: 'var(--ed-mut)' }}>
                /yr
              </span>
            </div>
          </div>
        </div>

        {/* Orthomosaic Crop + Polygon Overlay */}
        <div className="overflow-hidden rounded-[14px]" style={{ border: '1px solid var(--ed-ln)', background: '#0b0b0c' }}>
          <div
            className="flex items-center justify-between px-3 py-1.5 font-mono-label text-[#f2f0ea]/70"
            style={{ fontSize: '0.66rem', borderBottom: '1px solid rgba(242,240,234,0.12)' }}
          >
            <span>/ {t.imageryFootprint}</span>
            <span>
              {building.imagery_date} · {Math.round(building.confidence * 100)}% CONF
            </span>
          </div>
          <svg viewBox="0 0 260 116" className="h-28 w-full" role="img" aria-label="Detected building footprint crop">
            <defs>
              <pattern id="orthoGridEd" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(242,240,234,0.08)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="260" height="116" fill="#121215" />
            <rect width="260" height="116" fill="url(#orthoGridEd)" />
            {svgPoints && (
              <polygon
                points={svgPoints}
                transform={`translate(${Math.min(18, (building.shadow_length_m || 4) * 1.5)}, 6)`}
                fill="rgba(0,0,0,0.55)"
              />
            )}
            {svgPoints && (
              <polygon
                points={svgPoints}
                fill={STATUS_HEX[building.status]}
                fillOpacity="0.4"
                stroke={STATUS_HEX[building.status]}
                strokeWidth="2"
              />
            )}
            <text x="10" y="18" fill="rgba(242,240,234,0.72)" fontSize="9" fontFamily="IBM Plex Mono">
              FOOTPRINT: {Math.round(building.detected_area).toLocaleString('en-IN')} SQ.FT
              {building.shadow_length_m ? ` · SHADOW: ${building.shadow_length_m}M` : ''}
            </text>
          </svg>
        </div>

        {/* Detected vs Register Side-by-Side Comparison */}
        <div
          className="grid grid-cols-2 gap-3 rounded-[14px] p-3.5 text-xs"
          style={{ border: '1px solid var(--ed-ln)' }}
        >
          <div className="space-y-1.5">
            <div className="font-mono-label" style={{ fontSize: '0.66rem', color: 'var(--ed-ac)' }}>
              / {t.aiDetected}
            </div>
            <div>
              {t.area}: <strong>{detectedBuiltup.toLocaleString('en-IN')} sq.ft</strong>
            </div>
            <div>
              {t.floors}: <strong>{building.detected_floors}</strong>
            </div>
            <div>
              {t.use}: <strong className="capitalize">{t[building.detected_use] || building.detected_use}</strong>
            </div>
            <div>
              {t.annualTax}: <strong>₹{Math.round(building.expected_tax).toLocaleString('en-IN')}</strong>
            </div>
          </div>

          <div className="space-y-1.5 pl-3" style={{ borderLeft: '1px solid var(--ed-ln)' }}>
            <div className="font-mono-label" style={{ fontSize: '0.66rem', color: 'var(--ed-mut)' }}>
              / {t.taxRegister}
            </div>
            {building.linked_properties.length > 0 ? (
              <>
                <div>
                  {t.area}: <strong>{Math.round(regArea).toLocaleString('en-IN')} sq.ft</strong>
                </div>
                <div>
                  {t.floors}: <strong>{regFloors}</strong>
                </div>
                <div>
                  {t.use}: <strong className="capitalize">{regUses}</strong>
                </div>
                <div>
                  {t.annualTax}: <strong>₹{Math.round(building.register_tax).toLocaleString('en-IN')}</strong>
                </div>
              </>
            ) : (
              <p className="font-medium text-[#C8283D] dark:text-[#FF5A6E]">{t.noRegisterRecord}</p>
            )}
          </div>
        </div>

        {building.linked_properties.length > 0 && (
          <div className="rounded-[14px] p-3 text-xs space-y-1.5" style={{ border: '1px solid var(--ed-ln)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-label" style={{ fontSize: '0.66rem' }}>
                {building.linked_properties.length} {t.linkedPropsLabel}
              </span>
              {primaryMatch && (
                <span className="font-mono-label" style={{ fontSize: '0.64rem', color: 'var(--ed-mut)' }}>
                  {primaryMatch.method} · {primaryMatch.match_confidence} ({Math.round(primaryMatch.score * 100)}%)
                </span>
              )}
            </div>
            <div className="max-h-16 overflow-y-auto space-y-1" style={{ color: 'var(--ed-mut)' }}>
              {building.linked_properties.map((lp) => (
                <div key={lp.id} className="truncate">
                  <strong style={{ color: 'var(--ed-fg)' }}>{lp.property_id}</strong> — {lp.owner} ({lp.address})
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-[14px] p-3 text-xs" style={{ border: '1px solid var(--ed-ln)', color: 'var(--ed-mut)' }}>
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--ed-ac)' }} />
          <span>{building.gap_reason}</span>
        </div>

        {building.visits.length > 0 && (
          <div className="rounded-[14px] p-3 text-xs" style={{ border: '1px solid var(--ed-ln)' }}>
            <div className="font-mono-label flex items-center gap-1.5 mb-1" style={{ fontSize: '0.66rem' }}>
              <UserCheck className="h-3.5 w-3.5" />
              Latest Field Visit ({building.visits[0].outcome.replace('_', ' ')})
            </div>
            <p style={{ color: 'var(--ed-mut)' }}>{building.visits[0].notes}</p>
          </div>
        )}
      </div>

      {/* Pill Action Buttons */}
      <div className="mt-4 flex flex-col gap-2.5 pt-3" style={{ borderTop: '1px solid var(--ed-ln)' }}>
        {role !== 'inspector' && inspectors.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="font-mono-label shrink-0" style={{ fontSize: '0.62rem', color: 'var(--ed-mut)' }}>
              Inspector
            </label>
            <select
              value={selectedInspectorId}
              onChange={(e) => setSelectedInspectorId(e.target.value)}
              className="flex-1 rounded-[10px] px-2.5 py-1.5 text-xs outline-none"
              style={{
                background: 'var(--ed-bg)',
                color: 'var(--ed-fg)',
                border: '1px solid var(--ed-ln)',
              }}
            >
              {inspectors.map((insp) => (
                <option key={insp.id} value={insp.id}>
                  {insp.full_name} (@{insp.username})
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-2.5">
          {role !== 'inspector' && (
            <button
              type="button"
              disabled={assigningId === building.finding_id}
              onClick={() => onAssignVisit(building.finding_id, selectedInspectorId || undefined)}
              className="ed-pill accent flex-1 disabled:opacity-60"
            >
              <ClipboardCheck className="h-4 w-4" />
              <span>{building.review_status === 'assigned' ? 'Assigned' : `${t.assignVisit} →`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenFieldForm(building)}
            className="ed-pill flex-1"
          >
            <MapPin className="h-4 w-4" />
            <span>{t.fieldMode}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
