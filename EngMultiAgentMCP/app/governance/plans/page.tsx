'use client';

import Link from 'next/link';
import { useQuery } from '@/hooks/use-query';
import { fetchPlans } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { HowItWorksPlans } from '@/components/how-it-works-content';
import { StatusBadge } from '@/components/status-badge';

export default function ExecutionPlansPage() {
  const query = useQuery({ queryKey: ['plansList'], queryFn: fetchPlans });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading plans...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">Failed to load plans.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="Execution Plans" description="Lista de planos com drill-down de steps e eventos" actions={<HowItWorksPlans />} />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Plan ID</th>
              <th className="pb-2">Intent</th>
              <th className="pb-2">Status</th>
              <th className="pb-2">Created</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((plan: any) => (
              <tr key={plan.plan_id} className="border-t border-border">
                <td className="py-3 font-medium"><Link className="text-accent-light" href={`/execution/plans/${plan.plan_id}`}>{plan.plan_id.slice(0, 12)}...</Link></td>
                <td className="py-3">{plan.intent}</td>
                <td className="py-3"><StatusBadge value={plan.status} /></td>
                <td className="py-3">{plan.created_at || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
