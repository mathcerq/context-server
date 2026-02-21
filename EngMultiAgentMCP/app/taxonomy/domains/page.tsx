'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

interface DomainRow {
  id: string;
  name: string;
  label: string;
  description: string;
  isActive: boolean;
  createdAt: string;
}

const INPUT_CLS = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-slate-200 placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/50';

async function fetchDomains() {
  const res = await fetch('/api/domains', { cache: 'no-store' });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || 'Failed to fetch domains');
  return body.items || [];
}

export default function DomainsPage() {
  const queryClient = useQueryClient();
  const domains = useQuery({ queryKey: ['domains'], queryFn: fetchDomains });

  const [form, setForm] = useState({ name: '', label: '', description: '' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: '', label: '', description: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/domains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to create domain');
      return body;
    },
    onSuccess: () => {
      setForm({ name: '', label: '', description: '' });
      setSuccessMsg('Domain created.');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Record<string, unknown> }) => {
      const res = await fetch(`/api/domains/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to update domain');
      return body;
    },
    onSuccess: () => {
      setEditingId(null);
      setSuccessMsg('Domain updated.');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    }
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const res = await fetch(`/api/domains/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to update domain');
      return body;
    },
    onSuccess: (_data, vars) => {
      setSuccessMsg(vars.isActive ? 'Domain activated.' : 'Domain deactivated.');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/domains/${id}`, { method: 'DELETE' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Failed to delete domain');
      return body;
    },
    onSuccess: () => {
      setConfirmDeleteId(null);
      setSuccessMsg('Domain deleted.');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    }
  });

  function startEdit(d: DomainRow) {
    setEditingId(d.id);
    setEditForm({ name: d.name, label: d.label, description: d.description });
  }

  return (
    <section className="space-y-5">
      <PageHeader title="Domínios" description="Cadastro e gestão de domínios de negócio" />

      {successMsg && (
        <div className="card p-3 border border-emerald-500/30 bg-emerald-500/10">
          <p className="text-emerald-300 text-sm">{successMsg}</p>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <h3 className="text-lg font-semibold text-slate-100">Novo Domínio</h3>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <input
            value={form.name}
            onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
            placeholder="Nome (key)"
            className={INPUT_CLS}
          />
          <input
            value={form.label}
            onChange={(e) => setForm((s) => ({ ...s, label: e.target.value }))}
            placeholder="Label (display)"
            className={INPUT_CLS}
          />
          <input
            value={form.description}
            onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
            placeholder="Descrição"
            className={INPUT_CLS}
          />
        </div>
        {createMutation.isError && (
          <p className="mt-2 text-sm text-rose-300">{(createMutation.error as Error).message}</p>
        )}
        <button
          onClick={() => createMutation.mutate()}
          disabled={createMutation.isPending || !form.name || !form.label}
          className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {createMutation.isPending ? 'Criando…' : 'Cadastrar'}
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <h3 className="mb-3 text-lg font-semibold text-slate-100">Domínios</h3>
        {domains.isLoading ? (
          <p className="text-muted text-sm animate-pulse py-4 text-center">Loading domains…</p>
        ) : domains.isError ? (
          <p className="text-rose-300 text-sm py-4 text-center">{(domains.error as Error).message}</p>
        ) : (domains.data || []).length === 0 ? (
          <p className="text-muted text-sm py-4 text-center">No domains found.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2 px-2">Nome</th>
                <th className="pb-2 px-2">Label</th>
                <th className="pb-2 px-2">Descrição</th>
                <th className="pb-2 px-2">Status</th>
                <th className="pb-2 px-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {(domains.data || []).map((d: DomainRow) => (
                <tr key={d.id} className="border-t border-border hover:bg-surface-raised/50 transition-colors">
                  {editingId === d.id ? (
                    <>
                      <td className="py-2 px-2">
                        <input
                          value={editForm.name}
                          onChange={(e) => setEditForm((s) => ({ ...s, name: e.target.value }))}
                          className="rounded border border-border bg-surface px-2 py-1 text-sm text-slate-200 w-full"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          value={editForm.label}
                          onChange={(e) => setEditForm((s) => ({ ...s, label: e.target.value }))}
                          className="rounded border border-border bg-surface px-2 py-1 text-sm text-slate-200 w-full"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          value={editForm.description}
                          onChange={(e) => setEditForm((s) => ({ ...s, description: e.target.value }))}
                          className="rounded border border-border bg-surface px-2 py-1 text-sm text-slate-200 w-full"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <StatusBadge value={d.isActive ? 'active' : 'inactive'} />
                      </td>
                      <td className="py-2 px-2 text-right space-x-1">
                        <button
                          onClick={() => updateMutation.mutate({ id: d.id, patch: editForm })}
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
                      <td className="py-3 px-2 font-medium text-slate-100">{d.name}</td>
                      <td className="py-3 px-2 text-slate-300">{d.label}</td>
                      <td className="py-3 px-2 text-slate-400 text-xs">{d.description || '—'}</td>
                      <td className="py-3 px-2">
                        <StatusBadge value={d.isActive ? 'active' : 'inactive'} />
                      </td>
                      <td className="py-3 px-2 text-right space-x-1">
                        <button
                          onClick={() => startEdit(d)}
                          className="rounded bg-accent/20 px-2 py-1 text-xs text-accent-light hover:bg-accent/30"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => toggleActiveMutation.mutate({ id: d.id, isActive: !d.isActive })}
                          disabled={toggleActiveMutation.isPending}
                          className={`rounded px-2 py-1 text-xs hover:opacity-90 disabled:opacity-50 ${
                            d.isActive
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-600/20 text-emerald-300'
                          }`}
                        >
                          {d.isActive ? 'Desativar' : 'Ativar'}
                        </button>
                        {confirmDeleteId === d.id ? (
                          <span className="inline-flex gap-1">
                            <button
                              onClick={() => deleteMutation.mutate(d.id)}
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
                            onClick={() => setConfirmDeleteId(d.id)}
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
