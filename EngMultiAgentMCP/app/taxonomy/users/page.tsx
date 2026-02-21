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
  role: z.enum(['operator', 'ops_lead', 'tech_lead', 'admin', 'auditor']),
  tenant: z.string().min(1)
});

type FormData = z.infer<typeof schema>;
type ProfileLevel = 'NONE' | 'READ' | 'WRITE' | 'ADMIN';

const levels: ProfileLevel[] = ['NONE', 'READ', 'WRITE', 'ADMIN'];
const roles = ['operator', 'ops_lead', 'tech_lead', 'admin', 'auditor'] as const;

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
  const [editForm, setEditForm] = useState<{ name: string; role: string; tenant: string }>({ name: '', role: '', tenant: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const form = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', role: 'operator', tenant: 'default' }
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
        body: JSON.stringify({ ...payload, appProfiles })
      });
      if (res.status === 401) { window.location.href = '/login'; return; }
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to create user');
      return body;
    },
    onSuccess: () => {
      form.reset({ name: '', email: '', password: '', role: 'operator', tenant: 'default' });
      setProfiles(Object.fromEntries(APP_KEYS.map((key) => [key, 'READ'])));
      setSuccessMsg('User created successfully.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ userId, patch }: { userId: string; patch: Record<string, unknown> }) => patchUser(userId, patch),
    onSuccess: () => {
      setEditingId(null);
      setSuccessMsg('User updated.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ userId, isActive }: { userId: string; isActive: boolean }) => patchUser(userId, { isActive }),
    onSuccess: (_data, vars) => {
      setSuccessMsg(vars.isActive ? 'User activated.' : 'User deactivated.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => removeUser(userId),
    onSuccess: () => {
      setConfirmDeleteId(null);
      setSuccessMsg('User deleted.');
      queryClient.invalidateQueries({ queryKey: ['authUsers'] });
    }
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setSuccessMsg(null);
    await createUser.mutateAsync(values);
  });

  function startEdit(u: any) {
    setEditingId(u.id);
    setEditForm({ name: u.name, role: u.role, tenant: u.tenant });
  }

  function saveEdit(userId: string) {
    updateMutation.mutate({ userId, patch: editForm });
  }

  return (
    <section className="space-y-5">
      <PageHeader title="Users & Access Profiles" description="Cadastro de usuarios e perfis por aplicação" />

      {successMsg && (
        <div className="card p-3 border border-emerald-500/30 bg-emerald-500/10">
          <p className="text-emerald-300 text-sm">{successMsg}</p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={onSubmit} className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
          <h3 className="text-lg font-semibold text-slate-100">Novo Usuario</h3>
          <div className="mt-3 space-y-2">
            <input {...form.register('name')} placeholder="Nome" className={INPUT_CLS} />
            <input {...form.register('email')} placeholder="Email" className={INPUT_CLS} />
            <input {...form.register('password')} type="password" placeholder="Senha" className={INPUT_CLS} />
            <select {...form.register('role')} className={SELECT_CLS}>
              <option value="operator">operator</option>
              <option value="ops_lead">ops_lead</option>
              <option value="tech_lead">tech_lead</option>
              <option value="auditor">auditor</option>
              <option value="admin">admin</option>
            </select>
            <input {...form.register('tenant')} placeholder="Tenant" className={INPUT_CLS} />
          </div>
          {createUser.isError ? <p className="mt-2 text-sm text-rose-300">{(createUser.error as Error).message}</p> : null}
          <button type="submit" disabled={createUser.isPending} className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-50">
            {createUser.isPending ? 'Criando…' : 'Cadastrar'}
          </button>
        </form>

        <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
          <h3 className="text-lg font-semibold text-slate-100">Perfis por Aplicacao</h3>
          <p className="text-xs text-muted mt-1 mb-3">Define o nível de acesso do novo usuário em cada serviço.</p>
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

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <h3 className="mb-3 text-lg font-semibold text-slate-100">Usuarios</h3>
        {users.isLoading ? (
          <p className="text-muted text-sm animate-pulse py-4 text-center">Loading users…</p>
        ) : (users.data || []).length === 0 ? (
          <p className="text-muted text-sm py-4 text-center">No users found.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2 px-2">Nome</th>
                <th className="pb-2 px-2">Email</th>
                <th className="pb-2 px-2">Role</th>
                <th className="pb-2 px-2">Tenant</th>
                <th className="pb-2 px-2">Status</th>
                <th className="pb-2 px-2">Profiles</th>
                <th className="pb-2 px-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {(users.data || []).map((u: any) => (
                <tr key={u.id} className="border-t border-border hover:bg-surface-raised/50 transition-colors">
                  {editingId === u.id ? (
                    <>
                      <td className="py-2 px-2">
                        <input
                          value={editForm.name}
                          onChange={(e) => setEditForm((s) => ({ ...s, name: e.target.value }))}
                          className="rounded border border-border bg-surface px-2 py-1 text-sm text-slate-200 w-full"
                        />
                      </td>
                      <td className="py-2 px-2 text-slate-400 text-xs">{u.email}</td>
                      <td className="py-2 px-2">
                        <select
                          value={editForm.role}
                          onChange={(e) => setEditForm((s) => ({ ...s, role: e.target.value }))}
                          className="rounded border border-border bg-surface px-2 py-1 text-xs text-slate-200"
                        >
                          {roles.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          value={editForm.tenant}
                          onChange={(e) => setEditForm((s) => ({ ...s, tenant: e.target.value }))}
                          className="rounded border border-border bg-surface px-2 py-1 text-sm text-slate-200 w-24"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <StatusBadge value={u.isActive === false ? 'inactive' : 'active'} />
                      </td>
                      <td className="py-2 px-2 text-xs text-muted">{Object.keys(u.appProfiles || {}).length} apps</td>
                      <td className="py-2 px-2 text-right space-x-1">
                        <button
                          onClick={() => saveEdit(u.id)}
                          disabled={updateMutation.isPending}
                          className="rounded bg-emerald-600 px-2 py-1 text-xs text-white hover:opacity-90 disabled:opacity-50"
                        >
                          Salvar
                        </button>
                        <button
                          onClick={() => setEditingId(null)}
                          className="rounded bg-surface px-2 py-1 text-xs text-muted border border-border hover:text-slate-200"
                        >
                          Cancelar
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-3 px-2 font-medium text-slate-100">{u.name}</td>
                      <td className="py-3 px-2 text-slate-300">{u.email}</td>
                      <td className="py-3 px-2"><StatusBadge value={u.role} /></td>
                      <td className="py-3 px-2 text-slate-300">{u.tenant}</td>
                      <td className="py-3 px-2">
                        <StatusBadge value={u.isActive === false ? 'inactive' : 'active'} />
                      </td>
                      <td className="py-3 px-2 text-xs text-muted">{Object.keys(u.appProfiles || {}).length} apps</td>
                      <td className="py-3 px-2 text-right space-x-1">
                        <button
                          onClick={() => startEdit(u)}
                          className="rounded bg-accent/20 px-2 py-1 text-xs text-accent-light hover:bg-accent/30"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => toggleActiveMutation.mutate({ userId: u.id, isActive: u.isActive === false })}
                          disabled={toggleActiveMutation.isPending}
                          className={`rounded px-2 py-1 text-xs hover:opacity-90 disabled:opacity-50 ${
                            u.isActive === false
                              ? 'bg-emerald-600/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {u.isActive === false ? 'Ativar' : 'Desativar'}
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
                              Não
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
                    </>
                  )}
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
