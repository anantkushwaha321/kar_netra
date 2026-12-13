import type {
  AppReleaseInfo,
  BuildingFinding,
  GoogleVisitorUser,
  KPI,
  OfflineQueuedVisit,
  PublicStats,
  PublicUlbSummary,
  TeamActivityItem,
  User,
  Ward,
} from '../types';

const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const CUSTOM_API_BASE_KEY = 'karnetra_api_base';

export function getApiBase(): string {
  const saved = localStorage.getItem(CUSTOM_API_BASE_KEY);
  return (saved !== null ? saved : DEFAULT_API_BASE).replace(/\/$/, '');
}

export function setCustomApiBase(url: string) {
  const cleaned = url.trim().replace(/\/$/, '');
  if (!cleaned) {
    localStorage.removeItem(CUSTOM_API_BASE_KEY);
  } else {
    localStorage.setItem(CUSTOM_API_BASE_KEY, cleaned);
  }
}

export function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

const TOKEN_KEY = 'karnetra_token';
const USER_KEY = 'karnetra_user';
const VISITOR_TOKEN_KEY = 'karnetra_visitor_token';
const VISITOR_USER_KEY = 'karnetra_visitor_user';
const PENDING_VISITOR_KEY = 'karnetra_pending_visitor_sync';

export function savePendingVisitorSync(payload: { email: string; full_name: string; ulb_or_org: string }) {
  localStorage.setItem(PENDING_VISITOR_KEY, JSON.stringify(payload));
}

export async function flushPendingVisitorSync(): Promise<void> {
  const raw = localStorage.getItem(PENDING_VISITOR_KEY);
  if (!raw) return;
  try {
    const payload = JSON.parse(raw) as { email: string; full_name: string; ulb_or_org: string };
    const auth = await verifyGoogleSignIn(payload);
    saveVisitorAuth(auth.visitor_token, auth.user);
    localStorage.removeItem(PENDING_VISITOR_KEY);
  } catch {
    // Retry next time server is reachable
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): User | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function saveAuth(token: string, user: User) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getStoredVisitorUser(): GoogleVisitorUser | null {
  if (!localStorage.getItem(VISITOR_TOKEN_KEY)) return null;
  const raw = localStorage.getItem(VISITOR_USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GoogleVisitorUser;
  } catch {
    return null;
  }
}

export function saveVisitorAuth(token: string, user: GoogleVisitorUser) {
  localStorage.setItem(VISITOR_TOKEN_KEY, token);
  localStorage.setItem(VISITOR_USER_KEY, JSON.stringify(user));
}

export function clearVisitorAuth() {
  localStorage.removeItem(VISITOR_TOKEN_KEY);
  localStorage.removeItem(VISITOR_USER_KEY);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${getApiBase()}${path}`, { ...init, headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function loginApi(username: string, password: string) {
  return apiFetch<{ access_token: string; user: User }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function registerApi(payload: {
  username: string;
  password: string;
  full_name: string;
  role: 'commissioner' | 'tax_superintendent' | 'inspector';
  ulb_id?: string;
  ulb_name?: string;
  state: string;
}) {
  return apiFetch<{ access_token: string; user: User }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchPublicStats(): Promise<PublicStats> {
  return apiFetch<PublicStats>('/api/public/stats');
}

export async function fetchAppVersion(): Promise<AppReleaseInfo> {
  return apiFetch<AppReleaseInfo>('/api/public/app-version');
}

export function getApkDownloadUrl(): string {
  return `${getApiBase()}/api/public/download-apk`;
}

export async function publishAppRelease(payload: {
  version: string;
  version_code: number;
  release_notes: string;
  force_update: boolean;
  apk_file?: File | null;
}) {
  const fd = new FormData();
  fd.append('version', payload.version);
  fd.append('version_code', String(payload.version_code));
  fd.append('release_notes', payload.release_notes);
  fd.append('force_update', String(payload.force_update));
  if (payload.apk_file) {
    fd.append('apk_file', payload.apk_file);
  }
  return apiFetch<AppReleaseInfo>('/api/dashboard/app-release', {
    method: 'POST',
    body: fd,
  });
}

export async function submitDemoRequest(email: string) {
  return apiFetch<{ status: string; id: string; email: string }>('/api/public/demo-request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function fetchPublicUlbs(): Promise<PublicUlbSummary[]> {
  return apiFetch<PublicUlbSummary[]>('/api/public/ulbs');
}

export async function fetchInspectors(): Promise<User[]> {
  return apiFetch<User[]>('/api/dashboard/inspectors');
}

export async function fetchUlbTeam(): Promise<User[]> {
  return apiFetch<User[]>('/api/dashboard/team');
}

export async function fetchTeamActivity(): Promise<TeamActivityItem[]> {
  return apiFetch<TeamActivityItem[]>('/api/sync/activity');
}

export function getSyncStreamUrl(): string | null {
  const token = getStoredToken();
  if (!token) return null;
  return `${getApiBase()}/api/sync/stream?token=${encodeURIComponent(token)}`;
}

export async function fetchKpis(wardId?: string): Promise<KPI> {
  const q = wardId && wardId !== 'all' ? `?ward_id=${encodeURIComponent(wardId)}` : '';
  return apiFetch<KPI>(`/api/dashboard/kpis${q}`);
}

export async function fetchWards(): Promise<Ward[]> {
  return apiFetch<Ward[]>('/api/dashboard/wards');
}

export async function fetchBuildings(params: {
  wardId?: string;
  status?: string;
  use?: string;
  minGap?: number;
}): Promise<BuildingFinding[]> {
  const sp = new URLSearchParams();
  if (params.wardId && params.wardId !== 'all') sp.set('ward_id', params.wardId);
  if (params.status && params.status !== 'all') sp.set('status', params.status);
  if (params.use && params.use !== 'all') sp.set('use', params.use);
  if (params.minGap && params.minGap > 0) sp.set('min_gap', String(params.minGap));
  const qs = sp.toString();
  return apiFetch<BuildingFinding[]>(`/api/dashboard/buildings${qs ? `?${qs}` : ''}`);
}

export async function assignFieldVisit(findingId: string, inspectorId: string) {
  return apiFetch<{ finding_id: string; review_status: string }>(`/api/visits/assign/${findingId}`, {
    method: 'POST',
    body: JSON.stringify({ inspector_id: inspectorId }),
  });
}

export async function submitVisitApi(visit: OfflineQueuedVisit) {
  return apiFetch('/api/visits/submit', {
    method: 'POST',
    body: JSON.stringify(visit),
  });
}

export async function syncOfflineBatchApi(visits: OfflineQueuedVisit[]) {
  return apiFetch<{ synced_count: number; visit_ids: string[] }>('/api/visits/sync-batch', {
    method: 'POST',
    body: JSON.stringify({ visits }),
  });
}

export async function importRegisterFile(file: File) {
  const fd = new FormData();
  fd.append('file', file);
  return apiFetch<{ inserted: number; updated: number; matches_created: number; findings_updated: number }>(
    '/api/pipeline/import-register',
    { method: 'POST', body: fd }
  );
}

export async function uploadFootprintsFile(file: File, wardId: string) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('ward_id', wardId);
  return apiFetch<{ buildings_added: number; matches: number; findings: number }>(
    '/api/pipeline/ingest-footprints',
    { method: 'POST', body: fd }
  );
}

export async function getTaxConfig() {
  return apiFetch<Record<string, unknown>>('/api/dashboard/tax-config');
}

export async function updateTaxConfig(config: Record<string, unknown>) {
  return apiFetch('/api/dashboard/tax-config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export async function downloadReport(kind: 'excel' | 'pdf', wardId?: string, status?: string) {
  const token = getStoredToken();
  const sp = new URLSearchParams();
  if (wardId && wardId !== 'all') sp.set('ward_id', wardId);
  if (status && status !== 'all') sp.set('status', status);
  const res = await fetch(`${getApiBase()}/api/exports/${kind}${sp.toString() ? `?${sp.toString()}` : ''}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Export failed: ${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = kind === 'excel' ? 'karnetra_tax_gap_report.xlsx' : 'karnetra_commissioner_report.pdf';
  a.click();
  URL.revokeObjectURL(url);
}

export async function fetchGoogleAuthConfig() {
  return apiFetch<{ client_id: string; google_enabled: boolean }>('/api/google-auth/config');
}

export async function verifyGoogleSignIn(payload: {
  credential?: string;
  email?: string;
  full_name?: string;
  ulb_or_org?: string;
  auth_source?: string;
}) {
  return apiFetch<{ visitor_token: string; user: GoogleVisitorUser }>('/api/google-auth/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchRegisteredGoogleUsers() {
  return apiFetch<GoogleVisitorUser[]>('/api/google-auth/users');
}

export async function downloadRegisteredUsersCsv() {
  const token = getStoredToken();
  const res = await fetch(`${getApiBase()}/api/google-auth/users/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Export failed: ${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'karnetra_registered_users.csv';
  a.click();
  URL.revokeObjectURL(url);
}
