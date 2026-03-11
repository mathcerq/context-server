'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilities } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { HowItWorksCapabilities } from '@/components/how-it-works-content';
import { StatusBadge } from '@/components/status-badge';
import { CapabilityWizard } from './CapabilityWizard';

const PROXY = '/api/proxy';

/* ─── Types ─────────────────────────────────────────────────────────────────── */

type ModalAction = {
  type: 'delete' | 'deprecate' | 'activate' | 'draft';
  capabilityKey: string;
};

const ACTION_CONFIG = {
  delete: {
    title: 'Excluir Capability',
    description: 'Esta acao nao pode ser desfeita.',
    confirmLabel: 'Excluir',
    icon: '!',
    iconBg: 'bg-rose-500/15 text-rose-400',
    confirmBg: 'bg-rose-600 hover:bg-rose-500',
    message: (key: string) => <>Deseja excluir <span className="font-mono text-rose-300 font-semibold">{key}</span>?</>,
  },
  deprecate: {
    title: 'Desativar Capability',
    description: 'A capability ficara indisponivel para novas execucoes.',
    confirmLabel: 'Desativar',
    icon: '!',
    iconBg: 'bg-amber-500/15 text-amber-400',
    confirmBg: 'bg-amber-600 hover:bg-amber-500',
    message: (key: string) => <>Deseja desativar <span className="font-mono text-amber-300 font-semibold">{key}</span>?</>,
  },
  activate: {
    title: 'Ativar Capability',
    description: 'A capability ficara disponivel para execucoes.',
    confirmLabel: 'Ativar',
    icon: '\u2713',
    iconBg: 'bg-emerald-500/15 text-emerald-400',
    confirmBg: 'bg-emerald-600 hover:bg-emerald-500',
    message: (key: string) => <>Deseja ativar <span className="font-mono text-emerald-300 font-semibold">{key}</span>?</>,
  },
  draft: {
    title: 'Voltar para Draft',
    description: 'A capability voltara ao estado de rascunho.',
    confirmLabel: 'Voltar p/ Draft',
    icon: '\u270E',
    iconBg: 'bg-slate-500/15 text-slate-400',
    confirmBg: 'bg-slate-600 hover:bg-slate-500',
    message: (key: string) => <>Deseja mover <span className="font-mono text-slate-300 font-semibold">{key}</span> para Draft?</>,
  },
};

const STATUS_OPTIONS = ['ALL', 'DRAFT', 'ACTIVE', 'DEPRECATED'] as const;

/* ─── Main Page ─────────────────────────────────────────────────────────────── */

export default function CapabilitiesCatalogPage() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['capabilitiesList'], queryFn: fetchCapabilities });
  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalAction | null>(null);
  const [versionMap, setVersionMap] = useState<Record<string, { version: string; status: string } | null>>({});

  // Search & filter state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [domainFilter, setDomainFilter] = useState('');
  const [domains, setDomains] = useState<any[]>([]);

  // Generate AI wizard
  const [showGenerate, setShowGenerate] = useState(false);

  // Fetch domains
  useEffect(() => {
    fetch('/api/domains?active=true')
      .then(r => r.json())
      .then(d => setDomains(d.items || []))
      .catch(() => {});
  }, []);

  // Filtered capabilities
  const items = query.data?.items || [];
  const filtered = useMemo(() => {
    return items.filter((cap: any) => {
      const matchesSearch = !search ||
        cap.capability_key?.toLowerCase().includes(search.toLowerCase()) ||
        cap.display_name?.toLowerCase().includes(search.toLowerCase()) ||
        cap.owner_team?.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === 'ALL' || cap.status === statusFilter;
      const matchesDomain = !domainFilter || cap.domain === domainFilter;
      return matchesSearch && matchesStatus && matchesDomain;
    });
  }, [items, search, statusFilter, domainFilter]);

  // Load latest version status for each capability
  useEffect(() => {
    if (items.length === 0) return;
    items.forEach((cap: any) => {
      if (versionMap[cap.capability_key] !== undefined) return;
      fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(cap.capability_key)}/versions`)
        .then(r => r.json())
        .then(data => {
          const versions = data.items || [];
          const active = versions.find((v: any) => v.status === 'ACTIVE');
          const latest = active || versions[0];
          setVersionMap(prev => ({ ...prev, [cap.capability_key]: latest ? { version: latest.version, status: latest.status } : null }));
        })
        .catch(() => {
          setVersionMap(prev => ({ ...prev, [cap.capability_key]: null }));
        });
    });
  }, [items]);

  const executeAction = async (action: ModalAction) => {
    setModal(null);
    setBusy(action.capabilityKey);
    try {
      if (action.type === 'delete') {
        const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(action.capabilityKey)}`, {
          method: 'DELETE',
          headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          alert(err.message || 'Erro ao excluir');
          return;
        }
      } else {
        const statusMap = { deprecate: 'DEPRECATED', activate: 'ACTIVE', draft: 'DRAFT' };
        const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(action.capabilityKey)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
          body: JSON.stringify({ status: statusMap[action.type] }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          alert(err.message || 'Erro ao atualizar status');
          return;
        }
      }
      query.refetch();
    } finally {
      setBusy(null);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capabilities...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capabilities.</div>;

  const config = modal ? ACTION_CONFIG[modal.type] : null;

  return (
    <section className="space-y-5">
      <PageHeader
        title="Capabilities Catalog"
        description="Catalogo com status, owner e versoes"
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowGenerate(true)}
              className="px-3 py-1.5 rounded-lg bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-600/30 transition-colors"
            >
              Gerar por IA
            </button>
            <HowItWorksCapabilities />
          </div>
        }
      />

      {/* Search & Filter Bar */}
      <div className="flex items-center gap-3">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Buscar por key, nome ou owner..."
          className="flex-1 rounded-lg px-3 py-2 bg-surface-raised border border-border text-sm text-slate-200 placeholder-muted focus:outline-none focus:ring-1 focus:ring-accent/60"
        />
        <select
          value={domainFilter}
          onChange={e => setDomainFilter(e.target.value)}
          className="rounded-lg px-3 py-2 bg-surface-raised border border-border text-sm text-slate-200 focus:outline-none focus:ring-1 focus:ring-accent/60"
        >
          <option value="">Todos domínios</option>
          {domains.map((d: any) => (
            <option key={d.id} value={d.name}>{d.label}</option>
          ))}
        </select>
        <div className="flex gap-1">
          {STATUS_OPTIONS.map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === s
                  ? 'bg-accent/20 text-accent-light border border-accent/40'
                  : 'bg-surface-raised text-muted border border-border hover:text-slate-300'
              }`}
            >
              {s === 'ALL' ? 'Todos' : s}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted whitespace-nowrap">
          {filtered.length} de {items.length}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-12 text-center text-muted text-sm">
          {search || statusFilter !== 'ALL' ? 'Nenhuma capability encontrada com esses filtros.' : 'Nenhuma capability cadastrada.'}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((cap: any) => {
            const isBusy = busy === cap.capability_key;
            const status = cap.status as string;
            const ver = versionMap[cap.capability_key];
            return (
              <Link
                key={cap.capability_key}
                href={`/tech/capabilities/${cap.capability_key}`}
                className="group card p-4 hover:border-accent/40 transition-all cursor-pointer flex flex-col"
              >
                {/* Header: Icon + Key + Status */}
                <div className="flex items-start gap-3 mb-2">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-600/20 to-indigo-500/20 border border-cyan-500/20 flex items-center justify-center shrink-0 group-hover:border-cyan-500/40 transition-colors">
                    <span className="text-cyan-400 text-sm font-bold">C</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-slate-100 group-hover:text-accent-light transition-colors truncate">
                      {cap.display_name}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] font-mono text-cyan-300/70 truncate">{cap.capability_key}</span>
                    </div>
                  </div>
                  <StatusBadge value={status} />
                </div>

                {/* Info Grid */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] mb-3">
                  <div>
                    <span className="text-slate-500">Domínio</span>
                    <p className="text-slate-300">{cap.domain || '-'}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Owner</span>
                    <p className="text-slate-300">{cap.owner_team}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Versão</span>
                    {ver === undefined ? (
                      <p className="text-muted animate-pulse">...</p>
                    ) : ver === null ? (
                      <p className="text-slate-500">—</p>
                    ) : (
                      <div className="flex items-center gap-1">
                        <p className="text-slate-300 font-mono">v{ver.version}</p>
                        <StatusBadge value={ver.status} />
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer: Actions */}
                <div className="mt-auto pt-3 border-t border-border flex items-center justify-end gap-1" onClick={(e) => e.preventDefault()}>
                  <button
                    onClick={(e) => { e.preventDefault(); router.push(`/tech/capabilities/${cap.capability_key}`); }}
                    disabled={isBusy}
                    className="px-2.5 py-1 rounded-md text-[11px] text-slate-400 hover:text-accent hover:bg-accent/10 border border-transparent hover:border-accent/30 transition-colors disabled:opacity-40"
                  >
                    Editar
                  </button>

                  {status === 'DRAFT' && (
                    <button
                      onClick={(e) => { e.preventDefault(); setModal({ type: 'activate', capabilityKey: cap.capability_key }); }}
                      disabled={isBusy}
                      className="px-2.5 py-1 rounded-md text-[11px] text-emerald-400 hover:bg-emerald-500/10 border border-transparent hover:border-emerald-500/30 transition-colors disabled:opacity-40"
                    >
                      Ativar
                    </button>
                  )}

                  {status === 'ACTIVE' && (
                    <button
                      onClick={(e) => { e.preventDefault(); setModal({ type: 'deprecate', capabilityKey: cap.capability_key }); }}
                      disabled={isBusy}
                      className="px-2.5 py-1 rounded-md text-[11px] text-amber-400 hover:bg-amber-500/10 border border-transparent hover:border-amber-500/30 transition-colors disabled:opacity-40"
                    >
                      Desativar
                    </button>
                  )}

                  {status === 'DEPRECATED' && (
                    <button
                      onClick={(e) => { e.preventDefault(); setModal({ type: 'draft', capabilityKey: cap.capability_key }); }}
                      disabled={isBusy}
                      className="px-2.5 py-1 rounded-md text-[11px] text-slate-400 hover:bg-slate-500/10 border border-transparent hover:border-slate-500/30 transition-colors disabled:opacity-40"
                    >
                      Reativar
                    </button>
                  )}

                  {(status === 'DRAFT' || status === 'DEPRECATED') && (
                    <button
                      onClick={(e) => { e.preventDefault(); setModal({ type: 'delete', capabilityKey: cap.capability_key }); }}
                      disabled={isBusy}
                      className="px-2.5 py-1 rounded-md text-[11px] text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-colors disabled:opacity-40"
                    >
                      Excluir
                    </button>
                  )}

                  {isBusy && <span className="text-muted text-[10px] animate-pulse">...</span>}
                </div>
              </Link>
            );
          })}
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
              {config.message(modal.capabilityKey)}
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

      {/* Generate by AI Wizard */}
      <CapabilityWizard open={showGenerate} onClose={() => setShowGenerate(false)} onDone={() => query.refetch()} />
    </section>
  );
}
