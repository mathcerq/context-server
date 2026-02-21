'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchJourneys, createJourney } from '@/lib/api';
import { PageHeader } from '@/components/page-header';

const API_PROXY = '/api/proxy';

export default function JourneysListPage() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['journeysList'], queryFn: fetchJourneys });
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', domain: '', product_key: '', owner_team: '', description: '', assistant_id: '' });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [domains, setDomains] = useState<string[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [assistants, setAssistants] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/domains')
      .then(r => r.json())
      .then(d => setDomains((d.items || []).filter((dom: any) => dom.isActive).map((dom: any) => dom.name)))
      .catch(() => {});
    fetch(`${API_PROXY}/journey/api/products`)
      .then(r => r.json())
      .then(d => setProducts(d.items || d || []))
      .catch(() => {});
    fetch(`${API_PROXY}/context/api/assistants`)
      .then(r => r.json())
      .then(d => setAssistants(Array.isArray(d) ? d : d.items || []))
      .catch(() => {});
  }, []);

  const handleCreate = async () => {
    if (!form.name || !form.domain || !form.product_key || !form.owner_team) return;
    setCreating(true);
    setError(null);
    try {
      const payload: any = { ...form };
      if (!payload.assistant_id) delete payload.assistant_id;
      const result = await createJourney(payload);
      router.push(`/studio/journeys/${result.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const journeys = query.data?.items || [];

  if (query.isLoading) return <div className="card p-6">Loading journeys...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load journeys.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="Journeys" description="Catálogo de jornadas por domínio/produto" />

      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <span className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm text-muted">
          {journeys.length} journey{journeys.length !== 1 ? 's' : ''}
        </span>
        <button
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          + Create Journey
        </button>
      </div>

      {/* Table */}
      <div className="card p-4 overflow-x-auto">
        {journeys.length === 0 ? (
          <p className="text-center text-muted text-sm py-8">Nenhuma jornada encontrada. Crie a primeira!</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2">Journey</th>
                <th className="pb-2">Domain</th>
                <th className="pb-2">Product</th>
                <th className="pb-2">Assistant</th>
                <th className="pb-2">Owner</th>
              </tr>
            </thead>
            <tbody>
              {journeys.map((journey: any) => {
                const ast = assistants.find((a: any) => a.assistant_id === journey.assistant_id);
                return (
                  <tr key={journey.id} className="border-t border-border">
                    <td className="py-3 font-medium">
                      <Link href={`/studio/journeys/${journey.id}`} className="text-accent-light hover:underline">{journey.name}</Link>
                    </td>
                    <td className="py-3">{journey.domain}</td>
                    <td className="py-3">{journey.product_key}</td>
                    <td className="py-3">{ast ? ast.name : <span className="text-muted">—</span>}</td>
                    <td className="py-3">{journey.owner_team}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Journey Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-md space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Create Journey</h2>

            {error && <p className="text-rose-400 text-xs">{error}</p>}

            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Name</label>
                <input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Domain</label>
                <select value={form.domain} onChange={(e) => setForm(f => ({ ...f, domain: e.target.value, product_key: '' }))}
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                  <option value="">Selecione o domínio...</option>
                  {domains.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Product</label>
                <input
                  list="journey-product-options"
                  value={form.product_key}
                  onChange={(e) => setForm(f => ({ ...f, product_key: e.target.value }))}
                  placeholder="Digite ou selecione..."
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60"
                />
                <datalist id="journey-product-options">
                  {(form.domain
                    ? products.filter((p: any) => p.domain === form.domain)
                    : products
                  ).map((p: any) => (
                    <option key={p.product_key} value={p.product_key}>{p.name}</option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Assistant</label>
                <select value={form.assistant_id} onChange={(e) => setForm(f => ({ ...f, assistant_id: e.target.value }))}
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                  <option value="">Selecione o assistant...</option>
                  {assistants.filter((a: any) => a.status === 'ACTIVE').map((a: any) => (
                    <option key={a.assistant_id} value={a.assistant_id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Owner Team</label>
                <input value={form.owner_team} onChange={(e) => setForm(f => ({ ...f, owner_team: e.target.value }))}
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Description</label>
                <textarea value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} rows={2}
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancel
              </button>
              <button onClick={handleCreate} disabled={creating || !form.name || !form.domain || !form.product_key || !form.owner_team}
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
