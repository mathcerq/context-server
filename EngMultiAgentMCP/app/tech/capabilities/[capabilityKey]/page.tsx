'use client';

import { useQuery } from '@/hooks/use-query';
import { fetchCapability } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

export default function CapabilityDetailPage({ params }: { params: { capabilityKey: string } }) {
  const query = useQuery({ queryKey: ['capabilityDetail', params.capabilityKey], queryFn: () => fetchCapability(params.capabilityKey) });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading capability...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load capability detail.</div>;

  const capability = query.data?.capability;
  const versions = query.data?.versions || [];

  return (
    <section className="space-y-5">
      <PageHeader title="Capability Detail" description={capability?.capability_key} />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <p><strong>Name:</strong> {capability?.display_name}</p>
        <p><strong>Owner:</strong> {capability?.owner_team}</p>
        <p className="mt-2"><StatusBadge value={capability?.status || '-'} /></p>
      </div>
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <h3 className="mb-3 text-lg font-semibold">Versions</h3>
        <div className="space-y-2">
          {versions.map((v: any) => (
            <div key={v.capability_version_id} className="flex items-center justify-between rounded-xl border border-border px-3 py-2">
              <p>v{v.version}</p>
              <StatusBadge value={v.status} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
