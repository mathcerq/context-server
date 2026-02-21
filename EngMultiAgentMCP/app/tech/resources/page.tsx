'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { createResource, listResources, updateResource } from '@/lib/resource-registry-api';

type ResourceRow = {
  id: string;
  resourceKey: string;
  name: string;
  type: string;
  ownerTeam: string;
  description: string;
  isSensitive: boolean;
  tags: string[];
  dataClass: string;
  status: string;
};

const types = ['HTTP_API', 'DATABASE', 'VECTOR_DB', 'LLM_PROVIDER', 'QUEUE', 'CACHE', 'WEBHOOK', 'FILE_STORAGE', 'SECRET', 'PROMPT_TEMPLATE', 'FEATURE_FLAG', 'SERVICE', 'SDK'];

const INPUT_CLS = 'rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors';
const SELECT_CLS = 'rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent/60 focus:border-accent/40 transition-colors';

export default function ResourcesPage() {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [owner, setOwner] = useState('');
  const [tag, setTag] = useState('');

  const [form, setForm] = useState({
    resourceKey: '',
    name: '',
    type: 'HTTP_API',
    ownerTeam: '',
    description: '',
    tags: '',
    isSensitive: false,
    dataClass: 'INTERNAL'
  });

  // Edit state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    ownerTeam: '',
    description: '',
    tags: '',
    isSensitive: false,
    dataClass: ''
  });

  const queryKey = useMemo(() => ['resourceList', q, type, owner, tag], [q, type, owner, tag]);
  const query = useQuery({
    queryKey,
    queryFn: () => listResources({ q, type: type || undefined, owner: owner || undefined, tag: tag || undefined })
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      return createResource({
        resourceKey: form.resourceKey,
        name: form.name,
        type: form.type,
        ownerTeam: form.ownerTeam,
        description: form.description || null,
        tags: form.tags ? form.tags.split(',').map((v) => v.trim()).filter(Boolean) : [],
        isSensitive: form.isSensitive,
        dataClass: form.dataClass
      });
    },
    onSuccess: () => {
      setForm({ resourceKey: '', name: '', type: 'HTTP_API', ownerTeam: '', description: '', tags: '', isSensitive: false, dataClass: 'INTERNAL' });
      query.refetch();
    }
  });

  const updateMutation = useMutation({
    mutationFn: async (resourceKey: string) => {
      return updateResource(resourceKey, {
        name: editForm.name,
        ownerTeam: editForm.ownerTeam,
        description: editForm.description || null,
        tags: editForm.tags ? editForm.tags.split(',').map((v) => v.trim()).filter(Boolean) : [],
        isSensitive: editForm.isSensitive,
        dataClass: editForm.dataClass
      });
    },
    onSuccess: () => {
      setEditingKey(null);
      query.refetch();
    }
  });

  const startEdit = (resource: ResourceRow) => {
    setEditingKey(resource.resourceKey);
    setEditForm({
      name: resource.name,
      ownerTeam: resource.ownerTeam,
      description: resource.description || '',
      tags: (resource.tags || []).join(', '),
      isSensitive: resource.isSensitive,
      dataClass: resource.dataClass || 'INTERNAL'
    });
  };

  return (
    <section className="space-y-5">
      <PageHeader title="Resources" description="Cadastro e listagem de recursos do Resource Registry" />

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold text-slate-100">Filtros</p>
        <div className="mt-3 grid gap-2 md:grid-cols-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="q (name/key)" className={INPUT_CLS} />
          <select value={type} onChange={(e) => setType(e.target.value)} className={SELECT_CLS}>
            <option value="">Type</option>
            {types.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="owner" className={INPUT_CLS} />
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="tag" className={INPUT_CLS} />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold text-slate-100">Create Resource</p>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <input value={form.resourceKey} onChange={(e) => setForm((s) => ({ ...s, resourceKey: e.target.value }))} placeholder="resourceKey" className={INPUT_CLS} />
          <input value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} placeholder="name" className={INPUT_CLS} />
          <input value={form.ownerTeam} onChange={(e) => setForm((s) => ({ ...s, ownerTeam: e.target.value }))} placeholder="ownerTeam" className={INPUT_CLS} />
          <select value={form.type} onChange={(e) => setForm((s) => ({ ...s, type: e.target.value }))} className={SELECT_CLS}>
            {types.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <input value={form.dataClass} onChange={(e) => setForm((s) => ({ ...s, dataClass: e.target.value }))} placeholder="dataClass" className={INPUT_CLS} />
          <input value={form.tags} onChange={(e) => setForm((s) => ({ ...s, tags: e.target.value }))} placeholder="tags (csv)" className={INPUT_CLS} />
          <input value={form.description} onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))} placeholder="description" className={`${INPUT_CLS} md:col-span-2`} />
          <label className="flex items-center gap-2 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 cursor-pointer hover:bg-surface-hover/80 transition-colors">
            <input type="checkbox" checked={form.isSensitive} onChange={(e) => setForm((s) => ({ ...s, isSensitive: e.target.checked }))} className="accent-accent w-4 h-4" />
            Sensitive
          </label>
        </div>
        {createMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(createMutation.error as Error).message}</p> : null}
        <button
          onClick={() => createMutation.mutate()}
          disabled={createMutation.isPending}
          className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {createMutation.isPending ? 'Creating…' : 'Create'}
        </button>
      </div>

      {/* Edit Panel */}
      {editingKey && (
        <div className="rounded-2xl border border-accent/30 bg-surface-raised p-4 shadow-soft">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-slate-100">Editar Resource: <span className="text-accent-light font-mono">{editingKey}</span></p>
            <button onClick={() => setEditingKey(null)} className="text-muted text-xs hover:text-slate-200">Cancelar</button>
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            <input value={editForm.name} onChange={(e) => setEditForm((s) => ({ ...s, name: e.target.value }))} placeholder="name" className={INPUT_CLS} />
            <input value={editForm.ownerTeam} onChange={(e) => setEditForm((s) => ({ ...s, ownerTeam: e.target.value }))} placeholder="ownerTeam" className={INPUT_CLS} />
            <input value={editForm.dataClass} onChange={(e) => setEditForm((s) => ({ ...s, dataClass: e.target.value }))} placeholder="dataClass" className={INPUT_CLS} />
            <input value={editForm.tags} onChange={(e) => setEditForm((s) => ({ ...s, tags: e.target.value }))} placeholder="tags (csv)" className={INPUT_CLS} />
            <input value={editForm.description} onChange={(e) => setEditForm((s) => ({ ...s, description: e.target.value }))} placeholder="description" className={`${INPUT_CLS} md:col-span-2`} />
            <label className="flex items-center gap-2 rounded-lg border border-slate-600/40 bg-surface-hover px-3 py-2.5 text-sm text-slate-100 cursor-pointer hover:bg-surface-hover/80 transition-colors">
              <input type="checkbox" checked={editForm.isSensitive} onChange={(e) => setEditForm((s) => ({ ...s, isSensitive: e.target.checked }))} className="accent-accent w-4 h-4" />
              Sensitive
            </label>
          </div>
          {updateMutation.isError ? <p className="mt-2 text-sm text-rose-300">{(updateMutation.error as Error).message}</p> : null}
          <button
            onClick={() => updateMutation.mutate(editingKey)}
            disabled={updateMutation.isPending}
            className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {updateMutation.isPending ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        {query.isLoading ? (
          <p className="text-muted text-sm animate-pulse py-4 text-center">Loading resources…</p>
        ) : query.isError ? (
          <p className="text-rose-300 text-sm py-4 text-center">{(query.error as Error).message}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2 px-2">Key</th>
                <th className="pb-2 px-2">Name</th>
                <th className="pb-2 px-2">Type</th>
                <th className="pb-2 px-2">Owner</th>
                <th className="pb-2 px-2">Sensitive</th>
                <th className="pb-2 px-2">Tags</th>
                <th className="pb-2 px-2">Status</th>
                <th className="pb-2 px-2"></th>
              </tr>
            </thead>
            <tbody>
              {(query.data?.items || []).map((resource: ResourceRow) => (
                <tr key={resource.id} className="border-t border-border hover:bg-surface-raised/50 transition-colors">
                  <td className="py-3 px-2 font-medium">
                    <Link href={`/tech/resources/${encodeURIComponent(resource.resourceKey)}`} className="text-accent-light hover:underline">
                      {resource.resourceKey}
                    </Link>
                  </td>
                  <td className="py-3 px-2 text-slate-300">{resource.name}</td>
                  <td className="py-3 px-2">
                    <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-light text-xs font-medium">{resource.type}</span>
                  </td>
                  <td className="py-3 px-2 text-slate-300">{resource.ownerTeam}</td>
                  <td className="py-3 px-2">{resource.isSensitive ? <span className="text-amber-300 text-xs">yes</span> : <span className="text-muted text-xs">no</span>}</td>
                  <td className="py-3 px-2 text-xs text-muted">{(resource.tags || []).join(', ') || '—'}</td>
                  <td className="py-3 px-2"><StatusBadge value={resource.status} /></td>
                  <td className="py-3 px-2">
                    <button
                      onClick={() => startEdit(resource)}
                      className="px-2.5 py-1 rounded text-xs font-semibold bg-slate-500/20 text-slate-300 hover:bg-slate-500/30 transition-colors"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
              {(query.data?.items || []).length === 0 && (
                <tr><td colSpan={8} className="py-6 text-center text-muted text-sm">No resources found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
