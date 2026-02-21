'use client';

import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { createBinding, deleteBinding, listBindings, resolveBindings } from '@/lib/resource-registry-api';

type Binding = {
  id: string;
  capabilityKey: string;
  capabilityVersion: string;
  env: string;
  resourceKey: string;
  resourceSelector: string;
  required: boolean;
  createdAt: string;
};

export default function BindingsPage() {
  const [filters, setFilters] = useState({ capabilityKey: '', env: '', resourceKey: '' });
  const [form, setForm] = useState({
    capabilityKey: '',
    capabilityVersion: 'active',
    env: 'DEV',
    resourceKey: '',
    resourceSelector: 'active',
    required: true,
    notes: ''
  });
  const [resolveForm, setResolveForm] = useState({ capabilityKey: '', capabilityVersion: 'active', env: 'DEV' });

  const queryKey = useMemo(() => ['bindings', filters.capabilityKey, filters.env, filters.resourceKey], [filters]);
  const query = useQuery({ queryKey, queryFn: () => listBindings(filters) });

  const createMutation = useMutation({
    mutationFn: async () => createBinding(form),
    onSuccess: () => {
      setForm({ capabilityKey: '', capabilityVersion: 'active', env: 'DEV', resourceKey: '', resourceSelector: 'active', required: true, notes: '' });
      query.refetch();
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (bindingId: string) => deleteBinding(bindingId),
    onSuccess: () => query.refetch()
  });

  const resolveMutation = useMutation({
    mutationFn: async () => resolveBindings(resolveForm)
  });

  return (
    <section className="space-y-5">
      <PageHeader title="Capability Bindings" description="Vinculos capability -> resource + painel de resolve" />

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold">Filters</p>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <input value={filters.capabilityKey} onChange={(e) => setFilters((s) => ({ ...s, capabilityKey: e.target.value }))} placeholder="capabilityKey" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={filters.env} onChange={(e) => setFilters((s) => ({ ...s, env: e.target.value }))} placeholder="env" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={filters.resourceKey} onChange={(e) => setFilters((s) => ({ ...s, resourceKey: e.target.value }))} placeholder="resourceKey" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold">Create Binding</p>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <input value={form.capabilityKey} onChange={(e) => setForm((s) => ({ ...s, capabilityKey: e.target.value }))} placeholder="capabilityKey" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={form.capabilityVersion} onChange={(e) => setForm((s) => ({ ...s, capabilityVersion: e.target.value }))} placeholder="capabilityVersion" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={form.env} onChange={(e) => setForm((s) => ({ ...s, env: e.target.value }))} placeholder="env" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={form.resourceKey} onChange={(e) => setForm((s) => ({ ...s, resourceKey: e.target.value }))} placeholder="resourceKey" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={form.resourceSelector} onChange={(e) => setForm((s) => ({ ...s, resourceSelector: e.target.value }))} placeholder="resourceSelector" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <label className="flex items-center gap-2 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm cursor-pointer">
            <input type="checkbox" checked={form.required} onChange={(e) => setForm((s) => ({ ...s, required: e.target.checked }))} />
            Required
          </label>
        </div>
        <textarea value={form.notes} onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))} placeholder="notes" className="mt-2 min-h-20 w-full rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
        {createMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(createMutation.error as Error).message}</p> : null}
        <button onClick={() => createMutation.mutate()} className="mt-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity">Create Binding</button>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Capability</th>
              <th className="pb-2">Version</th>
              <th className="pb-2">Env</th>
              <th className="pb-2">Resource</th>
              <th className="pb-2">Selector</th>
              <th className="pb-2">Required</th>
              <th className="pb-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((row: Binding) => (
              <tr key={row.id} className="border-t border-border">
                <td className="py-3">{row.capabilityKey}</td>
                <td className="py-3">{row.capabilityVersion}</td>
                <td className="py-3">{row.env}</td>
                <td className="py-3">{row.resourceKey}</td>
                <td className="py-3">{row.resourceSelector}</td>
                <td className="py-3">{row.required ? 'yes' : 'no'}</td>
                <td className="py-3">
                  <button onClick={() => deleteMutation.mutate(row.id)} className="rounded-lg bg-rose-600 px-3 py-1 text-xs text-white">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold">Resolve Test</p>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <input value={resolveForm.capabilityKey} onChange={(e) => setResolveForm((s) => ({ ...s, capabilityKey: e.target.value }))} placeholder="capabilityKey" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={resolveForm.capabilityVersion} onChange={(e) => setResolveForm((s) => ({ ...s, capabilityVersion: e.target.value }))} placeholder="capabilityVersion" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
          <input value={resolveForm.env} onChange={(e) => setResolveForm((s) => ({ ...s, env: e.target.value }))} placeholder="env" className="rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors" />
        </div>
        <button onClick={() => resolveMutation.mutate()} className="mt-2 rounded-lg bg-sky-700 px-4 py-2 text-sm text-white">Resolve</button>
        {resolveMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(resolveMutation.error as Error).message}</p> : null}
        {resolveMutation.data ? (
          <pre className="mt-3 rounded-lg bg-slate-900 p-3 text-xs text-slate-100 overflow-auto">{JSON.stringify(resolveMutation.data, null, 2)}</pre>
        ) : null}
      </div>
    </section>
  );
}
