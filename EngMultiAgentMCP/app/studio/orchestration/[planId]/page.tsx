'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PageHeader } from '@/components/page-header';

interface Plan {
  plan_id: string;
  intent: string;
  status: string;
  role?: string;
  requested_by?: string;
  created_at?: string;
  updated_at?: string;
}

interface Step {
  step_order: number;
  status: string;
  capability_key: string;
  version?: string;
  output?: unknown;
  error?: string;
  started_at?: string;
  finished_at?: string;
}

function StatusBadge({ status }: { status: string }) {
  const classes: Record<string, string> = {
    completed: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
    running: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30',
    pending: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    failed: 'bg-rose-500/20 text-rose-300 border border-rose-500/30',
    error: 'bg-rose-500/20 text-rose-300 border border-rose-500/30',
    skipped: 'bg-slate-500/20 text-slate-400 border border-slate-500/30',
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

export default function PlanDetailPage() {
  const params = useParams();
  const planId = params?.planId as string;

  const [plan, setPlan] = useState<Plan | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryMsg, setRetryMsg] = useState<string | null>(null);

  const loadData = async () => {
    if (!planId) return;
    setLoading(true);
    setError(null);

    try {
      const [planRes, stepsRes] = await Promise.allSettled([
        fetch(`/api/proxy/orchestrator/plans/${planId}`),
        fetch(`/api/proxy/orchestrator/plans/${planId}/steps`),
      ]);

      if (planRes.status === 'fulfilled' && planRes.value.ok) {
        const data = await planRes.value.json();
        setPlan(data.plan ?? data);
      } else {
        setError(`Failed to load plan: ${planRes.status === 'rejected' ? planRes.reason : 'HTTP error'}`);
      }

      if (stepsRes.status === 'fulfilled' && stepsRes.value.ok) {
        const data = await stepsRes.value.json();
        setSteps(Array.isArray(data) ? data : data.steps ?? []);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    setRetryMsg(null);
    try {
      const res = await fetch(`/api/proxy/orchestrator/plans/${planId}/retry`, { method: 'POST' });
      if (!res.ok) throw new Error(`Retry failed: ${res.status}`);
      setRetryMsg('Retry triggered successfully. Refreshing…');
      setTimeout(() => {
        setRetryMsg(null);
        loadData();
      }, 1500);
    } catch (err) {
      setRetryMsg(`Error: ${(err as Error).message}`);
    } finally {
      setRetrying(false);
    }
  };

  useEffect(() => {
    loadData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  const isFailed = plan?.status?.toLowerCase() === 'failed' || plan?.status?.toLowerCase() === 'error';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/studio/orchestration"
          className="text-sm text-muted hover:text-slate-300 transition-colors flex items-center gap-1"
        >
          &larr; Back to Plans
        </Link>
      </div>

      <PageHeader
        title="Plan Detail"
        description={planId ? `Viewing execution plan ${planId}` : 'Loading plan…'}
      />

      {loading && (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm animate-pulse">Loading plan details…</p>
        </div>
      )}

      {error && (
        <div className="card p-4 border border-rose-500/30 bg-rose-500/10">
          <p className="text-rose-300 text-sm">{error}</p>
        </div>
      )}

      {!loading && plan && (
        <>
          {/* Plan Info */}
          <div className="card p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="flex-1 min-w-0">
                <h2 className="text-slate-100 font-semibold text-base truncate">{plan.intent}</h2>
                <p className="text-muted text-xs font-mono mt-0.5">{plan.plan_id}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <StatusBadge status={plan.status} />
                {isFailed && (
                  <button
                    onClick={handleRetry}
                    disabled={retrying}
                    className="px-3 py-1.5 rounded bg-cyan-600 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    {retrying ? 'Retrying…' : 'Retry'}
                  </button>
                )}
              </div>
            </div>

            {retryMsg && (
              <p className={`text-sm ${retryMsg.startsWith('Error') ? 'text-rose-300' : 'text-cyan-300'}`}>
                {retryMsg}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Role</p>
                <p className="text-slate-200">{plan.role ?? '—'}</p>
              </div>
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Requested By</p>
                <p className="text-slate-200">{plan.requested_by ?? '—'}</p>
              </div>
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Created</p>
                <p className="text-slate-200 text-xs">{formatDate(plan.created_at)}</p>
              </div>
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Updated</p>
                <p className="text-slate-200 text-xs">{formatDate(plan.updated_at)}</p>
              </div>
            </div>
          </div>

          {/* Notice */}
          {isFailed && (
            <div className="rounded-md p-3 bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-sm">
              This plan has failed. You can retry it using the button above to re-execute failed steps.
            </div>
          )}

          {/* Steps */}
          <div className="card p-5">
            <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-4">
              Execution Steps
              <span className="ml-2 text-muted font-normal normal-case">({steps.length} total)</span>
            </h3>

            {steps.length === 0 ? (
              <p className="text-muted text-sm">No steps found for this plan.</p>
            ) : (
              <div className="space-y-3">
                {steps
                  .sort((a, b) => a.step_order - b.step_order)
                  .map((step) => (
                    <div key={step.step_order} className="rounded-md border border-border bg-surface-raised p-4">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3">
                          <span className="flex-shrink-0 w-6 h-6 rounded-full bg-accent/20 text-accent-light text-xs font-bold flex items-center justify-center">
                            {step.step_order}
                          </span>
                          <div>
                            <p className="text-slate-200 font-medium text-sm font-mono">{step.capability_key}</p>
                            {step.version && (
                              <p className="text-muted text-xs">v{step.version}</p>
                            )}
                          </div>
                        </div>
                        <StatusBadge status={step.status} />
                      </div>

                      {step.error && (
                        <p className="mt-3 text-rose-300 text-xs font-mono bg-rose-500/10 rounded p-2 border border-rose-500/20">
                          {step.error}
                        </p>
                      )}

                      {step.output !== undefined && step.output !== null && (
                        <details className="mt-3">
                          <summary className="text-muted text-xs cursor-pointer hover:text-slate-300 select-none">
                            View Output
                          </summary>
                          <pre className="mt-2 text-xs text-slate-300 bg-surface rounded p-3 border border-border overflow-x-auto whitespace-pre-wrap break-all">
                            {JSON.stringify(step.output, null, 2)}
                          </pre>
                        </details>
                      )}

                      {(step.started_at || step.finished_at) && (
                        <div className="mt-2 flex gap-4 text-xs text-muted">
                          {step.started_at && <span>Started: {formatDate(step.started_at)}</span>}
                          {step.finished_at && <span>Finished: {formatDate(step.finished_at)}</span>}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
