'use client';

import { useState } from 'react';
import { orchestrate } from '@/lib/api';

const initial = {
  intent: '',
  cpf: '',
  requestedBy: 'operator-web',
  role: 'admin'
};

export default function RunPage() {
  const [form, setForm] = useState(initial);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  function onChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function onSubmit(event) {
    event.preventDefault();
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const payload = {
        intent: form.intent,
        requested_by: form.requestedBy,
        role: form.role,
        correlation_id: `orch-web-${Date.now()}`,
        context: form.cpf ? { cpf: form.cpf } : {}
      };
      const response = await orchestrate(payload);
      setResult(response);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="card">
        <h2 className="text-2xl font-semibold">Run Orchestration</h2>
        <p className="mt-1 text-sm text-slate-600">Dispare um intent manualmente para testar o Orchestrator.</p>
      </div>

      <form onSubmit={onSubmit} className="card space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          <input
            name="intent"
            value={form.intent}
            onChange={onChange}
            required
            placeholder="Intent (ex: billing.generate_offer)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            name="cpf"
            value={form.cpf}
            onChange={onChange}
            placeholder="CPF opcional (para carregar contexto)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            name="requestedBy"
            value={form.requestedBy}
            onChange={onChange}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select name="role" value={form.role} onChange={onChange} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            <option value="admin">admin</option>
            <option value="tech_lead">tech_lead</option>
            <option value="agent">agent</option>
          </select>
        </div>
        <button type="submit" disabled={running} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {running ? 'Running...' : 'Run'}
        </button>
      </form>

      {error ? <div className="card border-rose-200 bg-rose-50 text-rose-700">{error}</div> : null}
      {result ? (
        <div className="card">
          <h3 className="text-lg font-semibold">Result</h3>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">{JSON.stringify(result, null, 2)}</pre>
        </div>
      ) : null}
    </section>
  );
}
