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

  const handleDelete = async (capabilityKey: string) => {
    if (!confirm(`Excluir capability "${capabilityKey}"?`)) return;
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
                      onClick={() => handleDelete(cap.capability_key)}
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
    </section>
  );
}
