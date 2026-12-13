import { useEffect, useState } from 'react';
import { Activity, Download, Shield, Users, X } from 'lucide-react';
import type { GoogleVisitorUser, TeamActivityItem, User } from '../types';
import {
  downloadRegisteredUsersCsv,
  fetchRegisteredGoogleUsers,
  fetchTeamActivity,
  fetchUlbTeam,
} from '../lib/api';

interface Props {
  onClose: () => void;
  canExport?: boolean;
}

export function RegisteredUsersModal({ onClose, canExport = true }: Props) {
  const [tab, setTab] = useState<'team' | 'google' | 'activity'>('team');
  const [team, setTeam] = useState<User[]>([]);
  const [users, setUsers] = useState<GoogleVisitorUser[]>([]);
  const [activity, setActivity] = useState<TeamActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchUlbTeam(), fetchRegisteredGoogleUsers(), fetchTeamActivity()])
      .then(([t, u, a]) => {
        setTeam(t);
        setUsers(u);
        setActivity(a);
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="users-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-[22px] p-6"
        style={{ background: 'var(--ed-bg)', color: 'var(--ed-fg)', border: '1px solid var(--ed-ln)' }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-3 pb-4"
          style={{ borderBottom: '1px solid var(--ed-ln)' }}
        >
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5" style={{ color: 'var(--ed-ac)' }} />
            <div>
              <div className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.68rem' }}>
                / SHARED WORKSPACE DIRECTORY
              </div>
              <h3 id="users-modal-title" className="font-display text-2xl font-medium">
                Team &amp; Registered Users
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canExport && (
              <button type="button" onClick={downloadRegisteredUsersCsv} className="ed-pill accent">
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV →</span>
              </button>
            )}
            <button type="button" onClick={onClose} className="ed-pill px-3" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 py-3" style={{ borderBottom: '1px solid var(--ed-ln)' }}>
          <button
            type="button"
            onClick={() => setTab('team')}
            className={`ed-pill ${tab === 'team' ? 'active-tab' : ''}`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span>ULB Team ({team.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('google')}
            className={`ed-pill ${tab === 'google' ? 'active-tab' : ''}`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Google Users ({users.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`ed-pill ${tab === 'activity' ? 'active-tab' : ''}`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Live Activity ({activity.length})</span>
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-auto">
          {loading ? (
            <p className="py-8 text-center font-mono-label" style={{ color: 'var(--ed-mut)' }}>
              Loading shared team &amp; user data...
            </p>
          ) : error ? (
            <p className="py-8 text-center text-sm text-[#C8283D]">{error}</p>
          ) : tab === 'team' ? (
            team.length === 0 ? (
              <p className="py-8 text-center text-sm" style={{ color: 'var(--ed-mut)' }}>
                No ULB officers or inspectors registered yet.
              </p>
            ) : (
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="font-mono-label" style={{ borderBottom: '1px solid var(--ed-ln)', color: 'var(--ed-mut)' }}>
                    <th className="py-2.5 pr-3">Officer / Inspector</th>
                    <th className="py-2.5 px-3">Username</th>
                    <th className="py-2.5 pl-3">Role</th>
                  </tr>
                </thead>
                <tbody>
                  {team.map((m) => (
                    <tr key={m.id} style={{ borderBottom: '1px solid var(--ed-ln)' }}>
                      <td className="py-3 pr-3 font-medium">{m.full_name}</td>
                      <td className="py-3 px-3 font-mono-label" style={{ textTransform: 'none' }}>
                        {m.username}
                      </td>
                      <td className="py-3 pl-3 font-mono-label" style={{ fontSize: '0.68rem', color: 'var(--ed-ac)' }}>
                        {m.role.replace('_', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : tab === 'google' ? (
            users.length === 0 ? (
              <p className="py-8 text-center text-sm" style={{ color: 'var(--ed-mut)' }}>
                No Google users recorded yet.
              </p>
            ) : (
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="font-mono-label" style={{ borderBottom: '1px solid var(--ed-ln)', color: 'var(--ed-mut)' }}>
                    <th className="py-2.5 pr-3">Name</th>
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">ULB / Org</th>
                    <th className="py-2.5 px-3">Logins</th>
                    <th className="py-2.5 pl-3">Last Seen</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} style={{ borderBottom: '1px solid var(--ed-ln)' }}>
                      <td className="py-3 pr-3 font-medium">{u.full_name}</td>
                      <td className="py-3 px-3 font-mono-label" style={{ textTransform: 'none' }}>
                        {u.email}
                      </td>
                      <td className="py-3 px-3 text-xs" style={{ color: 'var(--ed-mut)' }}>
                        {u.ulb_or_org || '—'}
                      </td>
                      <td className="py-3 px-3">{u.login_count}</td>
                      <td className="py-3 pl-3 text-xs" style={{ color: 'var(--ed-mut)' }}>
                        {new Date(u.last_seen_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : activity.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: 'var(--ed-mut)' }}>
              No team activity logged yet.
            </p>
          ) : (
            <div className="space-y-2">
              {activity.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] p-3 text-xs"
                  style={{ border: '1px solid var(--ed-ln)' }}
                >
                  <div>
                    <strong>{item.actor_name}</strong>{' '}
                    <span className="font-mono-label" style={{ color: 'var(--ed-ac)', fontSize: '0.64rem' }}>
                      [{item.actor_role.replace('_', ' ')}]
                    </span>{' '}
                    <span style={{ color: 'var(--ed-mut)' }}>
                      {item.action.replace(/_/g, ' ')} ({item.resource})
                    </span>
                  </div>
                  <span className="font-mono-label" style={{ color: 'var(--ed-mut)', fontSize: '0.64rem' }}>
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
