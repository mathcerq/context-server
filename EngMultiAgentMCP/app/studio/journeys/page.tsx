'use client';

import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchJourneys } from '@/lib/api';
import { PageHeader } from '@/components/page-header';

export default function JourneysListPage() {
  const query = useQuery({ queryKey: ['journeysList'], queryFn: fetchJourneys });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading journeys...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load journeys.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="Journeys" description="Catalogo de jornadas por dominio/produto" />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Journey</th>
              <th className="pb-2">Domain</th>
              <th className="pb-2">Product</th>
              <th className="pb-2">Owner</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((journey: any) => (
              <tr key={journey.id} className="border-t border-border">
                <td className="py-3 font-medium"><Link href={`/journeys/${journey.id}`} className="text-accent-light">{journey.name}</Link></td>
                <td className="py-3">{journey.domain}</td>
                <td className="py-3">{journey.product_key}</td>
                <td className="py-3">{journey.owner_team}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
