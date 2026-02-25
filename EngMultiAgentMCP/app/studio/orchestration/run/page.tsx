'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/page-header';

interface OrchestratePayload {
  intent: string;
  cpf: string;
  requestedBy: string;
  role: string;
}

interface OrchestrateResult {
  plan_id?: string;
  status?: string;
  [key: string]: unknown;
}

const ROLE_OPTIONS = ['AGENT', 'SUPERVISOR', 'ADMIN'] as const;

export default function RunOrchestrationPage() {
  const router = useRouter();

  const [form, setForm] = useState<OrchestratePayload>({
    intent: '',
    cpf: '',
    requestedBy: '',
    role: 'AGENT',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OrchestrateResult | null>(null);

  const handleChange = (key: keyof OrchestratePayload, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.intent.trim()) {
      setError('Intent is required.');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/proxy/orchestrator/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error ?? data?.message ?? `Request failed with status ${res.status}`);
      }

      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleViewPlan = () => {
    if (result?.plan_id) {
      router.push(`/studio/orchestration/${result.plan_id}`);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Link
          href="/studio/orchestration"
          className="text-sm text-muted hover:text-slate-300 transition-colors flex items-center gap-1"
        >
          &larr; Back to Plans
        </Link>
      </div>

      <PageHeader
        title="Run New Orchestration"
        description="Submit a new intent to the Orchestrator to create and execute a plan."
      />

      <div className="card p-5">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Intent */}
          <div>
            <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="intent">
              Intent <span className="text-rose-400">*</span>
            </label>
            <textarea
              id="intent"
              rows={3}
              value={form.intent}
              onChange={(e) => handleChange('intent', e.target.value)}
              placeholder="Describe what you want the orchestrator to do…"
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm resize-none"
              required
            />
          </div>

          {/* CPF */}
          <div>
            <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="cpf">
              CPF
            </label>
            <input
              id="cpf"
              type="text"
              value={form.cpf}
              onChange={(e) => handleChange('cpf', e.target.value)}
              placeholder="000.000.000-00"
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
            />
          </div>

          {/* Requested By */}
          <div>
            <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="requestedBy">
              Requested By
            </label>
            <input
              id="requestedBy"
              type="text"
              value={form.requestedBy}
              onChange={(e) => handleChange('requestedBy', e.target.value)}
              placeholder="e.g. agent-portal, admin-user"
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
            />
          </div>

          {/* Role */}
          <div>
            <label className="block text-slate-300 text-sm font-medium mb-1.5" htmlFor="role">
              Role
            </label>
            <select
              id="role"
              value={form.role}
              onChange={(e) => handleChange('role', e.target.value)}
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          {/* Error */}
          {error && (
            <div className="rounded-md p-3 bg-rose-500/10 border border-rose-500/30">
              <p className="text-rose-300 text-sm">{error}</p>
            </div>
          )}

          {/* Submit */}
          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
            >
              {loading ? 'Running…' : 'Run Orchestration'}
            </button>
            <Link
              href="/studio/orchestration"
              className="px-4 py-2 rounded-md bg-surface-raised text-slate-300 text-sm border border-border hover:text-slate-100 transition-colors"
            >
              Cancel
            </Link>
          </div>
        </form>
      </div>

      {/* Result */}
      {result && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-emerald-300 font-semibold text-sm">Orchestration Started</h3>
            {result.plan_id && (
              <button
                onClick={handleViewPlan}
                className="px-3 py-1 rounded bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                View Plan &rarr;
              </button>
            )}
          </div>

          {result.plan_id && (
            <div className="bg-surface-raised rounded p-3">
              <p className="text-muted text-xs uppercase tracking-wide mb-1">Plan ID</p>
              <p className="text-slate-200 font-mono text-sm">{result.plan_id}</p>
            </div>
          )}

          <details open>
            <summary className="text-muted text-xs cursor-pointer hover:text-slate-300 select-none">
              Full Response
            </summary>
            <pre className="mt-2 text-xs text-slate-200 bg-surface rounded p-3 border border-border overflow-x-auto whitespace-pre-wrap break-all">
              {JSON.stringify(result, null, 2)}
            </pre>
          </details>
        </div>
      )}
    </div>
  );
}
