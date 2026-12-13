import { useEffect, useState } from 'react';
import type { Language, PublicUlbSummary, Role, User } from '../types';
import { TRANSLATIONS } from '../i18n';
import { fetchPublicUlbs, loginApi, registerApi, saveAuth } from '../lib/api';

interface Props {
  lang: Language;
  onSuccess: (user: User) => void;
  onClose?: () => void;
  dismissible?: boolean;
}

export function LoginModal({ lang, onSuccess, onClose, dismissible }: Props) {
  const t = TRANSLATIONS[lang];
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('commissioner');

  const [existingUlbs, setExistingUlbs] = useState<PublicUlbSummary[]>([]);
  const [selectedUlbId, setSelectedUlbId] = useState<string>('__new__');
  const [ulbName, setUlbName] = useState('');
  const [stateName, setStateName] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchPublicUlbs()
      .then((list) => {
        setExistingUlbs(list);
        if (list.length > 0) {
          setSelectedUlbId(list[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await loginApi(username.trim(), password)
          : await registerApi({
              username: username.trim(),
              password,
              full_name: fullName.trim(),
              role,
              ulb_id: selectedUlbId !== '__new__' ? selectedUlbId : undefined,
              ulb_name: selectedUlbId === '__new__' ? ulbName.trim() : undefined,
              state: stateName.trim() || 'India',
            });
      saveAuth(res.access_token, res.user);
      onSuccess(res.user);
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[22px] p-6"
        style={{ background: 'var(--ed-bg)', color: 'var(--ed-fg)', border: '1px solid var(--ed-ln)' }}
      >
        <div className="flex items-center gap-3 mb-4 pb-4" style={{ borderBottom: '1px solid var(--ed-ln)' }}>
          <img src="/icon.svg" alt="KarNetra" className="h-10 w-10 rounded-[10px]" />
          <div>
            <h2 className="font-display text-2xl font-medium">{t.signInTitle}</h2>
            <p className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.68rem' }}>
              / {t.appTagline}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`ed-pill ${mode === 'login' ? 'active-tab' : ''}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`ed-pill ${mode === 'register' ? 'active-tab' : ''}`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <>
              <label className="block font-mono-label" style={{ fontSize: '0.68rem' }}>
                Full Name *
                <input
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Officer full name"
                  className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case tracking-normal"
                  style={{ borderBottom: '1px solid var(--ed-fg)' }}
                />
              </label>

              {existingUlbs.length > 0 && (
                <label className="block font-mono-label" style={{ fontSize: '0.68rem' }}>
                  Shared Municipality Workspace *
                  <select
                    value={selectedUlbId}
                    onChange={(e) => setSelectedUlbId(e.target.value)}
                    className="ed-select mt-1 w-full"
                  >
                    {existingUlbs.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.member_count} members · {u.building_count} buildings)
                      </option>
                    ))}
                    <option value="__new__">+ Create new municipality</option>
                  </select>
                </label>
              )}

              {(existingUlbs.length === 0 || selectedUlbId === '__new__') && (
                <label className="block font-mono-label" style={{ fontSize: '0.68rem' }}>
                  ULB / Municipality Name *
                  <input
                    required
                    type="text"
                    value={ulbName}
                    onChange={(e) => setUlbName(e.target.value)}
                    placeholder="Municipality name"
                    className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case tracking-normal"
                    style={{ borderBottom: '1px solid var(--ed-fg)' }}
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block font-mono-label" style={{ fontSize: '0.68rem' }}>
                  Role *
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    className="ed-select mt-1 w-full"
                  >
                    <option value="commissioner">Commissioner</option>
                    <option value="tax_superintendent">Tax Supt.</option>
                    <option value="inspector">Inspector</option>
                  </select>
                </label>

                <label className="block font-mono-label" style={{ fontSize: '0.68rem' }}>
                  State
                  <input
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="State"
                    className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case tracking-normal"
                    style={{ borderBottom: '1px solid var(--ed-ln)' }}
                  />
                </label>
              </div>
            </>
          )}

          <label className="block font-mono-label" style={{ fontSize: '0.68rem' }}>
            Username *
            <input
              required
              minLength={3}
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case tracking-normal"
              style={{ borderBottom: '1px solid var(--ed-fg)' }}
            />
          </label>

          <label className="block font-mono-label" style={{ fontSize: '0.68rem' }}>
            Password *
            <input
              required
              minLength={6}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="mt-1 min-h-[44px] w-full bg-transparent px-1 text-base font-normal normal-case tracking-normal"
              style={{ borderBottom: '1px solid var(--ed-fg)' }}
            />
          </label>

          {error && <p className="text-xs font-medium text-[#C8283D]">{error}</p>}

          <button type="submit" disabled={loading} className="ed-pill accent w-full disabled:opacity-60">
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In →' : 'Create ULB Account →'}
          </button>
        </form>

        <p className="mt-4 pt-3 font-mono-label" style={{ borderTop: '1px solid var(--ed-ln)', color: 'var(--ed-mut)', fontSize: '0.64rem' }}>
          / {t.demoHint}
        </p>

        {dismissible && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="mt-2 min-h-[44px] w-full font-mono-label opacity-65 hover:opacity-100"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}
