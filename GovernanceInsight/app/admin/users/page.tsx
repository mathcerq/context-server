'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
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

async function fetchUsers() {
  const res = await fetch('/api/auth/users', { cache: 'no-store' });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || 'Failed to fetch users');
  return body.items || [];
}

export default function UsersAdminPage() {
  const users = useQuery({ queryKey: ['authUsers'], queryFn: fetchUsers });
  const [profiles, setProfiles] = useState<Record<string, ProfileLevel>>(
    Object.fromEntries(APP_KEYS.map((key) => [key, 'READ']))
  );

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
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to create user');
      return body;
    },
    onSuccess: () => {
      form.reset({ name: '', email: '', password: '', role: 'operator', tenant: 'default' });
      setProfiles(Object.fromEntries(APP_KEYS.map((key) => [key, 'READ'])));
      users.refetch();
    }
  });

  const onSubmit = form.handleSubmit(async (values) => {
    await createUser.mutateAsync(values);
  });

  return (
    <section className="space-y-5">
      <PageHeader title="Users & Access Profiles" description="Cadastro de usuarios e perfis por aplicação" />

      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={onSubmit} className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
          <h3 className="text-lg font-semibold">Novo Usuario</h3>
          <div className="mt-3 space-y-2">
            <input {...form.register('name')} placeholder="Nome" className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
            <input {...form.register('email')} placeholder="Email" className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
            <input {...form.register('password')} type="password" placeholder="Senha" className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
            <select {...form.register('role')} className="w-full rounded-lg border border-border px-3 py-2 text-sm">
              <option value="operator">operator</option>
              <option value="ops_lead">ops_lead</option>
              <option value="tech_lead">tech_lead</option>
              <option value="auditor">auditor</option>
              <option value="admin">admin</option>
            </select>
            <input {...form.register('tenant')} placeholder="Tenant" className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          </div>
          {createUser.isError ? <p className="mt-2 text-sm text-rose-600">{(createUser.error as Error).message}</p> : null}
          <button type="submit" className="mt-4 rounded-lg bg-foreground px-4 py-2 text-sm text-white">Cadastrar</button>
        </form>

        <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
          <h3 className="text-lg font-semibold">Perfis por Aplicacao</h3>
          <div className="mt-3 grid grid-cols-1 gap-2 text-sm">
            {APP_KEYS.map((app) => (
              <div key={app} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <span>{app}</span>
                <select
                  value={profiles[app] || 'READ'}
                  onChange={(e) => setProfiles((prev) => ({ ...prev, [app]: e.target.value as ProfileLevel }))}
                  className="rounded-lg border border-border px-2 py-1 text-xs"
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
        <h3 className="mb-3 text-lg font-semibold">Usuarios</h3>
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Nome</th>
              <th className="pb-2">Email</th>
              <th className="pb-2">Role</th>
              <th className="pb-2">Tenant</th>
              <th className="pb-2">Profiles</th>
            </tr>
          </thead>
          <tbody>
            {(users.data || []).map((u: any) => (
              <tr key={u.id} className="border-t border-border">
                <td className="py-3 font-medium">{u.name}</td>
                <td className="py-3">{u.email}</td>
                <td className="py-3"><StatusBadge value={u.role} /></td>
                <td className="py-3">{u.tenant}</td>
                <td className="py-3 text-xs text-muted">{Object.keys(u.appProfiles || {}).length} apps</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
