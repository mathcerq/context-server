'use client';

import { useMemo } from 'react';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilityExecutions, fetchCapabilities, fetchJourneys, fetchPlans } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

function Kpi({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
      <p className="text-xs uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-100">{value}</p>
    </div>
  );
}

export default function DashboardPage() {
  const plansQ = useQuery({ queryKey: ['plansList'], queryFn: fetchPlans });
  const capsQ = useQuery({ queryKey: ['capabilitiesList'], queryFn: fetchCapabilities });
  const execQ = useQuery({ queryKey: ['capabilityExecutions'], queryFn: fetchCapabilityExecutions });
  const journeysQ = useQuery({ queryKey: ['journeysList'], queryFn: fetchJourneys });

  const metrics = useMemo(() => {
    const plans = plansQ.data?.items || [];
    const executions = execQ.data?.items || [];
    const totalPlans = plans.length;
    const completed = plans.filter((p: any) => p.status === 'completed').length;
    const successRate = totalPlans ? Math.round((completed / totalPlans) * 100) : 0;

    const durations = executions.map((e: any) => Number(e.duration_ms || 0)).filter((n: number) => n > 0);
    const avgDuration = durations.length ? Math.round(durations.reduce((a: number, b: number) => a + b, 0) / durations.length) : 0;

    const statusDist = [
      { name: 'completed', value: completed },
      { name: 'failed', value: plans.filter((p: any) => p.status === 'failed').length },
      { name: 'running', value: plans.filter((p: any) => p.status === 'running').length }
    ];

    const capabilityTop = (capsQ.data?.items || []).slice(0, 8).map((c: any) => ({ name: c.capability_key.slice(0, 12), status: c.status === 'ACTIVE' ? 10 : 4 }));

    return {
      totalPlans,
      successRate,
      avgDuration,
      totalCapabilities: (capsQ.data?.items || []).length,
      totalJourneys: (journeysQ.data?.items || []).length,
      statusDist,
      capabilityTop
    };
  }, [plansQ.data, execQ.data, capsQ.data, journeysQ.data]);

  if (plansQ.isLoading || capsQ.isLoading || execQ.isLoading || journeysQ.isLoading) {
    return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading dashboard...</div>;
  }

  if (plansQ.isError || capsQ.isError || execQ.isError || journeysQ.isError) {
    return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load dashboard data.</div>;
  }

  return (
    <section className="space-y-5">
      <PageHeader title="Dashboard" description="KPIs executivos e operacionais da plataforma" />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Total Plans" value={metrics.totalPlans} />
        <Kpi label="Success Rate" value={`${metrics.successRate}%`} />
        <Kpi label="Avg Duration" value={`${metrics.avgDuration} ms`} />
        <Kpi label="Capabilities" value={metrics.totalCapabilities} />
        <Kpi label="Journeys" value={metrics.totalJourneys} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-muted">Execution Trend</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metrics.statusDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} stroke="#1e293b" />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} stroke="#1e293b" />
                <Tooltip contentStyle={{ backgroundColor: '#141627', border: '1px solid #1e293b', borderRadius: 8, color: '#f1f5f9' }} />
                <Line type="monotone" dataKey="value" stroke="#818cf8" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-muted">Capability Usage (proxy)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.capabilityTop}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} stroke="#1e293b" />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} stroke="#1e293b" />
                <Tooltip contentStyle={{ backgroundColor: '#141627', border: '1px solid #1e293b', borderRadius: 8, color: '#f1f5f9' }} />
                <Bar dataKey="status" fill="#14b8a6" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-muted">Recent Plans</h3>
        <div className="space-y-2">
          {(plansQ.data?.items || []).slice(0, 8).map((plan: any) => (
            <div key={plan.plan_id} className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2">
              <div>
                <p className="font-medium text-slate-100">{plan.intent}</p>
                <p className="text-xs text-muted">{plan.plan_id}</p>
              </div>
              <StatusBadge value={plan.status} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
