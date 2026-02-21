'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchPlan, fetchPlanSteps, retryPlan } from '@/lib/api';

export default function PlanDetailPage({ params }) {
  const { planId } = params;
  const [plan, setPlan] = useState(null);
  const [steps, setSteps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [planData, stepsData] = await Promise.all([fetchPlan(planId), fetchPlanSteps(planId)]);
      setPlan(planData);
      setSteps(stepsData.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [planId]);

  async function onRetry() {
    setRetrying(true);
    setNotice(null);
    setError(null);
    try {
      const result = await retryPlan(planId);
      setNotice(`Retry executado. Novo plan: ${result.plan_id}`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setRetrying(false);
    }
  }

  if (loading) return <div className="card">Loading plan...</div>;
  if (error) return <div className="card border-rose-200 bg-rose-50 text-rose-700">{error}</div>;
  if (!plan) return <div className="card">Plan not found.</div>;

  return (
    <section className="space-y-5">
      <div className="card">
        <Link href="/plans" className="text-sm font-semibold text-slate-400 hover:text-slate-100">
          ← Back to plans
        </Link>
        <h2 className="mt-2 text-2xl font-semibold">{plan.intent}</h2>
        <p className="mt-1 text-sm text-slate-400">{plan.plan_id}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="rounded-lg bg-surface-hover px-2 py-1">Status: {plan.status}</span>
          <span className="rounded-lg bg-surface-hover px-2 py-1">Role: {plan.requested_role || '-'}</span>
          <span className="rounded-lg bg-surface-hover px-2 py-1">Requested by: {plan.requested_by || '-'}</span>
        </div>
        <div className="mt-4">
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {retrying ? 'Retrying...' : 'Retry Plan'}
          </button>
        </div>
      </div>

      {notice ? <div className="card border-cyan-200 bg-cyan-50 text-cyan-800">{notice}</div> : null}

      <div className="card">
        <h3 className="text-xl font-semibold">Steps</h3>
        <div className="mt-3 space-y-3">
          {steps.length === 0 ? <p className="text-sm text-slate-400">No steps found.</p> : null}
          {steps.map((step) => (
            <div key={step.step_id} className="rounded-xl border border-border bg-surface-raised p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-lg bg-surface-hover px-2 py-1">Step {step.step_order}</span>
                <span className="rounded-lg bg-surface-hover px-2 py-1">{step.status}</span>
                <span className="rounded-lg bg-surface-hover px-2 py-1">{step.capability_key}</span>
                <span className="rounded-lg bg-surface-hover px-2 py-1">v{step.capability_version}</span>
              </div>
              {step.error_message ? <p className="mt-2 text-sm text-rose-700">{step.error_message}</p> : null}
              <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">
                {JSON.stringify(step.output || step.input || {}, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
