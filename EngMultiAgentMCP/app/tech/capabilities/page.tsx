'use client';

import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilities } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

export default function CapabilitiesCatalogPage() {
  const query = useQuery({ queryKey: ['capabilitiesList'], queryFn: fetchCapabilities });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capabilities...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capabilities.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="Capabilities Catalog" description="Catalogo com status, owner e versoes" />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Capability</th>
              <th className="pb-2">Name</th>
              <th className="pb-2">Owner</th>
              <th className="pb-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((cap: any) => (
              <tr key={cap.capability_key} className="border-t border-border">
                <td className="py-3 font-medium"><Link href={`/tech/capabilities/${cap.capability_key}`} className="text-accent-light">{cap.capability_key}</Link></td>
                <td className="py-3">{cap.display_name}</td>
                <td className="py-3">{cap.owner_team}</td>
                <td className="py-3"><StatusBadge value={cap.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
