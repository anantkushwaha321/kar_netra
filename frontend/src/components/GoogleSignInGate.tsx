import { useEffect, useRef, useState } from 'react';
import type { GoogleVisitorUser } from '../types';
import {
  fetchGoogleAuthConfig,
  getApiBase,
  isNativeCapacitorApp,
  savePendingVisitorSync,
  saveVisitorAuth,
  setCustomApiBase,
  verifyGoogleSignIn,
} from '../lib/api';

interface Props {
  onSuccess: (user: GoogleVisitorUser) => void;
}

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        NativeGoogleAuth?: {
          signIn: (opts: { serverClientId?: string }) => Promise<{
            idToken?: string;
            email?: string;
            displayName?: string;
            photoUrl?: string;
          }>;
        };
      };
    };
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: {
            client_id: string;
            ux_mode?: 'popup' | 'redirect';
            login_uri?: string;
            callback?: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            opts: { theme?: string; size?: string; width?: number; text?: string; shape?: string }
          ) => void;
          prompt: () => void;
        };
      };
    };
  }
}

export function GoogleSignInGate({ onSuccess }: Props) {
  const gsiBtnRef = useRef<HTMLDivElement | null>(null);
  const nativeApp = isNativeCapacitorApp();
  const [googleClientId, setGoogleClientId] = useState<string>(
    import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
  );
  const [googleEnabled, setGoogleEnabled] = useState<boolean>(
    !nativeApp && Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)
  );
  const [showSetupNotice, setShowSetupNotice] = useState(false);
  const [showDevForm, setShowDevForm] = useState(nativeApp);
  const [serverUrl, setServerUrl] = useState<string>(() => getApiBase());

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [ulbOrg, setUlbOrg] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [showAndroidShaHint, setShowAndroidShaHint] = useState(false);

  useEffect(() => {
    fetchGoogleAuthConfig()
      .then((cfg) => {
        if (cfg.client_id) {
          setGoogleClientId(cfg.client_id);
          if (!nativeApp) {
            setGoogleEnabled(true);
          }
        }
      })
      .catch(() => {
        // Fallback to Vite env if backend config unavailable
      });
  }, [nativeApp]);

  useEffect(() => {
    if (!googleEnabled || !googleClientId || !gsiBtnRef.current) return;
    const tryInit = () => {
      const gid = window.google?.accounts?.id;
      if (!gid || !gsiBtnRef.current) return false;
      gid.initialize({
        client_id: googleClientId,
        ux_mode: 'redirect',
        login_uri: `${window.location.origin}/api/google-auth/gsi-callback`,
        callback: async (res) => {
          if (!res.credential) return;
          setLoading(true);
          setError(null);
          try {
            const auth = await verifyGoogleSignIn({
              credential: res.credential,
              ulb_or_org: ulbOrg,
            });
            saveVisitorAuth(auth.visitor_token, auth.user);
            onSuccess(auth.user);
          } catch (err) {
            setError((err as Error).message || 'Google sign-in failed');
          } finally {
            setLoading(false);
          }
        },
      });
      gsiBtnRef.current.innerHTML = '';
      gid.renderButton(gsiBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 340,
        text: 'continue_with',
        shape: 'pill',
      });
      return true;
    };

    if (!tryInit()) {
      const iv = window.setInterval(() => {
        if (tryInit()) window.clearInterval(iv);
      }, 300);
      return () => window.clearInterval(iv);
    }
  }, [googleEnabled, googleClientId, ulbOrg, onSuccess]);

  const handleNativeGoogleSignIn = async () => {
    setError(null);
    setServerUnreachable(false);
    setShowAndroidShaHint(false);
    if (serverUrl.trim()) {
      setCustomApiBase(serverUrl);
    }
    const plugin = window.Capacitor?.Plugins?.NativeGoogleAuth;
    if (!plugin) {
      setError('Native Google Sign-In plugin is not available in this build.');
      return;
    }
    setLoading(true);
    try {
      const res = await plugin.signIn({ serverClientId: googleClientId });
      const auth = await verifyGoogleSignIn(
        res.idToken
          ? {
              credential: res.idToken,
              ulb_or_org: ulbOrg.trim(),
              auth_source: 'android_app',
            }
          : {
              email: res.email || '',
              full_name: res.displayName || (res.email || '').split('@')[0],
              ulb_or_org: ulbOrg.trim(),
              auth_source: 'android_app',
            }
      );
      saveVisitorAuth(auth.visitor_token, auth.user);
      onSuccess(auth.user);
    } catch (err) {
      const msg = (err as Error).message || 'Google Sign-In cancelled or failed';
      if (msg.includes('10') || msg.toLowerCase().includes('developer')) {
        setShowAndroidShaHint(true);
        setError('Google Cloud Console mein Android OAuth Client ID configure nahi hai (neeche details ya direct email use karein).');
      } else if (msg.includes('12501')) {
        setError('Google account selection cancelled.');
      } else if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
        setServerUnreachable(true);
        setError(`Server (${serverUrl || getApiBase()}) reachable nahi hai.`);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setServerUnreachable(false);
    if (nativeApp || serverUrl.trim()) {
      setCustomApiBase(serverUrl);
    }
    setLoading(true);
    try {
      const auth = await verifyGoogleSignIn({
        email: email.trim(),
        full_name: fullName.trim(),
        ulb_or_org: ulbOrg.trim(),
        auth_source: nativeApp ? 'android_app' : 'web_local',
      });
      saveVisitorAuth(auth.visitor_token, auth.user);
      onSuccess(auth.user);
    } catch (err) {
      const msg = (err as Error).message || 'Could not sign in';
      if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network') || msg.toLowerCase().includes('load failed')) {
        setServerUnreachable(true);
        setError(
          `Server (${serverUrl || getApiBase() || 'localhost'}) abhi reachable nahi hai. Same Wi-Fi connect karein ya live server URL daalein.`
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleContinueOffline = () => {
    if (!fullName.trim() || !email.trim()) return;
    if (nativeApp || serverUrl.trim()) {
      setCustomApiBase(serverUrl);
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    const cleanOrg = ulbOrg.trim();
    savePendingVisitorSync({ email: cleanEmail, full_name: cleanName, ulb_or_org: cleanOrg });
    const offlineVisitor: GoogleVisitorUser = {
      id: `vis_offline_${Date.now()}`,
      email: cleanEmail,
      full_name: cleanName,
      avatar_url: '',
      ulb_or_org: cleanOrg,
      auth_provider: 'offline_pending',
      login_count: 1,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
    };
    saveVisitorAuth('offline_pending_token', offlineVisitor);
    onSuccess(offlineVisitor);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-gate-title"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[24px] p-6 md:p-7 shadow-2xl"
        style={{ background: 'var(--ed-bg)', color: 'var(--ed-fg)', border: '1px solid var(--ed-ln)' }}
      >
        <div className="pb-4" style={{ borderBottom: '1px solid var(--ed-ln)' }}>
          <div className="flex items-center gap-2.5 mb-2">
            <img src="/icon.svg" alt="KarNetra" className="h-7 w-7 rounded-[7px]" />
            <div className="font-mono-label" style={{ color: 'var(--ed-ac)', fontSize: '0.68rem' }}>
              / FIRST-TIME ACCESS · KARNETRA
            </div>
          </div>
          <h2 id="google-gate-title" className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Sign in with Google to continue
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--ed-mut)' }}>
            One-time Google Sign-In so municipal teams &amp; evaluators are registered on KarNetra.
          </p>
        </div>

        <div className="mt-5 space-y-4">
          {nativeApp ? (
            <div className="space-y-4">
              <button
                type="button"
                disabled={loading}
                onClick={handleNativeGoogleSignIn}
                className="ed-pill w-full bg-white text-[#111] border-[#111] hover:bg-[#f5f5f5] disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{loading ? 'Signing in...' : 'Continue with Google →'}</span>
              </button>

              {showAndroidShaHint && (
                <div
                  className="rounded-[14px] p-3 text-xs space-y-1.5"
                  style={{ border: '1px solid var(--ed-ac)', color: 'var(--ed-mut)' }}
                >
                  <div className="font-mono-label" style={{ color: 'var(--ed-ac)', fontSize: '0.64rem' }}>
                    ANDROID OAUTH CLIENT SETUP (ONE-TIME)
                  </div>
                  <p>
                    Google Cloud Console → Credentials → Create <strong>OAuth Client ID (Android)</strong>:
                  </p>
                  <div className="font-mono-label normal-case break-all" style={{ fontSize: '0.64rem', color: 'var(--ed-fg)' }}>
                    Package: <code>in.karnetra.app</code>
                    <br />
                    SHA-1: <code>96:EA:2B:0A:15:12:EE:65:C3:D1:F3:D7:30:ED:CB:07:8C:77:53:9B</code>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 py-0.5">
                <div className="h-px flex-1" style={{ background: 'var(--ed-ln)' }} />
                <span className="font-mono-label" style={{ fontSize: '0.6rem', color: 'var(--ed-mut)' }}>
                  OR CONTINUE WITH EMAIL
                </span>
                <div className="h-px flex-1" style={{ background: 'var(--ed-ln)' }} />
              </div>

              <form onSubmit={handleLocalSubmit} className="space-y-3">
              <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                Full Name *
                <input
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                  style={{ borderBottom: '1px solid var(--ed-fg)' }}
                />
              </label>
              <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                Email *
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                  style={{ borderBottom: '1px solid var(--ed-fg)' }}
                />
              </label>
              <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                Municipality / Organization
                <input
                  type="text"
                  value={ulbOrg}
                  onChange={(e) => setUlbOrg(e.target.value)}
                  placeholder="e.g. Ujjain Nagar Nigam"
                  className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                  style={{ borderBottom: '1px solid var(--ed-ln)' }}
                />
              </label>
              <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                Sync Server URL
                <input
                  type="url"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="http://10.139.70.21:8000"
                  className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                  style={{ borderBottom: '1px solid var(--ed-ln)' }}
                />
              </label>

              {error && <p className="text-xs font-medium text-[#C8283D]">{error}</p>}

              <button type="submit" disabled={loading} className="ed-pill accent w-full disabled:opacity-60">
                {loading ? 'Connecting...' : 'Continue to KarNetra App →'}
              </button>

              {serverUnreachable && (
                <button
                  type="button"
                  onClick={handleContinueOffline}
                  className="ed-pill w-full"
                >
                  Continue Offline (Sync Later) →
                </button>
              )}
            </form>
            </div>
          ) : googleEnabled ? (
            <div className="flex flex-col items-center gap-3 pt-1">
              <div ref={gsiBtnRef} className="min-h-[44px]" />
              {loading && (
                <span className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.68rem' }}>
                  Redirecting to Google account chooser...
                </span>
              )}
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowSetupNotice((prev) => !prev)}
                className="ed-pill w-full bg-white text-[#111] border-[#111] hover:bg-[#f5f5f5]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google →</span>
              </button>

              {showSetupNotice && (
                <div
                  className="rounded-[14px] p-3.5 text-xs space-y-2"
                  style={{ border: '1px solid var(--ed-ac)', color: 'var(--ed-fg)' }}
                >
                  <div className="font-mono-label" style={{ color: 'var(--ed-ac)', fontSize: '0.68rem' }}>
                    GOOGLE OAUTH SETUP REQUIRED FOR LIVE REDIRECT
                  </div>
                  <p style={{ color: 'var(--ed-mut)' }}>
                    Real <code>accounts.google.com</code> redirect &amp; email chooser ke liye{' '}
                    <strong>Google Cloud Console → APIs &amp; Services → Credentials → OAuth Client ID (Web)</strong>{' '}
                    banayein:
                  </p>
                  <div className="font-mono-label space-y-1 normal-case" style={{ fontSize: '0.68rem' }}>
                    <div>Authorized JS Origin: <code>{window.location.origin}</code></div>
                    <div>Authorized Redirect URI: <code>{window.location.origin}/api/google-auth/gsi-callback</code></div>
                  </div>
                  <p style={{ color: 'var(--ed-mut)' }}>
                    Phir apna Client ID <code>c:\New folder\.env</code> mein{' '}
                    <code>GOOGLE_CLIENT_ID=...</code> daalein aur backend restart karein.
                  </p>
                </div>
              )}

              <div className="pt-2" style={{ borderTop: '1px solid var(--ed-ln)' }}>
                <button
                  type="button"
                  onClick={() => setShowDevForm((prev) => !prev)}
                  className="w-full text-center font-mono-label opacity-75 hover:opacity-100"
                  style={{ fontSize: '0.68rem' }}
                >
                  {showDevForm ? 'Hide local test sign-in ▲' : 'Or test locally without Google Client ID ▼'}
                </button>

                {showDevForm && (
                  <form onSubmit={handleLocalSubmit} className="mt-3 space-y-3">
                    {nativeApp && (
                      <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                        Sync Server URL
                        <input
                          type="url"
                          value={serverUrl}
                          onChange={(e) => setServerUrl(e.target.value)}
                          placeholder="http://10.139.70.21:8000"
                          className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                          style={{ borderBottom: '1px solid var(--ed-ln)' }}
                        />
                      </label>
                    )}
                    <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                      Full Name *
                      <input
                        required
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Name"
                        className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                        style={{ borderBottom: '1px solid var(--ed-fg)' }}
                      />
                    </label>
                    <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                      Email *
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Email address"
                        className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                        style={{ borderBottom: '1px solid var(--ed-fg)' }}
                      />
                    </label>
                    <label className="block font-mono-label" style={{ fontSize: '0.66rem' }}>
                      Municipality / Organization
                      <input
                        type="text"
                        value={ulbOrg}
                        onChange={(e) => setUlbOrg(e.target.value)}
                        placeholder="Municipality / Organization"
                        className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-sm font-normal normal-case tracking-normal"
                        style={{ borderBottom: '1px solid var(--ed-ln)' }}
                      />
                    </label>

                    {error && <p className="text-xs font-medium text-[#C8283D]">{error}</p>}

                    <button type="submit" disabled={loading} className="ed-pill accent w-full disabled:opacity-60">
                      {loading ? 'Saving...' : 'Save & Continue (Local Test) →'}
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
