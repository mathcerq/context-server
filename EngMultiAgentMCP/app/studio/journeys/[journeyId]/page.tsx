'use client';

import { useQuery } from '@/hooks/use-query';
import { fetchJourney } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

export default function JourneyDetailPage({ params }: { params: { journeyId: string } }) {
  const query = useQuery({ queryKey: ['journeyDetail', params.journeyId], queryFn: () => fetchJourney(params.journeyId) });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading journey...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load journey.</div>;

  const { journey, versions } = query.data!;

  return (
    <section className="space-y-5">
      <PageHeader title="Journey Detail" description={journey.name} />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p><strong>Domain:</strong> {journey.domain}</p>
        <p><strong>Product:</strong> {journey.product_key}</p>
        <p><strong>Owner:</strong> {journey.owner_team}</p>
      </div>
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <h3 className="mb-3 text-lg font-semibold">Versions</h3>
        <div className="space-y-2">
          {versions.map((v: any) => (
            <div key={v.id} className="flex items-center justify-between rounded-xl border border-border px-3 py-2">
              <p>v{v.version}</p>
              <StatusBadge value={v.status} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
