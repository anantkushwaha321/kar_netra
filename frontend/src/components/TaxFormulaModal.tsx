import { useEffect, useState } from 'react';
import { getTaxConfig, updateTaxConfig } from '../lib/api';

interface Props {
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function TaxFormulaModal({ onClose, onSaved }: Props) {
  const [resRate, setResRate] = useState('2.5');
  const [commRate, setCommRate] = useState('9.0');
  const [mixRate, setMixRate] = useState('5.5');
  const [conservative, setConservative] = useState('0.85');
  const [zoneFactors, setZoneFactors] = useState<Record<string, number>>({ A: 1.25, B: 1.0, C: 0.8 });
  const [ageFactors, setAgeFactors] = useState<Record<string, number>>({
    '0_10_yrs': 1.0,
    '10_20_yrs': 0.9,
    '20_plus_yrs': 0.8,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getTaxConfig().then((cfg) => {
      if (cfg.rate_per_sqft_residential) setResRate(String(cfg.rate_per_sqft_residential));
      if (cfg.rate_per_sqft_commercial) setCommRate(String(cfg.rate_per_sqft_commercial));
      if (cfg.rate_per_sqft_mixed) setMixRate(String(cfg.rate_per_sqft_mixed));
      if (cfg.conservative_factor) setConservative(String(cfg.conservative_factor));
      if (cfg.zone_factors) setZoneFactors(cfg.zone_factors as Record<string, number>);
      if (cfg.age_factors) setAgeFactors(cfg.age_factors as Record<string, number>);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateTaxConfig({
        rate_per_sqft_residential: Number(resRate),
        rate_per_sqft_commercial: Number(commRate),
        rate_per_sqft_mixed: Number(mixRate),
        conservative_factor: Number(conservative),
        zone_factors: zoneFactors,
        age_factors: ageFactors,
      });
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        className="w-full max-w-md rounded-[22px] p-6"
        style={{ background: 'var(--ed-bg)', color: 'var(--ed-fg)', border: '1px solid var(--ed-ln)' }}
      >
        <div className="font-mono-label mb-1" style={{ color: 'var(--ed-ac)', fontSize: '0.68rem' }}>
          / ULB CONFIGURATION
        </div>
        <h3 className="font-display text-2xl font-medium">Tax Gap Formula</h3>
        <p className="mt-1 text-sm" style={{ color: 'var(--ed-mut)' }}>
          Rates per sq.ft &amp; conservative multiplier used to recalculate revenue leakage.
        </p>

        <form onSubmit={handleSave} className="mt-5 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-4">
            <label className="space-y-1 font-mono-label" style={{ fontSize: '0.68rem' }}>
              Residential (₹/sq.ft)
              <input
                type="number"
                step="0.1"
                value={resRate}
                onChange={(e) => setResRate(e.target.value)}
                className="min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case"
                style={{ borderBottom: '1px solid var(--ed-fg)' }}
              />
            </label>
            <label className="space-y-1 font-mono-label" style={{ fontSize: '0.68rem' }}>
              Commercial (₹/sq.ft)
              <input
                type="number"
                step="0.1"
                value={commRate}
                onChange={(e) => setCommRate(e.target.value)}
                className="min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case"
                style={{ borderBottom: '1px solid var(--ed-fg)' }}
              />
            </label>
            <label className="space-y-1 font-mono-label" style={{ fontSize: '0.68rem' }}>
              Mixed (₹/sq.ft)
              <input
                type="number"
                step="0.1"
                value={mixRate}
                onChange={(e) => setMixRate(e.target.value)}
                className="min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case"
                style={{ borderBottom: '1px solid var(--ed-fg)' }}
              />
            </label>
            <label className="space-y-1 font-mono-label" style={{ fontSize: '0.68rem' }}>
              Conservative (0.5–1.0)
              <input
                type="number"
                step="0.05"
                min="0.5"
                max="1.0"
                value={conservative}
                onChange={(e) => setConservative(e.target.value)}
                className="min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case"
                style={{ borderBottom: '1px solid var(--ed-fg)' }}
              />
            </label>
          </div>

          <div className="flex gap-2.5 pt-3">
            <button type="button" onClick={onClose} className="ed-pill flex-1">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="ed-pill accent flex-1 disabled:opacity-60">
              {saving ? 'Saving...' : 'Apply →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
