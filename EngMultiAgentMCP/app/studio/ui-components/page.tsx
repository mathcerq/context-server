'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchUIComponents, createUIComponent, deleteUIComponent, fetchCapabilityCatalog } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { HowItWorksUIComponents } from '@/components/how-it-works-content';

const PROXY = '/api/proxy';
const CATEGORIES = ['FORM', 'TABLE', 'KPI_DASHBOARD', 'DETAIL_VIEW', 'WIZARD', 'CONFIRMATION', 'SUMMARY', 'CHAT_CARD', 'CUSTOM'];

const CATEGORY_META: Record<string, { icon: string; label: string; desc: string }> = {
  FORM: { icon: '📝', label: 'Form', desc: 'Formulario de entrada de dados' },
  TABLE: { icon: '📊', label: 'Table', desc: 'Tabela de dados com colunas e linhas' },
  KPI_DASHBOARD: { icon: '📈', label: 'KPI Dashboard', desc: 'Painel de indicadores e metricas' },
  DETAIL_VIEW: { icon: '🔍', label: 'Detail View', desc: 'Visualizacao detalhada de um registro' },
  WIZARD: { icon: '🧙', label: 'Wizard', desc: 'Fluxo passo-a-passo guiado' },
  CONFIRMATION: { icon: '✅', label: 'Confirmation', desc: 'Tela de confirmacao de acao' },
  SUMMARY: { icon: '📋', label: 'Summary', desc: 'Resumo consolidado de informacoes' },
  CHAT_CARD: { icon: '💬', label: 'Chat Card', desc: 'Card inline no chat do agente' },
  CUSTOM: { icon: '⚙️', label: 'Custom', desc: 'Componente personalizado' },
};

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

type ModalAction = {
  type: 'delete' | 'deprecate';
  componentId: string;
  componentCode: string;
};

const ACTION_CONFIG = {
  delete: {
    title: 'Excluir Componente',
    description: 'O componente sera removido permanentemente.',
    confirmLabel: 'Excluir',
    icon: '!',
    iconBg: 'bg-rose-500/15 text-rose-400',
    confirmBg: 'bg-rose-600 hover:bg-rose-500',
    message: (code: string) => <>Deseja excluir <span className="font-mono text-rose-300 font-semibold">{code}</span>?</>,
  },
  deprecate: {
    title: 'Desativar Componente',
    description: 'Todas as versoes ativas serao desativadas.',
    confirmLabel: 'Desativar',
    icon: '!',
    iconBg: 'bg-amber-500/15 text-amber-400',
    confirmBg: 'bg-amber-600 hover:bg-amber-500',
    message: (code: string) => <>Deseja desativar todas as versoes ativas de <span className="font-mono text-amber-300 font-semibold">{code}</span>?</>,
  },
};

export default function UIComponentsPage() {
  const router = useRouter();
  const [filterDomain, setFilterDomain] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['uiComponentsList', filterDomain, filterCategory, search],
    queryFn: () => fetchUIComponents({ domain: filterDomain || undefined, category: filterCategory || undefined, q: search || undefined }),
  });

  const [domains, setDomains] = useState<any[]>([]);
  const [capabilities, setCapabilities] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ componentCode: '', name: '', category: 'CUSTOM', domain: '', ownerTeam: '', description: '', capabilityKey: '' });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalAction | null>(null);

  useEffect(() => {
    fetch('/api/domains').then(r => r.json()).then(d => setDomains(Array.isArray(d) ? d : (d.items || []))).catch(() => {});
    fetchCapabilityCatalog().then(d => setCapabilities(d.items || [])).catch(() => {});
  }, []);

  const handleCreate = async () => {
    if (!createForm.componentCode || !createForm.name || !createForm.domain || !createForm.ownerTeam) return;
    setCreating(true);
    setCreateError(null);
    try {
      await createUIComponent(createForm);
      query.refetch();
      setShowCreate(false);
      setCreateForm({ componentCode: '', name: '', category: 'CUSTOM', domain: '', ownerTeam: '', description: '', capabilityKey: '' });
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const executeAction = async (action: ModalAction) => {
    setModal(null);
    setBusy(action.componentId);
    try {
      if (action.type === 'delete') {
        await deleteUIComponent(action.componentId);
      } else if (action.type === 'deprecate') {
        // Fetch versions, deprecate all ACTIVE ones
        const versRes = await fetch(`${PROXY}/uicomponents/api/components/${action.componentId}/versions`, {
          headers: { 'x-role': 'admin' },
        });
        if (versRes.ok) {
          const versData = await versRes.json();
          const versions = versData.items || versData || [];
          const activeVersions = versions.filter((v: any) => v.status === 'ACTIVE');
          for (const v of activeVersions) {
            await fetch(`${PROXY}/uicomponents/api/components/${action.componentId}/versions/${v.id}/deprecate`, {
              method: 'POST',
              headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
            });
          }
        }
      }
      query.refetch();
    } catch (err) {
      alert((err as Error).message || 'Erro na operacao');
    } finally {
      setBusy(null);
    }
  };

  const items = query.data?.items || [];
  const config = modal ? ACTION_CONFIG[modal.type] : null;

  return (
    <section className="space-y-5">
      <PageHeader title="UI Components" description="Registry of dynamic UI components for MCP Apps" actions={<HowItWorksUIComponents />} />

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
                <th className="px-4 py-3">Capability</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Versions</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Acoes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((c: any) => {
                const isBusy = busy === c.id;
                const hasActive = Number(c.has_active) > 0;
                return (
                  <tr key={c.id} className="hover:bg-surface-hover/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs">
                      <Link href={`/studio/ui-components/${c.id}`} className="text-accent-light hover:underline">{c.component_code}</Link>
                    </td>
                    <td className="px-4 py-3 font-medium">{c.name}</td>
                    <td className="px-4 py-3"><span className="text-xs px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-400">{c.category}</span></td>
                    <td className="px-4 py-3">{c.domain}</td>
                    <td className="px-4 py-3 font-mono text-xs text-cyan-400">{c.capability_key || <span className="text-muted italic">—</span>}</td>
                    <td className="px-4 py-3 text-muted">{c.owner_team}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="text-xs">{c.version_count || 0}</span>
                      {hasActive && <span className="ml-1 text-emerald-400 text-[10px]">ACTIVE</span>}
                    </td>
                    <td className="px-4 py-3 text-muted text-xs">{new Date(c.created_at).toLocaleDateString('pt-BR')}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Editar */}
                        <button
                          onClick={() => router.push(`/studio/ui-components/${c.id}`)}
                          disabled={isBusy}
                          className="px-2.5 py-1 rounded-md bg-slate-600/30 text-slate-300 text-xs font-semibold hover:bg-slate-600/50 disabled:opacity-40 transition-colors"
                        >
                          Editar
                        </button>

                        {/* Desativar — se tem versoes ativas */}
                        {hasActive && (
                          <button
                            onClick={() => setModal({ type: 'deprecate', componentId: c.id, componentCode: c.component_code })}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded-md bg-amber-600/20 text-amber-300 text-xs font-semibold hover:bg-amber-600/40 disabled:opacity-40 transition-colors"
                          >
                            Desativar
                          </button>
                        )}

                        {/* Excluir — apenas se NAO tem versoes ativas */}
                        {!hasActive && (
                          <button
                            onClick={() => setModal({ type: 'delete', componentId: c.id, componentCode: c.component_code })}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded-md bg-rose-600/20 text-rose-300 text-xs font-semibold hover:bg-rose-600/40 disabled:opacity-40 transition-colors"
                          >
                            Excluir
                          </button>
                        )}

                        {isBusy && <span className="text-muted text-[10px] animate-pulse">...</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 overflow-y-auto py-8" onClick={() => setShowCreate(false)}>
          <div className="bg-surface-raised border border-border rounded-2xl p-7 w-full max-w-2xl space-y-5" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-semibold text-slate-100">New UI Component</h2>

            {createError && <div className="rounded-lg px-3 py-2 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300">{createError}</div>}

            <div className="grid grid-cols-2 gap-4">
              {/* Name first — Component Code auto-generated */}
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Name *</label>
                <input value={createForm.name} onChange={e => {
                  const name = e.target.value;
                  setCreateForm(f => ({ ...f, name, componentCode: toSlug(name) }));
                }}
                  placeholder="Ex: Invoice Detail View"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Component Code * <span className="text-muted/60">(gerado automaticamente)</span></label>
                <input value={createForm.componentCode} onChange={e => setCreateForm(f => ({ ...f, componentCode: e.target.value }))}
                  placeholder="invoice-detail-view"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100/70 border border-slate-600/40 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>

              {/* Category with visual icons */}
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-2">Category</label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORIES.map(c => {
                    const meta = CATEGORY_META[c];
                    const selected = createForm.category === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCreateForm(f => ({ ...f, category: c }))}
                        className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-all ${
                          selected
                            ? 'border-accent bg-accent/10 ring-1 ring-accent/40'
                            : 'border-slate-600/30 bg-surface-hover/50 hover:border-slate-500/50'
                        }`}
                      >
                        <span className="text-xl shrink-0">{meta.icon}</span>
                        <div className="min-w-0">
                          <p className={`text-xs font-semibold ${selected ? 'text-accent-light' : 'text-slate-300'}`}>{meta.label}</p>
                          <p className="text-[10px] text-muted truncate">{meta.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs text-muted block mb-1">Domain *</label>
                <select value={createForm.domain} onChange={e => setCreateForm(f => ({ ...f, domain: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none">
                  <option value="">Selecionar...</option>
                  {domains.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted block mb-1">Owner Team *</label>
                <input value={createForm.ownerTeam} onChange={e => setCreateForm(f => ({ ...f, ownerTeam: e.target.value }))}
                  placeholder="e.g. platform-team"
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60" />
              </div>

              {/* Description — larger textarea with resize */}
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Description</label>
                <textarea value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))}
                  rows={3}
                  placeholder="Descreva o proposito do componente, quais dados renderiza e como e usado no atendimento..."
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60 resize-y min-h-[72px]" />
              </div>

              {/* Capability selector */}
              <div className="col-span-2">
                <label className="text-xs text-muted block mb-1">Capability (renderiza o resultado de)</label>
                <select value={createForm.capabilityKey} onChange={e => setCreateForm(f => ({ ...f, capabilityKey: e.target.value }))}
                  className="w-full rounded-md px-3 py-2.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-sm focus:outline-none focus:ring-2 focus:ring-accent/60">
                  <option value="">Nenhuma (associar depois)</option>
                  {capabilities.map((c: any) => (
                    <option key={c.capability_key} value={c.capability_key}>
                      {c.capability_key} — {c.display_name || c.description?.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold hover:bg-surface-raised/80 border border-border transition-colors">Cancelar</button>
              <button onClick={handleCreate} disabled={creating || !createForm.componentCode || !createForm.name || !createForm.domain || !createForm.ownerTeam}
                className="px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity">
                {creating ? 'Criando...' : 'Criar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {modal && config && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setModal(null)} />
          <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <span className={`flex items-center justify-center w-10 h-10 rounded-full text-lg ${config.iconBg}`}>
                {config.icon}
              </span>
              <div>
                <h3 className="text-slate-100 text-sm font-semibold">{config.title}</h3>
                <p className="text-muted text-xs mt-0.5">{config.description}</p>
              </div>
            </div>

            <p className="text-slate-300 text-sm">
              {config.message(modal.componentCode)}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setModal(null)}
                className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold hover:bg-surface-raised/80 border border-border transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => executeAction(modal)}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold transition-colors ${config.confirmBg}`}
              >
                {config.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
