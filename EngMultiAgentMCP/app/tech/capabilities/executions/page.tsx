'use client';

import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilityExecutions } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

export default function CapabilityExecutionsPage() {
  const query = useQuery({ queryKey: ['capabilityExecutions'], queryFn: fetchCapabilityExecutions });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading executions...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load executions.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="Capability Executions" description="Historico operacional das execucoes de capability" />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Execution</th>
              <th className="pb-2">Capability</th>
              <th className="pb-2">Status</th>
              <th className="pb-2">Duration</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((row: any) => (
              <tr key={row.execution_id} className="border-t border-border">
                <td className="py-3"><Link href={`/tech/capabilities/executions/${row.execution_id}`} className="text-accent-light">{row.execution_id.slice(0, 12)}...</Link></td>
                <td className="py-3">{row.capability_key}</td>
                <td className="py-3"><StatusBadge value={row.status} /></td>
                <td className="py-3">{row.duration_ms || 0} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
