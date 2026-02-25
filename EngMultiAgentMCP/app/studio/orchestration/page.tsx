'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';

interface Plan {
  plan_id: string;
  intent: string;
  status: string;
  requested_by?: string;
  role?: string;
  created_at?: string;
}

function StatusBadge({ status }: { status: string }) {
  const classes: Record<string, string> = {
    completed: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
    running: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30',
    pending: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    failed: 'bg-rose-500/20 text-rose-300 border border-rose-500/30',
    error: 'bg-rose-500/20 text-rose-300 border border-rose-500/30',
  };
  const cls = classes[status?.toLowerCase()] ?? 'bg-slate-500/20 text-slate-300 border border-slate-500/30';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${cls}`}>
      {status}
    </span>
  );
}

function formatDate(iso?: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function OrchestrationPlansPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPlans = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/proxy/orchestrator/plans');
      if (!res.ok) throw new Error(`Failed to fetch plans: ${res.status}`);
      const data = await res.json();
      setPlans(Array.isArray(data) ? data : data.plans ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orchestration Plans"
        description="View and manage all orchestration plans executed by the Orchestrator service."
      />

      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {!loading && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent/20 text-accent-light border border-accent/30">
              {plans.length} plan{plans.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadPlans}
            disabled={loading}
            className="px-3 py-1.5 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <Link
            href="/studio/orchestration/run"
            className="px-4 py-1.5 rounded-md bg-accent text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            + Run New
          </Link>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="card p-4 border border-rose-500/30 bg-rose-500/10">
          <p className="text-rose-300 text-sm">{error}</p>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm animate-pulse">Loading plans…</p>
        </div>
      ) : plans.length === 0 && !error ? (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm">No orchestration plans found.</p>
          <Link href="/studio/orchestration/run" className="mt-3 inline-block text-accent-light text-sm hover:underline">
            Run your first plan
          </Link>
        </div>
      ) : (
        <div className="card overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-raised">
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Intent</th>
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Status</th>
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Requested By</th>
                  <th className="text-left px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Created</th>
                  <th className="text-right px-4 py-3 text-muted font-medium uppercase text-xs tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {plans.map((plan) => (
                  <tr key={plan.plan_id} className="hover:bg-surface-raised/50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="text-slate-200 font-medium truncate max-w-xs" title={plan.intent}>
                        {plan.intent}
                      </p>
                      <p className="text-muted text-xs font-mono mt-0.5">{plan.plan_id}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={plan.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {plan.requested_by ?? '—'}
                      {plan.role && (
                        <span className="ml-1.5 text-muted text-xs">({plan.role})</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300 text-xs font-mono whitespace-nowrap">
                      {formatDate(plan.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/studio/orchestration/${plan.plan_id}`}
                        className="inline-flex items-center px-3 py-1 rounded bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
