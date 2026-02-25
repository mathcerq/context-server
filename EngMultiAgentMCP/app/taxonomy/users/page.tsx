'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useState } from 'react';
import { z } from 'zod';
import { APP_KEYS } from '@/lib/auth/types';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const schema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(4),
  eoiw_role: z.string().optional(),
  studio_role: z.enum(['operator', 'ops_lead', 'tech_lead', 'admin', 'auditor']),
  tenant: z.string().min(1)
});

type FormData = z.infer<typeof schema>;
type ProfileLevel = 'NONE' | 'READ' | 'WRITE' | 'ADMIN';

const levels: ProfileLevel[] = ['NONE', 'READ', 'WRITE', 'ADMIN'];
const studioRoles = ['operator', 'ops_lead', 'tech_lead', 'admin', 'auditor'] as const;
const eoiwRoles = ['CALL_CENTER_AGENT', 'SUPERVISOR', 'ADMIN'] as const;

const INPUT_CLS = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-200 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/50';
const SELECT_CLS = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-accent/50';
const SELECT_SMALL_CLS = 'rounded-lg border border-border bg-surface px-2 py-1 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-accent/50';

async function fetchUsers() {
  const res = await fetch('/api/auth/users', { cache: 'no-store' });
  if (res.status === 401) { window.location.href = '/login'; return []; }
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || 'Failed to fetch users');
  return body.items || [];
}

async function patchUser(userId: string, patch: Record<string, unknown>) {
  const res = await fetch(`/api/auth/users/${userId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || 'Failed to update user');
  return body;
}

async function removeUser(userId: string) {
  const res = await fetch(`/api/auth/users/${userId}`, { method: 'DELETE' });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || 'Failed to delete user');
  return body;
}

export default function UsersAdminPage() {
  const queryClient = useQueryClient();
  const users = useQuery({ queryKey: ['authUsers'], queryFn: fetchUsers });
  const [profiles, setProfiles] = useState<Record<string, ProfileLevel>>(
    Object.fromEntries(APP_KEYS.map((key) => [key, 'READ']))
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{ name: string; studio_role: string; eoiw_role: string; tenant: string }>({ name: '', studio_role: '', eoiw_role: '', tenant: '' });
  const [editProfiles, setEditProfiles] = useState<Record<string, ProfileLevel>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const form = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', eoiw_role: 'CALL_CENTER_AGENT', studio_role: 'operator', tenant: 'default' }
  });

  const createUser = useMutation({
    mutationFn: async (payload: FormData) => {
      const appProfiles = Object.fromEntries(
        APP_KEYS.map((key) => {
          const level = profiles[key] || 'NONE';
          if (level === 'NONE') return [key, []];
          if (level === 'READ') return [key, ['READ']];
          if (level === 'WRITE') return [key, ['READ', 'WRITE']];
          return [key, ['READ', 'WRITE', 'ADMIN']];
        })
      );
      const res = await fetch('/api/auth/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payload.name,
          email: payload.email,
          password: payload.password,
          eoiw_role: payload.eoiw_role || 'CALL_CENTER_AGENT',
          studio_role: payload.studio_role,
          tenant: payload.tenant,
          appProfiles
        })
      });
      if (res.status === 401) { window.location.href = '/login'; return; }
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to create user');
      return body;
    },
    onSuccess: () => {
      form.reset({ name: '', email: '', password: '', eoiw_role: 'CALL_CENTER_AGENT', studio_role: 'operator', tenant: 'default' });
      setProfiles(Object.fromEntries(APP_KEYS.map((key) => [key, 'READ'])));
      setSuccessMsg('Usuario criado com sucesso.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ userId, patch }: { userId: string; patch: Record<string, unknown> }) => patchUser(userId, patch),
    onSuccess: () => {
      setEditingId(null);
      setSuccessMsg('Usuario atualizado.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ userId, isActive }: { userId: string; isActive: boolean }) => patchUser(userId, { isActive }),
    onSuccess: (_data, vars) => {
      setSuccessMsg(vars.isActive ? 'Usuario ativado.' : 'Usuario desativado.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => removeUser(userId),
    onSuccess: () => {
      setConfirmDeleteId(null);
      setSuccessMsg('Usuario excluido.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setSuccessMsg(null);
    await createUser.mutateAsync(values);
  });

  function profileLevelFromPerms(perms: string[]): ProfileLevel {
    if (!perms || perms.length === 0) return 'NONE';
    if (perms.includes('ADMIN')) return 'ADMIN';
    if (perms.includes('WRITE')) return 'WRITE';
    if (perms.includes('READ')) return 'READ';
    return 'NONE';
  }

  function startEdit(u: any) {
    setEditingId(u.id);
    setEditForm({ name: u.name, studio_role: u.studio_role || '', eoiw_role: u.role || '', tenant: u.tenant || 'default' });
    const existing = u.app_profiles || u.appProfiles || {};
    const resolved: Record<string, ProfileLevel> = {};
    for (const key of APP_KEYS) {
      resolved[key] = profileLevelFromPerms(existing[key] || []);
    }
    setEditProfiles(resolved);
  }

  function saveEdit(userId: string) {
    const appProfiles = Object.fromEntries(
      APP_KEYS.map((key) => {
        const level = editProfiles[key] || 'NONE';
        if (level === 'NONE') return [key, []];
        if (level === 'READ') return [key, ['READ']];
        if (level === 'WRITE') return [key, ['READ', 'WRITE']];
        return [key, ['READ', 'WRITE', 'ADMIN']];
      })
    );
    updateMutation.mutate({ userId, patch: { name: editForm.name, studio_role: editForm.studio_role, eoiw_role: editForm.eoiw_role, tenant: editForm.tenant, appProfiles } });
  }

  return (
    <section className="space-y-5">
      <PageHeader title="Usuarios & Permissoes" description="Gestao unificada de usuarios — EOIW e Studio compartilham a mesma base" />

      {successMsg && (
        <div className="card p-3 border border-emerald-500/30 bg-emerald-500/10">
          <p className="text-emerald-300 text-sm">{successMsg}</p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={onSubmit} className="card p-4">
          <h3 className="text-lg font-semibold text-slate-100">Novo Usuario</h3>
          <div className="mt-3 space-y-2">
            <input {...form.register('name')} placeholder="Nome" className={INPUT_CLS} />
            <input {...form.register('email')} placeholder="Email" className={INPUT_CLS} />
            <input {...form.register('password')} type="password" placeholder="Senha" className={INPUT_CLS} />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-muted block mb-1">Role EOIW</label>
                <select {...form.register('eoiw_role')} className={SELECT_CLS}>
                  {eoiwRoles.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Role Studio</label>
                <select {...form.register('studio_role')} className={SELECT_CLS}>
                  {studioRoles.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>
            <input {...form.register('tenant')} placeholder="Tenant" className={INPUT_CLS} />
          </div>
          {createUser.isError ? <p className="mt-2 text-sm text-rose-300">{(createUser.error as Error).message}</p> : null}
          <button type="submit" disabled={createUser.isPending} className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-50">
            {createUser.isPending ? 'Criando…' : 'Cadastrar'}
          </button>
        </form>

        <div className="card p-4">
          <h3 className="text-lg font-semibold text-slate-100">Perfis por Aplicacao</h3>
          <p className="text-xs text-muted mt-1 mb-3">Define o nivel de acesso do novo usuario em cada servico.</p>
          <div className="grid grid-cols-1 gap-2 text-sm">
            {APP_KEYS.map((app) => (
              <div key={app} className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
                <span className="text-slate-200 font-mono text-xs">{app}</span>
                <select
                  value={profiles[app] || 'READ'}
                  onChange={(e) => setProfiles((prev) => ({ ...prev, [app]: e.target.value as ProfileLevel }))}
                  className={SELECT_SMALL_CLS}
                >
                  {levels.map((level) => (
                    <option key={level} value={level}>{level}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-4 overflow-x-auto">
        <h3 className="mb-3 text-lg font-semibold text-slate-100">Usuarios</h3>
        {users.isLoading ? (
          <p className="text-muted text-sm animate-pulse py-4 text-center">Loading users…</p>
        ) : (users.data || []).length === 0 ? (
          <p className="text-muted text-sm py-4 text-center">Nenhum usuario encontrado.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2 px-2">Nome</th>
                <th className="pb-2 px-2">Email</th>
                <th className="pb-2 px-2">EOIW</th>
                <th className="pb-2 px-2">Studio</th>
                <th className="pb-2 px-2">Tenant</th>
                <th className="pb-2 px-2">Status</th>
                <th className="pb-2 px-2 text-right">Acoes</th>
              </tr>
            </thead>
            <tbody>
              {(users.data || []).map((u: any) => editingId === u.id ? (
                <tr key={u.id} className="border-t border-border">
                  <td colSpan={7} className="py-3 px-2">
                    <div className="space-y-3">
                      <div className="grid grid-cols-5 gap-2 items-end">
                        <div>
                          <label className="text-[10px] text-muted uppercase tracking-wider block mb-1">Nome</label>
                          <input
                            value={editForm.name}
                            onChange={(e) => setEditForm((s) => ({ ...s, name: e.target.value }))}
                            className="rounded border border-border bg-surface px-2 py-1.5 text-sm text-slate-200 w-full"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-muted uppercase tracking-wider block mb-1">EOIW</label>
                          <select
                            value={editForm.eoiw_role}
                            onChange={(e) => setEditForm((s) => ({ ...s, eoiw_role: e.target.value }))}
                            className="rounded border border-border bg-surface px-2 py-1.5 text-xs text-slate-200 w-full"
                          >
                            {eoiwRoles.map((r) => <option key={r} value={r}>{r}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-muted uppercase tracking-wider block mb-1">Studio</label>
                          <select
                            value={editForm.studio_role}
                            onChange={(e) => setEditForm((s) => ({ ...s, studio_role: e.target.value }))}
                            className="rounded border border-border bg-surface px-2 py-1.5 text-xs text-slate-200 w-full"
                          >
                            {studioRoles.map((r) => <option key={r} value={r}>{r}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-muted uppercase tracking-wider block mb-1">Tenant</label>
                          <input
                            value={editForm.tenant}
                            onChange={(e) => setEditForm((s) => ({ ...s, tenant: e.target.value }))}
                            className="rounded border border-border bg-surface px-2 py-1.5 text-sm text-slate-200 w-full"
                          />
                        </div>
                        <div className="flex gap-1 justify-end">
                          <button
                            onClick={() => saveEdit(u.id)}
                            disabled={updateMutation.isPending}
                            className="rounded bg-emerald-600 px-3 py-1.5 text-xs text-white hover:opacity-90 disabled:opacity-50"
                          >
                            Salvar
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="rounded bg-surface px-3 py-1.5 text-xs text-muted border border-border hover:text-slate-200"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] text-muted uppercase tracking-wider block mb-1.5">Perfis por Aplicacao</label>
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
                          {APP_KEYS.map((app) => (
                            <div key={app} className="flex items-center justify-between rounded border border-border bg-surface px-2 py-1.5">
                              <span className="text-slate-300 font-mono text-[10px] truncate mr-2">{app}</span>
                              <select
                                value={editProfiles[app] || 'NONE'}
                                onChange={(e) => setEditProfiles((prev) => ({ ...prev, [app]: e.target.value as ProfileLevel }))}
                                className="rounded border border-border bg-surface-raised px-1.5 py-0.5 text-[10px] text-slate-200 focus:outline-none"
                              >
                                {levels.map((level) => (
                                  <option key={level} value={level}>{level}</option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={u.id} className="border-t border-border hover:bg-surface-raised/50 transition-colors">
                      <td className="py-3 px-2 font-medium text-slate-100">{u.name}</td>
                      <td className="py-3 px-2 text-slate-300 text-xs">{u.email}</td>
                      <td className="py-3 px-2"><StatusBadge value={u.role || '—'} /></td>
                      <td className="py-3 px-2"><StatusBadge value={u.studio_role || '—'} /></td>
                      <td className="py-3 px-2 text-slate-300">{u.tenant || 'default'}</td>
                      <td className="py-3 px-2">
                        <StatusBadge value={u.is_active === false ? 'inactive' : 'active'} />
                      </td>
                      <td className="py-3 px-2 text-right space-x-1">
                        <button
                          onClick={() => startEdit(u)}
                          className="rounded bg-accent/20 px-2 py-1 text-xs text-accent-light hover:bg-accent/30"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => toggleActiveMutation.mutate({ userId: u.id, isActive: u.is_active === false })}
                          disabled={toggleActiveMutation.isPending}
                          className={`rounded px-2 py-1 text-xs hover:opacity-90 disabled:opacity-50 ${
                            u.is_active === false
                              ? 'bg-emerald-600/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {u.is_active === false ? 'Ativar' : 'Desativar'}
                        </button>
                        {confirmDeleteId === u.id ? (
                          <span className="inline-flex gap-1">
                            <button
                              onClick={() => deleteMutation.mutate(u.id)}
                              disabled={deleteMutation.isPending}
                              className="rounded bg-rose-600 px-2 py-1 text-xs text-white hover:opacity-90 disabled:opacity-50"
                            >
                              Confirmar
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded bg-surface px-2 py-1 text-xs text-muted border border-border hover:text-slate-200"
                            >
                              Nao
                            </button>
                          </span>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(u.id)}
                            className="rounded bg-rose-500/20 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/30"
                          >
                            Excluir
                          </button>
                        )}
                      </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(updateMutation.isError || toggleActiveMutation.isError || deleteMutation.isError) && (
          <p className="mt-2 text-sm text-rose-300">
            {((updateMutation.error || toggleActiveMutation.error || deleteMutation.error) as Error)?.message}
          </p>
        )}
      </div>
    </section>
  );
}
