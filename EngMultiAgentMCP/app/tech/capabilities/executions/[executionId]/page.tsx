'use client';

import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilityExecution } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

export default function CapabilityExecutionDetailPage({ params }: { params: { executionId: string } }) {
  const query = useQuery({ queryKey: ['capabilityExecutionDetail', params.executionId], queryFn: () => fetchCapabilityExecution(params.executionId) });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading execution...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load execution detail.</div>;

  const execution = query.data;

  return (
    <section className="space-y-5">
      <Link href="/tech/capabilities/executions" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Executions</Link>
      <PageHeader title="Execution Detail" description={execution.execution_id} />
      <div className="card p-4">
        <p><strong>Capability:</strong> {execution.capability_key}</p>
        <p><strong>Version:</strong> {execution.version}</p>
        <p className="mt-2"><StatusBadge value={execution.status} /></p>
      </div>
      <div className="card p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-muted">Input JSON</p>
        <pre className="mt-2 overflow-x-auto text-xs">{JSON.stringify(execution.input_json || {}, null, 2)}</pre>
      </div>
      <div className="card p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-muted">Output JSON</p>
        <pre className="mt-2 overflow-x-auto text-xs">{JSON.stringify(execution.output_json || {}, null, 2)}</pre>
      </div>
    </section>
  );
}
