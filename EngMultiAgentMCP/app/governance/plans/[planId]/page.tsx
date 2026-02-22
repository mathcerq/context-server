'use client';

import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchPlan } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';

export default function PlanDetailPage({ params }: { params: { planId: string } }) {
  const query = useQuery({ queryKey: ['planDetail', params.planId], queryFn: () => fetchPlan(params.planId) });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading plan...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">Failed to load plan detail.</div>;

  const plan = query.data?.plan;
  const steps = query.data?.steps || [];

  return (
    <section className="space-y-5">
      <Link href="/governance/plans" className="text-muted hover:text-slate-200 text-sm transition-colors">&larr; Plans</Link>
      <PageHeader title="Plan Detail" description={plan?.intent || ''} />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <div className="grid gap-2 text-sm md:grid-cols-2">
          <p><strong>Plan:</strong> {plan?.plan_id}</p>
          <p><strong>Status:</strong> <StatusBadge value={plan?.status || 'UNKNOWN'} /></p>
          <p><strong>Role:</strong> {plan?.requested_role || '-'}</p>
          <p><strong>Correlation:</strong> {plan?.correlation_id || '-'}</p>
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <h3 className="mb-3 text-lg font-semibold">Steps Timeline</h3>
        <div className="space-y-2">
          {steps.map((step: any) => (
            <div key={step.step_id} className="rounded-xl border border-border px-3 py-2">
              <div className="flex items-center justify-between">
                <p className="font-medium">{step.capability_key}</p>
                <StatusBadge value={step.status} />
              </div>
              <p className="text-xs text-muted">order {step.step_order} · {step.duration_ms || 0} ms</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
