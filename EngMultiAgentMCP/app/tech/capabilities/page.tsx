'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilities } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

const PROXY = '/api/proxy';

export default function CapabilitiesCatalogPage() {
  const query = useQuery({ queryKey: ['capabilitiesList'], queryFn: fetchCapabilities });
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);

  const executeDelete = async (capabilityKey: string) => {
    setConfirmTarget(null);
    setDeleting(capabilityKey);
    try {
      const res = await fetch(`${PROXY}/registry/capabilities/${encodeURIComponent(capabilityKey)}`, {
        method: 'DELETE',
        headers: { 'x-role': 'admin', 'x-actor-id': 'eng-portal' },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.message || 'Erro ao excluir');
        return;
      }
      query.refetch();
    } finally {
      setDeleting(null);
    }
  };

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capabilities...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capabilities.</div>;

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
              <th className="pb-2"></th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((cap: any) => (
              <tr key={cap.capability_key} className="border-t border-border">
                <td className="py-3 font-medium"><Link href={`/tech/capabilities/${cap.capability_key}`} className="text-accent-light">{cap.capability_key}</Link></td>
                <td className="py-3">{cap.display_name}</td>
                <td className="py-3">{cap.owner_team}</td>
                <td className="py-3"><StatusBadge value={cap.status} /></td>
                <td className="py-3 text-right">
                  {cap.status === 'DRAFT' && (
                    <button
                      onClick={() => setConfirmTarget(cap.capability_key)}
                      disabled={deleting === cap.capability_key}
                      className="px-2.5 py-1 rounded-md bg-rose-600/20 text-rose-300 text-xs font-semibold hover:bg-rose-600/40 disabled:opacity-40 transition-colors"
                    >
                      {deleting === cap.capability_key ? 'Excluindo...' : 'Excluir'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Confirmation Modal */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setConfirmTarget(null)} />
          <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-10 h-10 rounded-full bg-rose-500/15 text-rose-400 text-lg">!</span>
              <div>
                <h3 className="text-slate-100 text-sm font-semibold">Excluir Capability</h3>
                <p className="text-muted text-xs mt-0.5">Esta acao nao pode ser desfeita.</p>
              </div>
            </div>

            <p className="text-slate-300 text-sm">
              Deseja excluir <span className="font-mono text-rose-300 font-semibold">{confirmTarget}</span>?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 rounded-lg bg-surface-hover text-slate-300 text-xs font-semibold hover:bg-surface-raised/80 border border-border transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => executeDelete(confirmTarget)}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 transition-colors"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
