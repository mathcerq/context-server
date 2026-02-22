'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponents, createUIComponent } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const CATEGORIES = ['FORM', 'TABLE', 'KPI_DASHBOARD', 'DETAIL_VIEW', 'WIZARD', 'CONFIRMATION', 'SUMMARY', 'CHAT_CARD', 'CUSTOM'];

export default function UIComponentsPage() {
  const [filterDomain, setFilterDomain] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['uiComponentsList', filterDomain, filterCategory, search],
    queryFn: () => fetchUIComponents({ domain: filterDomain || undefined, category: filterCategory || undefined, q: search || undefined }),
  });

  const [domains, setDomains] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ componentCode: '', name: '', category: 'CUSTOM', domain: '', ownerTeam: '', description: '' });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/domains').then(r => r.json()).then(d => setDomains(Array.isArray(d) ? d : (d.items || []))).catch(() => {});
  }, []);

  const handleCreate = async () => {
    if (!createForm.componentCode || !createForm.name || !createForm.domain || !createForm.ownerTeam) return;
    setCreating(true);
    setCreateError(null);
    try {
      await createUIComponent(createForm);
      query.refetch();
      setShowCreate(false);
      setCreateForm({ componentCode: '', name: '', category: 'CUSTOM', domain: '', ownerTeam: '', description: '' });
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const items = query.data?.items || [];

  return (
    <section className="space-y-5">
      <PageHeader title="UI Components" description="Registry of dynamic UI components for MCP Apps" />

      {/* Toolbar */}
      <div className="card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold bg-accent/20 text-accent-light px-2 py-1 rounded-full">
            {items.length} component{items.length !== 1 ? 's' : ''}
          </span>
          <input
            placeholder="Search..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="rounded-md px-3 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs w-48 focus:outline-none focus:ring-2 focus:ring-accent/60"
          />
          <select value={filterDomain} onChange={e => setFilterDomain(e.target.value)}
            className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
            <option value="">All Domains</option>
            {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
          </select>
          <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)}
            className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
            <option value="">All Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 rounded-md bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity"
        >
          + New Component
        </button>
      </div>

      {/* Table */}
      {query.isLoading ? (
        <div className="card p-6 text-center text-muted text-sm">Loading...</div>
      ) : query.isError ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">Failed to load UI components.</div>
      ) : items.length === 0 ? (
        <div className="card p-6 text-center text-muted text-sm">No UI components yet. Create the first one.</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Domain</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Versions</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((c: any) => (
                <tr key={c.id} className="hover:bg-surface-hover/50 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs">
                    <Link href={`/studio/ui-components/${c.id}`} className="text-accent-light hover:underline">{c.component_code}</Link>
                  </td>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3"><span className="text-xs px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-400">{c.category}</span></td>
                  <td className="px-4 py-3">{c.domain}</td>
                  <td className="px-4 py-3 text-muted">{c.owner_team}</td>
                  <td className="px-4 py-3 text-center">
                    <span className="text-xs">{c.version_count || 0}</span>
                    {Number(c.has_active) > 0 && <span className="ml-1 text-emerald-400 text-[10px]">ACTIVE</span>}
                  </td>
                  <td className="px-4 py-3 text-muted text-xs">{new Date(c.created_at).toLocaleDateString('pt-BR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-lg space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">New UI Component</h2>

            {createError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{createError}</div>}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted block mb-1">Component Code *</label>
                <input value={createForm.componentCode} onChange={e => setCreateForm(f => ({ ...f, componentCode: e.target.value }))}
                  placeholder="e.g. invoice-detail-view"
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Name *</label>
                <input value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Invoice Detail View"
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Category</label>
                <select value={createForm.category} onChange={e => setCreateForm(f => ({ ...f, category: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Domain *</label>
                <select value={createForm.domain} onChange={e => setCreateForm(f => ({ ...f, domain: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                  <option value="">Select...</option>
                  {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Owner Team *</label>
                <input value={createForm.ownerTeam} onChange={e => setCreateForm(f => ({ ...f, ownerTeam: e.target.value }))}
                  placeholder="e.g. platform-team"
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Description</label>
                <input value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">Cancel</button>
              <button onClick={handleCreate} disabled={creating || !createForm.componentCode || !createForm.name || !createForm.domain || !createForm.ownerTeam}
                className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {creating ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
