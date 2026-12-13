import { useState } from 'react';
import { Download, RefreshCw, Smartphone, Upload, X } from 'lucide-react';
import type { AppReleaseInfo } from '../types';
import { fetchAppVersion, getApkDownloadUrl, publishAppRelease } from '../lib/api';

interface Props {
  remoteRelease: AppReleaseInfo | null;
  canPublish: boolean;
  hasSwUpdate: boolean;
  onApplySwUpdate: () => void;
  onReleaseUpdated: (info: AppReleaseInfo) => void;
  onClose: () => void;
}

export function AppUpdateModal({
  remoteRelease,
  canPublish,
  hasSwUpdate,
  onApplySwUpdate,
  onReleaseUpdated,
  onClose,
}: Props) {
  const localVersion = __APP_VERSION__;
  const localCode = __APP_VERSION_CODE__;

  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [nextVersion, setNextVersion] = useState(remoteRelease?.version || localVersion);
  const [nextCode, setNextCode] = useState(String((remoteRelease?.version_code || localCode) + 1));
  const [notes, setNotes] = useState(remoteRelease?.release_notes || '');
  const [forceUpdate, setForceUpdate] = useState(false);
  const [apkFile, setApkFile] = useState<File | null>(null);

  const updateAvailable = Boolean(remoteRelease && remoteRelease.version_code > localCode);
  const apkSizeMb = remoteRelease?.apk_size_bytes
    ? (remoteRelease.apk_size_bytes / (1024 * 1024)).toFixed(2)
    : null;

  const handleCheck = async () => {
    setChecking(true);
    setError(null);
    setStatusMsg(null);
    try {
      const info = await fetchAppVersion();
      onReleaseUpdated(info);
      if (info.version_code > localCode) {
        setStatusMsg(`Update available: v${info.version} (build ${info.version_code})`);
      } else {
        setStatusMsg(`You are on the latest version (v${localVersion}).`);
      }
    } catch (err) {
      setError((err as Error).message || 'Could not reach update server');
    } finally {
      setChecking(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishing(true);
    setError(null);
    setStatusMsg(null);
    try {
      const updated = await publishAppRelease({
        version: nextVersion.trim(),
        version_code: Number(nextCode) || localCode + 1,
        release_notes: notes.trim(),
        force_update: forceUpdate,
        apk_file: apkFile,
      });
      onReleaseUpdated(updated);
      setApkFile(null);
      setNextCode(String(updated.version_code + 1));
      setStatusMsg(`Published v${updated.version} (build ${updated.version_code}) to all connected apps!`);
    } catch (err) {
      setError((err as Error).message || 'Could not publish app update');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[24px] p-6 md:p-7 shadow-2xl"
        style={{ background: 'var(--ed-bg)', color: 'var(--ed-fg)', border: '1px solid var(--ed-ln)' }}
      >
        <div className="flex items-start justify-between pb-4" style={{ borderBottom: '1px solid var(--ed-ln)' }}>
          <div>
            <span className="font-mono-label" style={{ color: 'var(--ed-ac)', fontSize: '0.66rem' }}>
              / APP RELEASES &amp; OTA SYNC
            </span>
            <h2 className="mt-1 font-display text-2xl font-medium">KarNetra App Updates</h2>
          </div>
          <button type="button" onClick={onClose} className="ed-pill px-3" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Version Comparison */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-[14px] p-3.5" style={{ border: '1px solid var(--ed-ln)' }}>
            <div className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.62rem' }}>
              INSTALLED ON DEVICE
            </div>
            <div className="mt-1 font-display text-xl font-medium">v{localVersion}</div>
            <div className="font-mono-label mt-0.5" style={{ color: 'var(--ed-mut)', fontSize: '0.62rem' }}>
              BUILD #{localCode}
            </div>
          </div>

          <div className="rounded-[14px] p-3.5" style={{ border: '1px solid var(--ed-ln)' }}>
            <div className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.62rem' }}>
              SERVER LATEST
            </div>
            <div
              className="mt-1 font-display text-xl font-medium"
              style={{ color: updateAvailable ? 'var(--ed-ac)' : 'var(--ed-fg)' }}
            >
              v{remoteRelease?.version || localVersion}
            </div>
            <div className="font-mono-label mt-0.5" style={{ color: 'var(--ed-mut)', fontSize: '0.62rem' }}>
              BUILD #{remoteRelease?.version_code || localCode}
              {apkSizeMb ? ` · ${apkSizeMb} MB` : ''}
            </div>
          </div>
        </div>

        {remoteRelease?.release_notes && (
          <div className="mt-3 rounded-[14px] p-3.5 text-xs" style={{ border: '1px solid var(--ed-ln)', color: 'var(--ed-mut)' }}>
            <div className="font-mono-label mb-1" style={{ color: 'var(--ed-fg)', fontSize: '0.62rem' }}>
              RELEASE NOTES
            </div>
            {remoteRelease.release_notes}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={handleCheck} disabled={checking} className="ed-pill">
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking...' : 'Check for Updates'}</span>
          </button>

          {hasSwUpdate && (
            <button type="button" onClick={onApplySwUpdate} className="ed-pill accent">
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload New Web/PWA Build</span>
            </button>
          )}

          {remoteRelease?.apk_available && (
            <a
              href={getApkDownloadUrl()}
              download="KarNetra.apk"
              target="_blank"
              rel="noopener noreferrer"
              className={`ed-pill ${updateAvailable ? 'accent' : ''}`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{updateAvailable ? `Update APK (v${remoteRelease.version}) ↓` : 'Download Android APK ↓'}</span>
            </a>
          )}
        </div>

        {statusMsg && (
          <p className="mt-3 text-xs font-medium" style={{ color: '#2F8F83' }}>
            {statusMsg}
          </p>
        )}
        {error && <p className="mt-3 text-xs font-medium text-[#C8283D]">{error}</p>}

        {/* Commissioner Release Publisher */}
        {canPublish && (
          <form onSubmit={handlePublish} className="mt-5 pt-5 space-y-3" style={{ borderTop: '1px solid var(--ed-ln)' }}>
            <div className="flex items-center gap-2 font-mono-label" style={{ color: 'var(--ed-ac)', fontSize: '0.66rem' }}>
              <Smartphone className="h-3.5 w-3.5" />
              <span>PUBLISH NEW APP UPDATE TO TEAM</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block font-mono-label" style={{ fontSize: '0.62rem' }}>
                Version (e.g. 1.0.1)
                <input
                  required
                  type="text"
                  value={nextVersion}
                  onChange={(e) => setNextVersion(e.target.value)}
                  className="mt-1 min-h-[40px] w-full bg-transparent px-1 text-sm font-normal normal-case"
                  style={{ borderBottom: '1px solid var(--ed-ln)' }}
                />
              </label>
              <label className="block font-mono-label" style={{ fontSize: '0.62rem' }}>
                Build Number *
                <input
                  required
                  type="number"
                  min={1}
                  value={nextCode}
                  onChange={(e) => setNextCode(e.target.value)}
                  className="mt-1 min-h-[40px] w-full bg-transparent px-1 text-sm font-normal normal-case"
                  style={{ borderBottom: '1px solid var(--ed-ln)' }}
                />
              </label>
            </div>

            <label className="block font-mono-label" style={{ fontSize: '0.62rem' }}>
              Release Notes (What changed)
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Fixed map zoom, improved offline photo sync..."
                className="mt-1 min-h-[40px] w-full bg-transparent px-1 text-sm font-normal normal-case"
                style={{ borderBottom: '1px solid var(--ed-ln)' }}
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="ed-pill cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>{apkFile ? apkFile.name : 'Attach Updated .apk (Optional)'}</span>
                <input
                  type="file"
                  accept=".apk"
                  className="sr-only"
                  onChange={(e) => setApkFile(e.target.files?.[0] || null)}
                />
              </label>

              <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--ed-mut)' }}>
                <input
                  type="checkbox"
                  checked={forceUpdate}
                  onChange={(e) => setForceUpdate(e.target.checked)}
                />
                <span>Highlight urgent update</span>
              </label>
            </div>

            <button type="submit" disabled={publishing} className="ed-pill accent w-full disabled:opacity-60">
              {publishing ? 'Publishing Update...' : 'Publish & Notify All Connected Apps →'}
            </button>

            <p className="font-mono-label pt-1 normal-case leading-relaxed" style={{ color: 'var(--ed-mut)', fontSize: '0.64rem' }}>
              Code change ke baad naya APK build karne ke liye terminal mein chalayein:{' '}
              <code>.\scripts\release-apk.ps1 -Version &quot;{nextVersion}&quot; -Notes &quot;...&quot;</code>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
