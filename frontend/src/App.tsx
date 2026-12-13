import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Calculator,
  Download,
  FileSpreadsheet,
  Globe,
  LogOut,
  Map as MapIcon,
  Monitor,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
  Upload,
  UserCircle2,
  Users,
} from 'lucide-react';
import type {
  AppReleaseInfo,
  BuildingFinding,
  GoogleVisitorUser,
  KPI,
  Language,
  OfflineQueuedVisit,
  ThemeMode,
  User,
  Ward,
} from './types';
import { TRANSLATIONS } from './i18n';
import {
  assignFieldVisit,
  clearAuth,
  clearVisitorAuth,
  downloadReport,
  fetchAppVersion,
  fetchBuildings,
  fetchInspectors,
  fetchKpis,
  fetchWards,
  flushPendingVisitorSync,
  getApkDownloadUrl,
  getStoredToken,
  getStoredUser,
  getStoredVisitorUser,
  getSyncStreamUrl,
  importRegisterFile,
  isNativeCapacitorApp,
  saveVisitorAuth,
  submitVisitApi,
  syncOfflineBatchApi,
  uploadFootprintsFile,
} from './lib/api';
import {
  cacheBuildingsOffline,
  clearSyncedVisits,
  enqueueOfflineVisit,
  getCachedBuildingsOffline,
  getQueuedVisits,
} from './lib/idb';
import { AppUpdateModal } from './components/AppUpdateModal';
import { BuildingDetailPanel } from './components/BuildingDetailPanel';
import { BuildingMap } from './components/BuildingMap';
import { FieldInspectorPWA } from './components/FieldInspectorPWA';
import { GoogleSignInGate } from './components/GoogleSignInGate';
import { LandingPage } from './components/LandingPage';
import { LoginModal } from './components/LoginModal';
import { RegisteredUsersModal } from './components/RegisteredUsersModal';
import { StatusBadge } from './components/StatusBadge';
import { TaxFormulaModal } from './components/TaxFormulaModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function App() {
  const [visitorUser, setVisitorUser] = useState<GoogleVisitorUser | null>(() => getStoredVisitorUser());
  const [user, setUser] = useState<User | null>(() => (getStoredToken() ? getStoredUser() : null));
  const [showLanding, setShowLanding] = useState<boolean>(true);
  const [showLogin, setShowLogin] = useState<boolean>(false);
  const [showFormula, setShowFormula] = useState(false);
  const [showUsersModal, setShowUsersModal] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [remoteRelease, setRemoteRelease] = useState<AppReleaseInfo | null>(null);
  const [swWaitingWorker, setSwWaitingWorker] = useState<ServiceWorker | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [liveSyncConnected, setLiveSyncConnected] = useState(false);

  const [lang, setLang] = useState<Language>('en');
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [systemDark, setSystemDark] = useState<boolean>(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [viewMode, setViewMode] = useState<'dashboard' | 'field'>(() =>
    getStoredUser()?.role === 'inspector' ? 'field' : 'dashboard'
  );

  const [kpis, setKpis] = useState<KPI | null>(null);
  const [wards, setWards] = useState<Ward[]>([]);
  const [inspectors, setInspectors] = useState<User[]>([]);
  const [buildings, setBuildings] = useState<BuildingFinding[]>([]);
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingFinding | null>(null);

  const [wardFilter, setWardFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [useFilter, setUseFilter] = useState<string>('all');
  const [minGapFilter, setMinGapFilter] = useState<string>('0');

  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [queuedVisits, setQueuedVisits] = useState<OfflineQueuedVisit[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const t = TRANSLATIONS[lang];
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    if (modeParam === 'dashboard' || modeParam === 'field') {
      setShowLanding(false);
      setViewMode(modeParam);
      if (!getStoredToken()) {
        setShowLogin(true);
      }
    }
    const gToken = params.get('g_token');
    const gUserRaw = params.get('g_user');
    if (gToken && gUserRaw) {
      try {
        const parsed = JSON.parse(gUserRaw) as GoogleVisitorUser;
        saveVisitorAuth(gToken, parsed);
        setVisitorUser(parsed);
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // Ignore malformed redirect params
      }
    }
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      showToast('KarNetra App installed on this device');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const refreshAppVersion = useCallback(() => {
    fetchAppVersion()
      .then(setRemoteRelease)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshAppVersion();
    const onSwUpdate = (ev: Event) => {
      const worker = (ev as CustomEvent<ServiceWorker | null>).detail || null;
      setSwWaitingWorker(worker);
    };
    window.addEventListener('karnetra-sw-update', onSwUpdate);
    return () => window.removeEventListener('karnetra-sw-update', onSwUpdate);
  }, [refreshAppVersion]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [showLanding, viewMode]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const refreshQueued = useCallback(async () => {
    const q = await getQueuedVisits();
    setQueuedVisits(q);
  }, []);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const [k, w, insps, b] = await Promise.all([
        fetchKpis(wardFilter),
        fetchWards(),
        fetchInspectors(),
        fetchBuildings({
          wardId: wardFilter,
          status: statusFilter,
          use: useFilter,
          minGap: Number(minGapFilter) || 0,
        }),
      ]);
      setKpis(k);
      setWards(w);
      setInspectors(insps);
      setBuildings(b);
      await cacheBuildingsOffline(b);
      setSelectedBuilding((prev) => {
        if (prev) {
          const updated = b.find((item) => item.building_id === prev.building_id);
          if (updated) return updated;
        }
        return b[0] || null;
      });
    } catch {
      const cached = await getCachedBuildingsOffline();
      if (cached.length > 0) {
        setBuildings(cached);
        setSelectedBuilding((prev) => prev || cached[0]);
      }
    }
  }, [user, wardFilter, statusFilter, useFilter, minGapFilter]);

  useEffect(() => {
    loadData();
    refreshQueued();
  }, [loadData, refreshQueued]);

  const handleSyncNow = useCallback(async () => {
    const pending = await getQueuedVisits();
    if (pending.length === 0 || !navigator.onLine) return;
    setSyncing(true);
    try {
      const res = await syncOfflineBatchApi(pending);
      await clearSyncedVisits(res.visit_ids);
      await refreshQueued();
      await loadData();
      showToast(`Synced ${res.synced_count} offline field report(s)`);
    } finally {
      setSyncing(false);
    }
  }, [loadData, refreshQueued]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      flushPendingVisitorSync();
      handleSyncNow();
      loadData();
    };
    const onOffline = () => setIsOnline(false);
    const onFocus = () => {
      if (navigator.onLine && user) {
        loadData();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && user) {
        loadData();
      }
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SYNC_OUTBOX') {
        handleSyncNow();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [handleSyncNow, loadData, user]);

  useEffect(() => {
    if (!user) {
      setLiveSyncConnected(false);
      return;
    }
    const streamUrl = getSyncStreamUrl();
    if (!streamUrl || typeof EventSource === 'undefined') return;

    const es = new EventSource(streamUrl);
    es.onopen = () => setLiveSyncConnected(true);
    es.addEventListener('sync', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          event_type?: string;
          actor?: string;
          summary?: string;
        };
        if (payload.event_type === 'app_update') {
          refreshAppVersion();
        }
        loadData();
        if (payload.summary) {
          showToast(`Sync · ${payload.actor || 'Team'}: ${payload.summary}`);
        }
      } catch {
        loadData();
      }
    });
    es.onerror = () => {
      setLiveSyncConnected(false);
    };
    return () => {
      setLiveSyncConnected(false);
      es.close();
    };
  }, [user, loadData, refreshAppVersion]);

  const apkUpdateAvailable = Boolean(
    remoteRelease && remoteRelease.apk_available && remoteRelease.version_code > __APP_VERSION_CODE__
  );

  const handleApplySwUpdate = () => {
    if (swWaitingWorker) {
      swWaitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  };

  const handleInstallApp = async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
      }
      return;
    }
    showToast('To install App: open browser menu (⋮ or Share) → Install / Add to Home Screen');
  };

  const handleAssignVisit = async (findingId: string, inspectorId?: string) => {
    const targetInspector = inspectorId || inspectors[0]?.id || (user?.role === 'inspector' ? user.id : '');
    if (!targetInspector) {
      showToast('No field inspector account registered yet. Create an Inspector account first.');
      return;
    }
    setAssigningId(findingId);
    try {
      await assignFieldVisit(findingId, targetInspector);
      await loadData();
      showToast(t.assignedToast);
    } finally {
      setAssigningId(null);
    }
  };

  const handleSubmitVisit = async (visit: OfflineQueuedVisit) => {
    if (!isOnline) {
      await enqueueOfflineVisit(visit);
      await refreshQueued();
      return;
    }
    try {
      await submitVisitApi(visit);
      await loadData();
    } catch {
      await enqueueOfflineVisit(visit);
      await refreshQueued();
    }
  };

  const handleRegisterImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await importRegisterFile(file);
      await loadData();
      showToast(`Register imported: +${res.inserted} new, ${res.updated} updated, ${res.matches_created} matched`);
    } catch (err) {
      showToast(`Import failed: ${(err as Error).message}`);
    }
    e.target.value = '';
  };

  const handleFootprintsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const targetWard = wardFilter !== 'all' ? wardFilter : wards[0]?.id || '';
      const res = await uploadFootprintsFile(file, targetWard);
      await loadData();
      showToast(`Added ${res.buildings_added} building polygons (${res.matches} matched)`);
    } catch (err) {
      showToast(`Upload failed: ${(err as Error).message}`);
    }
    e.target.value = '';
  };

  const filteredGapTotal = useMemo(
    () => buildings.reduce((acc, b) => acc + b.estimated_gap, 0),
    [buildings]
  );

  const cycleTheme = () => {
    setThemeMode((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'));
  };

  if (showLanding) {
    return (
      <>
        <LandingPage
          visitorEmail={visitorUser?.email}
          canInstallApp={Boolean(deferredInstallPrompt)}
          onInstallApp={handleInstallApp}
          onSwitchGoogleAccount={() => {
            clearVisitorAuth();
            setVisitorUser(null);
          }}
          onLaunchDashboard={() => {
            setViewMode('dashboard');
            setShowLanding(false);
            if (!user) setShowLogin(true);
          }}
          onLaunchInspector={() => {
            setViewMode('field');
            setShowLanding(false);
            if (!user) setShowLogin(true);
          }}
        />
        {!visitorUser && <GoogleSignInGate onSuccess={(gUser) => setVisitorUser(gUser)} />}
        {showLogin && (
          <LoginModal
            lang={lang}
            dismissible
            onClose={() => setShowLogin(false)}
            onSuccess={(loggedUser) => {
              setUser(loggedUser);
              setShowLogin(false);
              setShowLanding(false);
              setViewMode(loggedUser.role === 'inspector' ? 'field' : 'dashboard');
            }}
          />
        )}
      </>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'var(--ed-bg)', color: 'var(--ed-fg)' }}
    >
      {/* Editorial Header */}
      <header
        className="sticky top-0 z-30 backdrop-blur-md"
        style={{
          borderBottom: '1px solid var(--ed-ln)',
          background: 'color-mix(in srgb, var(--ed-bg) 88%, transparent)',
        }}
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 md:px-10 py-3.5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowLanding(true)}
              className="flex items-center hover:opacity-75 transition"
              title="Back to Landing Page"
              aria-label="Back to Landing Page"
            >
              <img
                src={isDark ? '/karnetra-logo-on-dark.svg' : '/karnetra-logo-on-light.svg'}
                alt="KarNetra"
                className="h-8 w-auto"
              />
            </button>
            <span
              className="hidden sm:inline-block font-mono-label pl-4"
              style={{ borderLeft: '1px solid var(--ed-ln)', color: 'var(--ed-mut)' }}
            >
              / {kpis?.ulb_name || 'KarNetra ULB'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Officer Dashboard vs Inspector Offline PWA Mode */}
            <button
              type="button"
              onClick={() => setViewMode('dashboard')}
              className={`ed-pill ${viewMode === 'dashboard' ? 'active-tab' : ''}`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>{t.auditMode}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('field')}
              className={`ed-pill ${viewMode === 'field' ? 'active-tab' : ''}`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>{t.fieldMode}</span>
              {queuedVisits.length > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                  style={{ background: 'var(--ed-ac)', color: '#0b0b0c' }}
                >
                  {queuedVisits.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'hi' : 'en'))}
              className="ed-pill"
              aria-label="Toggle Language"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{lang === 'en' ? 'हिंदी' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              className="ed-pill px-3"
              title={`Theme: ${themeMode}`}
              aria-label={`Theme: ${themeMode}`}
            >
              {themeMode === 'system' ? (
                <Monitor className="h-3.5 w-3.5" />
              ) : themeMode === 'dark' ? (
                <Moon className="h-3.5 w-3.5" />
              ) : (
                <Sun className="h-3.5 w-3.5" />
              )}
            </button>

            {user && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono-label"
                style={{
                  border: '1px solid var(--ed-ln)',
                  fontSize: '0.64rem',
                  color: liveSyncConnected ? '#2F8F83' : 'var(--ed-mut)',
                }}
                title={liveSyncConnected ? 'Real-time team & device sync active' : 'Reconnecting sync stream'}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: liveSyncConnected ? '#2F8F83' : '#E8A317' }}
                />
                <span>{liveSyncConnected ? 'Live Sync' : 'Syncing'}</span>
              </span>
            )}

            {deferredInstallPrompt && (
              <button type="button" onClick={handleInstallApp} className="ed-pill">
                <Download className="h-3.5 w-3.5" />
                <span>Install App</span>
              </button>
            )}

            {user && (
              <button type="button" onClick={() => setShowUsersModal(true)} className="ed-pill">
                <Users className="h-3.5 w-3.5" />
                <span>Team</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowUpdateModal(true)}
              className={`ed-pill ${apkUpdateAvailable || swWaitingWorker ? 'accent' : ''}`}
              title="Check App Version & Updates"
            >
              <ArrowUpCircle className="h-3.5 w-3.5" />
              <span>{apkUpdateAvailable ? `Update v${remoteRelease?.version}` : `v${__APP_VERSION__}`}</span>
            </button>

            {user && (
              <button
                type="button"
                onClick={() => setShowLogin(true)}
                className="ed-pill"
              >
                <UserCircle2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{user.full_name}</span>
                <span className="md:hidden">{user.role.replace('_', ' ')}</span>
              </button>
            )}

            {user && (
              <button
                type="button"
                onClick={() => {
                  clearAuth();
                  setUser(null);
                  setShowLogin(true);
                }}
                className="ed-pill px-3"
                title={t.logout}
                aria-label={t.logout}
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {(apkUpdateAvailable || swWaitingWorker) && (
        <div
          className="px-4 md:px-10 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            background: 'color-mix(in srgb, var(--ed-ac) 14%, var(--ed-bg))',
            borderBottom: '1px solid var(--ed-ac)',
          }}
        >
          <span className="font-mono-label" style={{ fontSize: '0.68rem' }}>
            {apkUpdateAvailable
              ? `NEW APP UPDATE v${remoteRelease?.version} · ${remoteRelease?.release_notes || 'Improvements & fixes'}`
              : 'NEW WEB/PWA UPDATE READY TO ACTIVATE'}
          </span>
          <div className="flex items-center gap-2">
            {swWaitingWorker && !isNativeCapacitorApp() && (
              <button type="button" onClick={handleApplySwUpdate} className="ed-pill accent" style={{ minHeight: '34px' }}>
                <RefreshCw className="h-3 w-3" />
                <span>Reload App Now</span>
              </button>
            )}
            {apkUpdateAvailable && (
              <a
                href={getApkDownloadUrl()}
                download="KarNetra.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="ed-pill accent"
                style={{ minHeight: '34px' }}
              >
                <Download className="h-3 w-3" />
                <span>Download Update APK ↓</span>
              </a>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 rounded-full px-5 py-3 font-mono-label shadow-lg"
          style={{ background: 'var(--ed-fg)', color: 'var(--ed-bg)' }}
        >
          {toast}
        </div>
      )}

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-10 px-4 md:px-10 py-8">
        {/* Top Editorial KPI Strip */}
        <section
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-8 pb-8"
          style={{ borderBottom: '1px solid var(--ed-ln)' }}
        >
          <div className="pt-3" style={{ borderTop: '2px solid var(--ed-ac)' }}>
            <div className="font-mono-label" style={{ color: 'var(--ed-mut)' }}>
              / {t.yearlyTaxGap}
            </div>
            <div
              className="mt-2 font-display text-5xl md:text-6xl font-medium"
              style={{ color: 'var(--ed-ac)' }}
            >
              ₹{Math.round(kpis?.yearly_tax_gap ?? filteredGapTotal).toLocaleString('en-IN')}
            </div>
            <div className="mt-2 text-xs" style={{ color: 'var(--ed-mut)' }}>
              {t.leakageSubtitle}
            </div>
          </div>

          <div className="pt-3" style={{ borderTop: '1px solid var(--ed-fg)' }}>
            <div className="flex items-center gap-2 font-mono-label" style={{ color: 'var(--ed-mut)' }}>
              <span className="h-2.5 w-2.5 rounded-full bg-[#C8283D]" aria-hidden="true" />
              <span>{t.missingBuildings}</span>
            </div>
            <div className="mt-2 font-display text-5xl md:text-6xl font-medium">
              {kpis?.missing_buildings ?? 0}
            </div>
            <div className="mt-2 text-xs" style={{ color: 'var(--ed-mut)' }}>
              {t.matchRateLabel}: {kpis?.matching_rate_pct ?? 0}%
            </div>
          </div>

          <div className="pt-3" style={{ borderTop: '1px solid var(--ed-fg)' }}>
            <div className="flex items-center gap-2 font-mono-label" style={{ color: 'var(--ed-mut)' }}>
              <span className="h-2.5 w-2.5 rounded-full bg-[#E8A317]" aria-hidden="true" />
              <span>{t.underAssessed}</span>
            </div>
            <div className="mt-2 font-display text-5xl md:text-6xl font-medium">
              {kpis?.under_assessed ?? 0}
            </div>
            <div className="mt-2 text-xs" style={{ color: 'var(--ed-mut)' }}>
              {t.underAssessedSub}
            </div>
          </div>

          <div className="pt-3" style={{ borderTop: '1px solid var(--ed-fg)' }}>
            <div className="flex items-center gap-2 font-mono-label" style={{ color: 'var(--ed-mut)' }}>
              <span className="h-2.5 w-2.5 rounded-full bg-[#2F8F83]" aria-hidden="true" />
              <span>{t.matched}</span>
            </div>
            <div className="mt-2 font-display text-5xl md:text-6xl font-medium">
              {kpis?.matched ?? 0}
            </div>
            <div className="mt-2 text-xs" style={{ color: 'var(--ed-mut)' }}>
              {t.precisionLabel}:{' '}
              {kpis?.detection_precision_pct != null ? `${kpis.detection_precision_pct}%` : t.pendingFieldData}
            </div>
          </div>
        </section>

        {viewMode === 'field' ? (
          <FieldInspectorPWA
            buildings={buildings}
            selectedBuilding={selectedBuilding}
            onSelectBuilding={setSelectedBuilding}
            lang={lang}
            isOnline={isOnline}
            queuedVisits={queuedVisits}
            onSubmitVisit={handleSubmitVisit}
            onSyncNow={handleSyncNow}
            syncing={syncing}
          />
        ) : (
          <>
            {/* Editorial Filter & Action Pill Bar */}
            <section className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by Ward"
                  value={wardFilter}
                  onChange={(e) => setWardFilter(e.target.value)}
                  className="ed-select"
                >
                  <option value="all">{t.allWards}</option>
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="ed-select"
                >
                  <option value="all">{t.allStatuses}</option>
                  <option value="not_in_register">{t.statusNotInRegister}</option>
                  <option value="under_assessed">{t.statusUnderAssessed}</option>
                  <option value="matched">{t.statusMatched}</option>
                </select>

                <select
                  aria-label="Filter by Use"
                  value={useFilter}
                  onChange={(e) => setUseFilter(e.target.value)}
                  className="ed-select"
                >
                  <option value="all">{t.allUses}</option>
                  <option value="residential">{t.residential}</option>
                  <option value="commercial">{t.commercial}</option>
                  <option value="mixed">{t.mixed}</option>
                </select>

                <select
                  aria-label="Filter by Minimum Gap"
                  value={minGapFilter}
                  onChange={(e) => setMinGapFilter(e.target.value)}
                  className="ed-select"
                >
                  <option value="0">{t.minGap}: ₹0+</option>
                  <option value="5000">₹5,000+</option>
                  <option value="15000">₹15,000+</option>
                  <option value="30000">₹30,000+</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {user?.role !== 'inspector' && (
                  <>
                    <label className="ed-pill">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t.importRegister}</span>
                      <input type="file" accept=".csv,.xlsx" className="sr-only" onChange={handleRegisterImport} />
                    </label>

                    <label className="ed-pill">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t.uploadFootprints}</span>
                      <input
                        type="file"
                        accept=".geojson,.json,.png,.jpg,.jpeg"
                        className="sr-only"
                        onChange={handleFootprintsUpload}
                      />
                    </label>

                    <button type="button" onClick={() => setShowFormula(true)} className="ed-pill">
                      <Calculator className="h-3.5 w-3.5" />
                      <span>{t.taxFormula}</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => downloadReport('excel', wardFilter, statusFilter)}
                  className="ed-pill"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>{t.exportExcel}</span>
                </button>

                <button
                  type="button"
                  onClick={() => downloadReport('pdf', wardFilter, statusFilter)}
                  className="ed-pill accent"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t.exportPdf} →</span>
                </button>
              </div>
            </section>

            {/* Map Hero + Building Audit Panel */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7">
                <BuildingMap
                  buildings={buildings}
                  wards={wards}
                  selectedBuildingId={selectedBuilding?.building_id || null}
                  onSelectBuilding={setSelectedBuilding}
                  isDark={isDark}
                  lang={lang}
                />
              </div>
              <div className="lg:col-span-5">
                <BuildingDetailPanel
                  building={selectedBuilding}
                  lang={lang}
                  role={user?.role || 'commissioner'}
                  inspectors={inspectors}
                  onAssignVisit={handleAssignVisit}
                  onOpenFieldForm={(b) => {
                    setSelectedBuilding(b);
                    setViewMode('field');
                  }}
                  assigningId={assigningId}
                />
              </div>
            </section>

            {/* Editorial Field Verification & Ranked Revenue Gap Table */}
            <section className="pt-4">
              <div
                className="flex items-baseline justify-between gap-4 pb-4"
                style={{ borderBottom: '1px solid var(--ed-ln)' }}
              >
                <div>
                  <span className="font-mono-label" style={{ color: 'var(--ed-mut)' }}>
                    / PRIORITY LEDGER
                  </span>
                  <h2 className="mt-1 font-display text-3xl md:text-4xl font-medium">
                    {t.verificationQueue}
                  </h2>
                </div>
                <span className="font-mono-label" style={{ color: 'var(--ed-mut)' }}>
                  {buildings.length} {t.buildingsCountSuffix}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px] text-left text-sm">
                  <thead>
                    <tr
                      className="font-mono-label"
                      style={{ borderBottom: '1px solid var(--ed-ln)', color: 'var(--ed-mut)' }}
                    >
                      <th className="py-3.5 pr-4">{t.buildingCol}</th>
                      <th className="py-3.5 px-3">{t.wardCol}</th>
                      <th className="py-3.5 px-3">{t.statusCol}</th>
                      <th className="py-3.5 px-3">{t.gapCol}</th>
                      <th className="py-3.5 px-3">{t.detectedCol}</th>
                      <th className="py-3.5 px-3">{t.registerCol}</th>
                      <th className="py-3.5 px-3">{t.reviewCol}</th>
                      <th className="py-3.5 pl-3 text-right">{t.actionCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {buildings.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center">
                          <div className="font-display text-xl font-medium">{t.emptyQueueTitle}</div>
                          <p className="mt-1 text-xs" style={{ color: 'var(--ed-mut)' }}>
                            {t.emptyQueueHint}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      buildings.map((b) => {
                      const isSel = selectedBuilding?.building_id === b.building_id;
                      return (
                        <tr
                          key={b.building_id}
                          data-selected={isSel}
                          onClick={() => setSelectedBuilding(b)}
                          className="ed-table-row cursor-pointer"
                        >
                          <td className="py-4 pr-4 font-display text-base font-medium">{b.building_id}</td>
                          <td className="py-4 px-3 text-xs ed-row-mut">
                            {b.ward_name}
                          </td>
                          <td className="py-4 px-3">
                            <StatusBadge status={b.status} lang={lang} />
                          </td>
                          <td className="py-4 px-3 font-display text-base font-medium">
                            ₹{Math.round(b.estimated_gap).toLocaleString('en-IN')}
                          </td>
                          <td className="py-4 px-3 text-xs">
                            {Math.round(b.detected_area * b.detected_floors).toLocaleString('en-IN')} sf ·{' '}
                            {b.detected_floors}F · {b.detected_use}
                          </td>
                          <td className="py-4 px-3 text-xs ed-row-mut">
                            {b.linked_properties.length > 0
                              ? `${b.linked_properties.map((p) => p.property_id).join(', ')} (₹${Math.round(
                                  b.register_tax
                                ).toLocaleString('en-IN')})`
                              : '—'}
                          </td>
                          <td className="py-4 px-3 font-mono-label" style={{ fontSize: '0.68rem' }}>
                            {b.review_status.replace('_', ' ')}
                          </td>
                          <td className="py-4 pl-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedBuilding(b);
                              }}
                              className="ed-pill ed-row-btn px-4"
                              style={{ minHeight: '36px', fontSize: '0.68rem' }}
                            >
                              {t.inspectBtn} ↗
                            </button>
                          </td>
                        </tr>
                      );
                    })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>

      <footer
        className="px-4 md:px-10 py-5 flex flex-wrap items-center justify-between gap-3 font-mono-label"
        style={{ borderTop: '1px solid var(--ed-ln)', color: 'var(--ed-mut)', fontSize: '0.68rem' }}
      >
        <span>{t.auditDisclaimer}</span>
        <button type="button" onClick={() => setShowUpdateModal(true)} className="hover:underline">
          KARNETRA v{__APP_VERSION__} (#{__APP_VERSION_CODE__}) · CHECK UPDATES
        </button>
      </footer>

      {showLogin && (
        <LoginModal
          lang={lang}
          dismissible={Boolean(user)}
          onClose={() => setShowLogin(false)}
          onSuccess={(loggedUser) => {
            setUser(loggedUser);
            setShowLogin(false);
            setViewMode(loggedUser.role === 'inspector' ? 'field' : 'dashboard');
          }}
        />
      )}

      {showFormula && <TaxFormulaModal onClose={() => setShowFormula(false)} onSaved={loadData} />}
      {showUsersModal && (
        <RegisteredUsersModal
          onClose={() => setShowUsersModal(false)}
          canExport={user?.role !== 'inspector'}
        />
      )}
      {showUpdateModal && (
        <AppUpdateModal
          remoteRelease={remoteRelease}
          canPublish={user?.role === 'commissioner'}
          hasSwUpdate={Boolean(swWaitingWorker)}
          onApplySwUpdate={handleApplySwUpdate}
          onReleaseUpdated={setRemoteRelease}
          onClose={() => setShowUpdateModal(false)}
        />
      )}
      {!visitorUser && <GoogleSignInGate onSuccess={(gUser) => setVisitorUser(gUser)} />}
    </div>
  );
}
