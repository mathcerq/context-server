'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchMcpApps, createMcpApp, updateMcpApp, deleteMcpApp } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { HowItWorksMcpApps } from '@/components/how-it-works-content';
import { StatusBadge } from '@/components/status-badge';

const API_PROXY = '/api/proxy';

export default function McpAppsListPage() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['mcpApps'], queryFn: fetchMcpApps });
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '', description: '', domain: '', product_key: '', llm_resource_key: '', system_prompt: '',
    app_version: 'v2',
    intent_prompt_template: '',
    default_domain_code: '',
    intent_confidence_threshold: 0.4,
    fallback_journey_code: '',
    ui_theme: 'default',
  });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [llmResources, setLlmResources] = useState<any[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  useEffect(() => {
    fetch(`${API_PROXY}/resource/api/resources?type=LLM_PROVIDER&page=1&pageSize=50`)
      .then(r => r.json())
      .then(d => setLlmResources(d.items || []))
      .catch(() => {});
    fetch('/api/domains')
      .then(r => r.json())
      .then(d => setDomains((d.items || []).filter((dom: any) => dom.isActive).map((dom: any) => dom.name)))
      .catch(() => {});
    fetch(`${API_PROXY}/journey/api/products`)
      .then(r => r.json())
      .then(d => setProducts(d.items || d || []))
      .catch(() => {});
  }, []);

  const handleCreate = async () => {
    if (!form.name || !form.domain || !form.product_key || !form.llm_resource_key) return;
    setCreating(true);
    setError(null);
    try {
      const result = await createMcpApp(form);
      router.push(`/studio/mcp-apps/${result.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const [confirmAction, setConfirmAction] = useState<{ id: string; type: 'draft' | 'delete'; name: string } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const handleRevertToDraft = async (id: string) => {
    setActionLoading(true);
    try {
      await updateMcpApp(id, { status: 'DRAFT' });
      query.refetch();
    } catch (err) {
      alert(`Erro: ${(err as Error).message}`);
    } finally {
      setActionLoading(false);
      setConfirmAction(null);
    }
  };

  const handleDelete = async (id: string) => {
    setActionLoading(true);
    try {
      await deleteMcpApp(id);
      query.refetch();
    } catch (err) {
      alert(`Erro: ${(err as Error).message}`);
    } finally {
      setActionLoading(false);
      setConfirmAction(null);
    }
  };

  const apps = query.data?.items || [];

  if (query.isLoading) return <div className="card p-6">Loading MCP Apps...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load MCP Apps.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="MCP Apps" description="Aplicações conversacionais integradas com Journey Engine e Capability Engine" actions={<HowItWorksMcpApps />} />

      <div className="flex items-center justify-between">
        <span className="px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm text-muted">
          {apps.length} app{apps.length !== 1 ? 's' : ''}
        </span>
        <button
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          + Create MCP App
        </button>
      </div>

      {/* Apps Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {apps.length === 0 ? (
          <p className="col-span-full text-center text-muted text-sm py-8">Nenhum MCP App. Crie o primeiro!</p>
        ) : (
          apps.map((app: any) => (
            <div key={app.id} className="card p-5 hover:shadow-md transition-shadow group relative">
              <Link href={`/studio/mcp-apps/${app.id}`} className="block">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-sm group-hover:text-accent-light transition-colors">{app.name}</h3>
                  <StatusBadge value={app.status} />
                </div>
                {app.description && (
                  <p className="text-xs text-muted mb-3 line-clamp-2">{app.description}</p>
                )}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-muted uppercase tracking-wide">Domain</span>
                    <p className="font-medium mt-0.5">{app.domain}</p>
                  </div>
                  <div>
                    <span className="text-muted uppercase tracking-wide">Product</span>
                    <p className="font-medium mt-0.5">{app.product_key}</p>
                  </div>
                  <div>
                    <span className="text-muted uppercase tracking-wide">LLM</span>
                    <p className="font-medium mt-0.5">{app.llm_resource_key}</p>
                  </div>
                  <div>
                    <span className="text-muted uppercase tracking-wide">Created</span>
                    <p className="font-medium mt-0.5">{new Date(app.created_at).toLocaleDateString('pt-BR')}</p>
                  </div>
                </div>
              </Link>
              <div className="flex gap-2 mt-3 pt-3 border-t border-border">
                {(app.status === 'ACTIVE' || app.status === 'INACTIVE') && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setConfirmAction({ id: app.id, type: 'draft', name: app.name }); }}
                    className="px-3 py-1.5 rounded-md text-xs font-semibold bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition-colors"
                  >
                    Reverter para Draft
                  </button>
                )}
                {app.status === 'DRAFT' && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setConfirmAction({ id: app.id, type: 'delete', name: app.name }); }}
                    className="px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 transition-colors"
                  >
                    Excluir
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Modal */}
      {/* Confirm Action Modal */}
      {confirmAction && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setConfirmAction(null)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">
              {confirmAction.type === 'delete' ? 'Excluir MCP App' : 'Reverter para Draft'}
            </h2>
            <p className="text-sm text-muted">
              {confirmAction.type === 'delete'
                ? <>Deseja excluir permanentemente <strong className="text-white">{confirmAction.name}</strong>? Todas as sessões serão removidas.</>
                : <>Deseja reverter <strong className="text-white">{confirmAction.name}</strong> para o status Draft?</>
              }
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setConfirmAction(null)} disabled={actionLoading}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancelar
              </button>
              <button
                onClick={() => confirmAction.type === 'delete' ? handleDelete(confirmAction.id) : handleRevertToDraft(confirmAction.id)}
                disabled={actionLoading}
                className={`px-4 py-2 rounded-md text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity ${
                  confirmAction.type === 'delete' ? 'bg-rose-600' : 'bg-amber-600'
                }`}
              >
                {actionLoading ? 'Processando...' : confirmAction.type === 'delete' ? 'Excluir' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-100">Create MCP App</h2>

            {error && <p className="text-rose-400 text-xs">{error}</p>}

            <div className="space-y-3">
              {/* App Version Toggle */}
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">App Version</label>
                <div className="flex gap-2 mt-1">
                  {['v1', 'v2'].map(v => (
                    <button key={v} onClick={() => setForm(f => ({ ...f, app_version: v }))}
                      className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors ${form.app_version === v ? 'bg-accent text-white' : 'bg-surface-hover text-muted hover:text-slate-200 border border-slate-600/40'}`}>
                      {v.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Name</label>
                <input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Telecom MCP App"
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">Description</label>
                <input value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="Suporte técnico via jornada conversacional"
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Domain</label>
                  <select value={form.domain} onChange={(e) => setForm(f => ({ ...f, domain: e.target.value, product_key: '', default_domain_code: e.target.value }))}
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                    <option value="">Selecione o domínio...</option>
                    {domains.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">Product</label>
                  <input
                    list="product-options"
                    value={form.product_key}
                    onChange={(e) => setForm(f => ({ ...f, product_key: e.target.value }))}
                    placeholder="Digite ou selecione..."
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60"
                  />
                  <datalist id="product-options">
                    {(form.domain
                      ? products.filter((p: any) => p.domain === form.domain)
                      : products
                    ).map((p: any) => (
                      <option key={p.product_key} value={p.product_key}>{p.name}</option>
                    ))}
                  </datalist>
                </div>
              </div>
              <div>
                <label className="text-xs text-muted uppercase tracking-wide">LLM Resource</label>
                <select value={form.llm_resource_key} onChange={(e) => setForm(f => ({ ...f, llm_resource_key: e.target.value }))}
                  className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                  <option value="">Selecione o LLM...</option>
                  {llmResources.map((r: any) => (
                    <option key={r.resourceKey || r.resource_key} value={r.resourceKey || r.resource_key}>{r.name || r.display_name || r.resourceKey || r.resource_key}</option>
                  ))}
                </select>
              </div>

              {/* V1: System Prompt */}
              {form.app_version === 'v1' && (
                <div>
                  <label className="text-xs text-muted uppercase tracking-wide">System Prompt</label>
                  <textarea value={form.system_prompt} onChange={(e) => setForm(f => ({ ...f, system_prompt: e.target.value }))} rows={3}
                    placeholder="Customize intent classification instructions..."
                    className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-accent/60" />
                </div>
              )}

              {/* V2: Intent Prompt + Settings */}
              {form.app_version === 'v2' && (
                <>
                  <div>
                    <label className="text-xs text-muted uppercase tracking-wide">Intent Prompt Template</label>
                    <textarea value={form.intent_prompt_template} onChange={(e) => setForm(f => ({ ...f, intent_prompt_template: e.target.value }))} rows={4}
                      placeholder="Você é um classificador de intenções. Responda em formato json..."
                      className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-accent/60" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted uppercase tracking-wide">Confidence Threshold</label>
                      <input type="number" step="0.05" min="0" max="1" value={form.intent_confidence_threshold}
                        onChange={(e) => setForm(f => ({ ...f, intent_confidence_threshold: parseFloat(e.target.value) || 0.4 }))}
                        className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                    </div>
                    <div>
                      <label className="text-xs text-muted uppercase tracking-wide">Fallback Journey</label>
                      <input value={form.fallback_journey_code} onChange={(e) => setForm(f => ({ ...f, fallback_journey_code: e.target.value }))}
                        placeholder="generic_support"
                        className="w-full mt-1 rounded-md px-3 py-2 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-md bg-surface-hover text-muted text-sm hover:text-slate-100 transition-colors">
                Cancelar
              </button>
              <button onClick={handleCreate} disabled={creating || !form.name || !form.domain || !form.product_key || !form.llm_resource_key}
                className="px-4 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {creating ? 'Criando...' : 'Criar App'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
