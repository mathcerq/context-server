'use client';

import { useEffect, useState, useCallback } from 'react';
import { PageHeader } from '@/components/page-header';

const APP_KEYS = [
  'governance-insight',
  'journey-designer-web',
  'journey-designer-api',
  'capability-registry',
  'orchestrator',
  'mcp-bff',
  'context-server',
] as const;

type AppKey = (typeof APP_KEYS)[number];
type AppPermission = 'READ' | 'WRITE' | 'ADMIN';

const ALL_PERMS: AppPermission[] = ['READ', 'WRITE', 'ADMIN'];

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  tenant: string;
  appProfiles: Record<string, AppPermission[]>;
}

const PERM_COLORS: Record<AppPermission, string> = {
  READ: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  WRITE: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  ADMIN: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
};

const PERM_COLORS_OFF: Record<AppPermission, string> = {
  READ: 'bg-surface text-slate-500 border-border',
  WRITE: 'bg-surface text-slate-500 border-border',
  ADMIN: 'bg-surface text-slate-500 border-border',
};

export default function ProfilesPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editProfiles, setEditProfiles] = useState<Record<string, AppPermission[]>>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/users');
      if (!res.ok) throw new Error(`Failed to load users: ${res.status}`);
      const data = await res.json();
      setUsers(data.items ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const startEdit = (user: User) => {
    setEditingUser(user.id);
    setEditProfiles(JSON.parse(JSON.stringify(user.appProfiles || {})));
    setSaveMsg(null);
  };

  const cancelEdit = () => {
    setEditingUser(null);
    setEditProfiles({});
    setSaveMsg(null);
  };

  const togglePerm = (app: AppKey, perm: AppPermission) => {
    setEditProfiles((prev) => {
      const current = prev[app] || [];
      const has = current.includes(perm);
      const next = has ? current.filter((p) => p !== perm) : [...current, perm];
      return { ...prev, [app]: next };
    });
  };

  const saveProfiles = async (userId: string) => {
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await fetch(`/api/auth/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appProfiles: editProfiles }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || `Failed: ${res.status}`);
      }
      setSaveMsg('Profiles updated.');
      setEditingUser(null);
      await loadUsers();
    } catch (err) {
      setSaveMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Roles & Permissions" description="Manage app-level permissions per user. Toggle READ, WRITE, ADMIN for each service." />

      {saveMsg && (
        <div className={`card p-3 border ${saveMsg.includes('updated') ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10'}`}>
          <p className={`text-sm ${saveMsg.includes('updated') ? 'text-emerald-300' : 'text-rose-300'}`}>{saveMsg}</p>
        </div>
      )}

      {error && (
        <div className="card p-4 border border-rose-500/30 bg-rose-500/10">
          <p className="text-rose-300 text-sm">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm animate-pulse">Loading users…</p>
        </div>
      ) : users.length === 0 && !error ? (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm">No users found.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {users.map((user) => {
            const isEditing = editingUser === user.id;
            const profiles = isEditing ? editProfiles : (user.appProfiles || {});

            return (
              <div key={user.id} className="card p-5">
                {/* User header */}
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-slate-100 font-semibold">{user.name}</h3>
                    <p className="text-xs text-muted">{user.email} · EOIW: {(user as any).role || '—'} · Studio: {(user as any).studio_role || '—'} · {user.tenant}</p>
                  </div>
                  <div className="flex gap-2">
                    {isEditing ? (
                      <>
                        <button
                          onClick={() => saveProfiles(user.id)}
                          disabled={saving}
                          className="px-4 py-1.5 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          {saving ? 'Saving…' : 'Save'}
                        </button>
                        <button
                          onClick={cancelEdit}
                          className="px-3 py-1.5 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 transition-colors"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => startEdit(user)}
                        className="px-4 py-1.5 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 hover:border-accent/50 transition-colors"
                      >
                        Edit Profiles
                      </button>
                    )}
                  </div>
                </div>

                {/* Permissions grid */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left px-3 py-2 text-muted font-medium uppercase text-xs tracking-wide">Service</th>
                        {ALL_PERMS.map((perm) => (
                          <th key={perm} className="text-center px-3 py-2 text-muted font-medium uppercase text-xs tracking-wide w-24">{perm}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {APP_KEYS.map((app) => {
                        const perms = profiles[app] || [];
                        return (
                          <tr key={app} className="hover:bg-surface-raised/50 transition-colors">
                            <td className="px-3 py-2.5">
                              <span className="font-mono text-slate-200 text-xs">{app}</span>
                            </td>
                            {ALL_PERMS.map((perm) => {
                              const active = perms.includes(perm);
                              const colorClass = active ? PERM_COLORS[perm] : PERM_COLORS_OFF[perm];
                              return (
                                <td key={perm} className="text-center px-3 py-2.5">
                                  {isEditing ? (
                                    <button
                                      onClick={() => togglePerm(app, perm)}
                                      className={`inline-flex items-center justify-center w-16 py-1 rounded border text-xs font-semibold transition-all ${colorClass}`}
                                    >
                                      {active ? perm : '—'}
                                    </button>
                                  ) : (
                                    <span className={`inline-flex items-center justify-center w-16 py-1 rounded border text-xs font-semibold ${colorClass}`}>
                                      {active ? perm : '—'}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
