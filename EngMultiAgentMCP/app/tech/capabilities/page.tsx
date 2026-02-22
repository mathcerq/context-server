'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilities } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const PROXY = '/api/proxy';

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

export default function CapabilitiesCatalogPage() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['capabilitiesList'], queryFn: fetchCapabilities });
  const [busy, setBusy] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalAction | null>(null);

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
      <PageHeader title="Capabilities Catalog" description="Catalogo com status, owner e versoes" />

      <div className="card p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Capability</th>
              <th className="pb-2">Name</th>
              <th className="pb-2">Owner</th>
              <th className="pb-2">Status</th>
              <th className="pb-2 text-right">Acoes</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((cap: any) => {
              const isBusy = busy === cap.capability_key;
              const status = cap.status as string;
              return (
                <tr key={cap.capability_key} className="border-t border-border">
                  <td className="py-3 font-medium">
                    <Link href={`/tech/capabilities/${cap.capability_key}`} className="text-accent-light">{cap.capability_key}</Link>
                  </td>
                  <td className="py-3">{cap.display_name}</td>
                  <td className="py-3">{cap.owner_team}</td>
                  <td className="py-3"><StatusBadge value={status} /></td>
                  <td className="py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {/* Editar — navega para detalhe */}
                      <button
                        onClick={() => router.push(`/tech/capabilities/${cap.capability_key}`)}
                        disabled={isBusy}
                        className="px-2.5 py-1 rounded-md bg-slate-600/30 text-slate-300 text-xs font-semibold hover:bg-slate-600/50 disabled:opacity-40 transition-colors"
                      >
                        Editar
                      </button>

                      {/* Ativar — para DRAFT */}
                      {status === 'DRAFT' && (
                        <button
                          onClick={() => setModal({ type: 'activate', capabilityKey: cap.capability_key })}
                          disabled={isBusy}
                          className="px-2.5 py-1 rounded-md bg-emerald-600/20 text-emerald-300 text-xs font-semibold hover:bg-emerald-600/40 disabled:opacity-40 transition-colors"
                        >
                          Ativar
                        </button>
                      )}

                      {/* Desativar — para ACTIVE */}
                      {status === 'ACTIVE' && (
                        <button
                          onClick={() => setModal({ type: 'deprecate', capabilityKey: cap.capability_key })}
                          disabled={isBusy}
                          className="px-2.5 py-1 rounded-md bg-amber-600/20 text-amber-300 text-xs font-semibold hover:bg-amber-600/40 disabled:opacity-40 transition-colors"
                        >
                          Desativar
                        </button>
                      )}

                      {/* Voltar p/ Draft — para DEPRECATED */}
                      {status === 'DEPRECATED' && (
                        <button
                          onClick={() => setModal({ type: 'draft', capabilityKey: cap.capability_key })}
                          disabled={isBusy}
                          className="px-2.5 py-1 rounded-md bg-slate-600/20 text-slate-300 text-xs font-semibold hover:bg-slate-600/40 disabled:opacity-40 transition-colors"
                        >
                          Reativar
                        </button>
                      )}

                      {/* Excluir — DRAFT ou DEPRECATED */}
                      {(status === 'DRAFT' || status === 'DEPRECATED') && (
                        <button
                          onClick={() => setModal({ type: 'delete', capabilityKey: cap.capability_key })}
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
    </section>
  );
}
