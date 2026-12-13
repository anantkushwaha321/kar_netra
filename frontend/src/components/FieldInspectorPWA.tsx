import { useState } from 'react';
import { Camera, CheckCircle2, LocateFixed, RefreshCw, RotateCcw, Wifi, WifiOff, XCircle } from 'lucide-react';
import type { BuildingFinding, Language, OfflineQueuedVisit } from '../types';
import { TRANSLATIONS } from '../i18n';
import { StatusBadge } from './StatusBadge';

interface Props {
  buildings: BuildingFinding[];
  selectedBuilding: BuildingFinding | null;
  onSelectBuilding: (b: BuildingFinding) => void;
  lang: Language;
  isOnline: boolean;
  queuedVisits: OfflineQueuedVisit[];
  onSubmitVisit: (visit: OfflineQueuedVisit) => Promise<void>;
  onSyncNow: () => Promise<void>;
  syncing: boolean;
}

export function FieldInspectorPWA({
  buildings,
  selectedBuilding,
  onSelectBuilding,
  lang,
  isOnline,
  queuedVisits,
  onSubmitVisit,
  onSyncNow,
  syncing,
}: Props) {
  const t = TRANSLATIONS[lang];
  const actionable = buildings.filter((b) => b.status !== 'matched');
  const active = selectedBuilding || actionable[0] || buildings[0] || null;

  const [measuredArea, setMeasuredArea] = useState<string>(
    active ? String(Math.round(active.detected_area * active.detected_floors)) : ''
  );
  const [measuredFloors, setMeasuredFloors] = useState<string>(
    active ? String(active.detected_floors) : '1'
  );
  const [measuredUse, setMeasuredUse] = useState<'residential' | 'commercial' | 'mixed'>(
    active?.detected_use || 'residential'
  );
  const [notes, setNotes] = useState('');
  const [gps, setGps] = useState<{ lat: number; lon: number; accuracy?: number } | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const selectForInspection = (b: BuildingFinding) => {
    onSelectBuilding(b);
    setMeasuredArea(String(Math.round(b.detected_area * b.detected_floors)));
    setMeasuredFloors(String(b.detected_floors));
    setMeasuredUse(b.detected_use);
    setNotes('');
    setPhotos([]);
    setFeedbackMsg(null);
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation && active) {
      setGps({ lat: active.centroid_lat, lon: active.centroid_lon, accuracy: 5.0 });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lon: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        });
      },
      () => {
        setGps(null);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotos((prev) => [...prev.slice(0, 2), reader.result as string]);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleOutcome = async (outcome: 'confirm' | 'false_positive' | 'need_revisit') => {
    if (!active) return;
    setSaving(true);
    try {
      const payload: OfflineQueuedVisit = {
        client_visit_id: `vst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        finding_id: active.finding_id,
        building_id: active.building_id,
        outcome,
        notes: notes.trim() || `Field outcome: ${outcome}`,
        measured_area: measuredArea ? Number(measuredArea) : null,
        measured_floors: measuredFloors ? Number(measuredFloors) : null,
        measured_use: measuredUse,
        gps,
        photos,
        queued_at: new Date().toISOString(),
      };
      await onSubmitVisit(payload);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready
          .then((reg) => {
            const syncReg = reg as ServiceWorkerRegistration & {
              sync?: { register: (tag: string) => Promise<void> };
            };
            return syncReg.sync?.register('karnetra-visit-sync');
          })
          .catch(() => {});
      }
      setFeedbackMsg(
        isOnline
          ? `Saved ${active.building_id} (${outcome.replace('_', ' ')}) to ULB server`
          : `Saved offline in IndexedDB for ${active.building_id}`
      );
      setNotes('');
      setPhotos([]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      {/* Offline / Sync Status Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] p-4"
        style={{ border: '1px solid var(--ed-ln)' }}
      >
        <div className="flex items-center gap-2.5 text-sm font-medium">
          {isOnline ? (
            <Wifi className="h-5 w-5 text-[#2F8F83]" />
          ) : (
            <WifiOff className="h-5 w-5" style={{ color: 'var(--ed-ac)' }} />
          )}
          <span>{isOnline ? t.onlineBanner : t.offlineBanner}</span>
        </div>

        <div className="flex items-center gap-3">
          <span
            className="rounded-full px-3 py-1 font-mono-label"
            style={{ border: '1px solid var(--ed-ln)', fontSize: '0.68rem' }}
          >
            {t.pendingSync}: {queuedVisits.length}
          </span>
          <button
            type="button"
            disabled={!isOnline || queuedVisits.length === 0 || syncing}
            onClick={onSyncNow}
            className="ed-pill accent disabled:opacity-40"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{t.syncNow}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Assigned Building Queue List */}
        <div
          className="lg:col-span-5 space-y-2 max-h-[560px] overflow-y-auto rounded-[20px] p-4"
          style={{ border: '1px solid var(--ed-ln)' }}
        >
          <div className="font-mono-label px-1 pb-2" style={{ color: 'var(--ed-mut)' }}>
            / {t.inspectorQueueTitle} ({actionable.length})
          </div>
          {actionable.length === 0 ? (
            <p className="px-1 py-6 text-sm" style={{ color: 'var(--ed-mut)' }}>
              {t.emptyQueueTitle}
            </p>
          ) : (
            actionable.map((b) => {
            const isSelected = active?.building_id === b.building_id;
            return (
              <button
                key={b.building_id}
                type="button"
                onClick={() => selectForInspection(b)}
                className="min-h-[60px] w-full text-left rounded-[14px] p-3.5 transition"
                style={{
                  border: isSelected ? '1px solid var(--ed-fg)' : '1px solid var(--ed-ln)',
                  background: isSelected ? 'var(--ed-fg)' : 'transparent',
                  color: isSelected ? 'var(--ed-bg)' : 'var(--ed-fg)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-medium text-base">{b.building_id}</span>
                  <StatusBadge status={b.status} lang={lang} />
                </div>
                <div className="mt-1 flex items-center justify-between text-xs opacity-75">
                  <span className="truncate max-w-[65%]">
                    {b.linked_properties[0]?.address || b.ward_name}
                  </span>
                  <span className="font-mono-label">₹{Math.round(b.estimated_gap).toLocaleString('en-IN')}</span>
                </div>
              </button>
            );
          })
          )}
        </div>

        {/* Mobile-friendly Verification Form */}
        <div
          className="lg:col-span-7 rounded-[20px] p-5 space-y-5"
          style={{ border: '1px solid var(--ed-ln)' }}
        >
          {active ? (
            <>
              <div
                className="flex flex-wrap items-center justify-between gap-2 pb-4"
                style={{ borderBottom: '1px solid var(--ed-ln)' }}
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-display text-2xl font-medium">{active.building_id}</h3>
                    <StatusBadge status={active.status} lang={lang} />
                  </div>
                  <p className="mt-1 text-xs" style={{ color: 'var(--ed-mut)' }}>
                    {active.gap_reason}
                  </p>
                </div>
                <div className="text-right font-display font-medium text-2xl" style={{ color: 'var(--ed-ac)' }}>
                  ₹{Math.round(active.estimated_gap).toLocaleString('en-IN')}
                  <span className="text-xs font-normal" style={{ color: 'var(--ed-mut)' }}>
                    /yr
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button type="button" onClick={handleCaptureGps} className="ed-pill w-full">
                  <LocateFixed className="h-4 w-4" />
                  <span>{gps ? `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}` : t.captureGps}</span>
                </button>

                <label className="ed-pill w-full cursor-pointer">
                  <Camera className="h-4 w-4" />
                  <span>
                    {t.uploadPhoto} ({photos.length})
                  </span>
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={handlePhotoUpload} />
                </label>
              </div>

              {photos.length > 0 && (
                <div className="flex gap-2">
                  {photos.map((src, idx) => (
                    <img
                      key={idx}
                      src={src}
                      alt={`Site photo ${idx + 1}`}
                      className="h-16 w-20 rounded-[10px] object-cover"
                      style={{ border: '1px solid var(--ed-ln)' }}
                    />
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <label className="space-y-1">
                  <span className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.66rem' }}>
                    {t.measuredArea}
                  </span>
                  <input
                    type="number"
                    value={measuredArea}
                    onChange={(e) => setMeasuredArea(e.target.value)}
                    className="min-h-[44px] w-full bg-transparent px-1"
                    style={{ borderBottom: '1px solid var(--ed-fg)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.66rem' }}>
                    {t.measuredFloors}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={measuredFloors}
                    onChange={(e) => setMeasuredFloors(e.target.value)}
                    className="min-h-[44px] w-full bg-transparent px-1"
                    style={{ borderBottom: '1px solid var(--ed-fg)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.66rem' }}>
                    {t.measuredUse}
                  </span>
                  <select
                    value={measuredUse}
                    onChange={(e) => setMeasuredUse(e.target.value as 'residential' | 'commercial' | 'mixed')}
                    className="ed-select w-full"
                  >
                    <option value="residential">{t.residential}</option>
                    <option value="commercial">{t.commercial}</option>
                    <option value="mixed">{t.mixed}</option>
                  </select>
                </label>
              </div>

              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.notesPlaceholder}
                className="w-full rounded-[14px] bg-transparent p-3 text-sm"
                style={{ border: '1px solid var(--ed-ln)' }}
              />

              {feedbackMsg && (
                <div
                  className="rounded-[12px] px-3.5 py-2.5 text-sm font-medium text-[#2F8F83]"
                  style={{ border: '1px solid rgba(47,143,131,0.45)' }}
                >
                  {feedbackMsg}
                </div>
              )}

              {/* Large >=48px pill action buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleOutcome('confirm')}
                  className="ed-pill min-h-[48px] bg-[#2F8F83] border-[#2F8F83] text-white disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{t.confirmBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleOutcome('false_positive')}
                  className="ed-pill min-h-[48px] bg-[#C8283D] border-[#C8283D] text-white disabled:opacity-60"
                >
                  <XCircle className="h-4 w-4" />
                  <span>{t.falsePositiveBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleOutcome('need_revisit')}
                  className="ed-pill accent min-h-[48px] disabled:opacity-60"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>{t.needRevisitBtn}</span>
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm" style={{ color: 'var(--ed-mut)' }}>
              No buildings available in queue.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
