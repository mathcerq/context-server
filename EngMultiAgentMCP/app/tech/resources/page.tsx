'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useQuery } from '@/hooks/use-query';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { createResource, listResources } from '@/lib/resource-registry-api';

type ResourceRow = {
  id: string;
  resourceKey: string;
  name: string;
  type: string;
  ownerTeam: string;
  isSensitive: boolean;
  tags: string[];
  status: string;
};

const types = ['HTTP_API', 'DATABASE', 'VECTOR_DB', 'LLM_PROVIDER', 'QUEUE', 'CACHE', 'WEBHOOK', 'FILE_STORAGE', 'SECRET', 'PROMPT_TEMPLATE', 'FEATURE_FLAG', 'SERVICE', 'SDK'];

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

  return (
    <section className="space-y-5">
      <PageHeader title="Resources" description="Cadastro e listagem de recursos do Resource Registry" />

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold">Filtros</p>
        <div className="mt-3 grid gap-2 md:grid-cols-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="q (name/key)" className="rounded-lg border border-border px-3 py-2 text-sm" />
          <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-lg border border-border px-3 py-2 text-sm">
            <option value="">Type</option>
            {types.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="owner" className="rounded-lg border border-border px-3 py-2 text-sm" />
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="tag" className="rounded-lg border border-border px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p className="text-sm font-semibold">Create Resource</p>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <input value={form.resourceKey} onChange={(e) => setForm((s) => ({ ...s, resourceKey: e.target.value }))} placeholder="resourceKey" className="rounded-lg border border-border px-3 py-2 text-sm" />
          <input value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} placeholder="name" className="rounded-lg border border-border px-3 py-2 text-sm" />
          <input value={form.ownerTeam} onChange={(e) => setForm((s) => ({ ...s, ownerTeam: e.target.value }))} placeholder="ownerTeam" className="rounded-lg border border-border px-3 py-2 text-sm" />
          <select value={form.type} onChange={(e) => setForm((s) => ({ ...s, type: e.target.value }))} className="rounded-lg border border-border px-3 py-2 text-sm">
            {types.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <input value={form.dataClass} onChange={(e) => setForm((s) => ({ ...s, dataClass: e.target.value }))} placeholder="dataClass" className="rounded-lg border border-border px-3 py-2 text-sm" />
          <input value={form.tags} onChange={(e) => setForm((s) => ({ ...s, tags: e.target.value }))} placeholder="tags (csv)" className="rounded-lg border border-border px-3 py-2 text-sm" />
          <input value={form.description} onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))} placeholder="description" className="rounded-lg border border-border px-3 py-2 text-sm md:col-span-2" />
          <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <input type="checkbox" checked={form.isSensitive} onChange={(e) => setForm((s) => ({ ...s, isSensitive: e.target.checked }))} />
            Sensitive
          </label>
        </div>
        {createMutation.isError ? <p className="mt-2 text-sm text-rose-600">{(createMutation.error as Error).message}</p> : null}
        <button
          onClick={() => createMutation.mutate()}
          className="mt-3 rounded-lg bg-foreground px-4 py-2 text-sm text-white"
        >
          Create
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Key</th>
              <th className="pb-2">Name</th>
              <th className="pb-2">Type</th>
              <th className="pb-2">Owner</th>
              <th className="pb-2">Sensitive</th>
              <th className="pb-2">Tags</th>
              <th className="pb-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((resource: ResourceRow) => (
              <tr key={resource.id} className="border-t border-border">
                <td className="py-3 font-medium">
                  <Link href={`/admin/resources/${encodeURIComponent(resource.resourceKey)}`} className="text-accent-light">
                    {resource.resourceKey}
                  </Link>
                </td>
                <td className="py-3">{resource.name}</td>
                <td className="py-3">{resource.type}</td>
                <td className="py-3">{resource.ownerTeam}</td>
                <td className="py-3">{resource.isSensitive ? 'yes' : 'no'}</td>
                <td className="py-3">{(resource.tags || []).join(', ') || '-'}</td>
                <td className="py-3"><StatusBadge value={resource.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
