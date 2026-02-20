'use client';

import { useState } from 'react';
import { getCustomerContext, getLifecycleStage, getRiskScore, recommendNextBestAction } from '@/lib/api';

const ROLES = ['AGENT', 'SUPERVISOR', 'ADMIN'];

function RiskBadge({ level }) {
  const color =
    level === 'HIGH'
      ? 'bg-rose-100 text-rose-700'
      : level === 'MEDIUM'
        ? 'bg-amber-100 text-amber-700'
        : 'bg-emerald-100 text-emerald-700';
  return <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${color}`}>{level || 'LOW'}</span>;
}

export default function CallPage() {
  const [cpf, setCpf] = useState('12345678901');
  const [role, setRole] = useState('AGENT');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [lifecycle, setLifecycle] = useState(null);
  const [risk, setRisk] = useState(null);
  const [actions, setActions] = useState([]);

  async function onLoadContext(event) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const [contextRes, lifecycleRes, riskRes, actionRes] = await Promise.all([
        getCustomerContext(cpf, role),
        getLifecycleStage(cpf, role),
        getRiskScore(cpf, role),
        recommendNextBestAction(cpf, role)
      ]);
      setSnapshot(contextRes);
      setLifecycle(lifecycleRes);
      setRisk(riskRes);
      setActions(actionRes.recommendedActions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const customer = snapshot?.customer;
  const products = snapshot?.products || [];
  const alerts = snapshot?.alerts || [];
  const timeline = snapshot?.timeline || [];

  return (
    <section className="space-y-5">
      <div className="card">
        <h2 className="text-2xl font-semibold">Main Call Screen</h2>
        <p className="mt-1 text-sm text-slate-600">Busque por CPF e carregue contexto completo para suporte ao operador.</p>
        <form onSubmit={onLoadContext} className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            value={cpf}
            onChange={(e) => setCpf(e.target.value)}
            placeholder="CPF"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button type="submit" disabled={loading} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {loading ? 'Carregando...' : 'Load Context'}
          </button>
        </form>
      </div>

      {error ? <div className="card border-rose-200 bg-rose-50 text-rose-700">{error}</div> : null}

      {snapshot ? (
        <>
          <div className="grid gap-4 xl:grid-cols-3">
            <div className="card xl:col-span-2">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Customer Summary</p>
              <h3 className="mt-2 text-2xl font-semibold">{customer?.fullName || '-'}</h3>
              <div className="mt-3 grid gap-2 text-sm md:grid-cols-2">
                <p><strong>CPF:</strong> {customer?.cpf || '-'}</p>
                <p><strong>Segment:</strong> {customer?.segment || '-'}</p>
                <p><strong>Lifecycle:</strong> {lifecycle?.lifecycleStage || '-'}</p>
                <p><strong>Churn Score:</strong> {risk?.riskScore ?? customer?.churnScore ?? '-'}</p>
              </div>
            </div>
            <div className="card">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Risk Level</p>
              <div className="mt-3">
                <RiskBadge level={risk?.riskLevel || customer?.riskLevel} />
              </div>
              <p className="mt-3 text-sm text-slate-600">{snapshot.summary}</p>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <div className="card">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Product Overview</p>
              <div className="mt-3 space-y-3">
                {products.length === 0 ? <p className="text-sm text-slate-600">Sem produtos.</p> : null}
                {products.map((p) => (
                  <div key={p.productId} className="rounded-xl border border-slate-200 p-3 text-sm">
                    <p className="font-semibold">{p.productName}</p>
                    <p>Status: {p.status}</p>
                    <p>Lifecycle: {p.lifecycleStage}</p>
                    <p>Mensal: R$ {p.monthlyValue}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Recommended Actions</p>
              <ul className="mt-3 space-y-2 text-sm">
                {actions.length === 0 ? <li className="text-slate-600">Sem recomendacoes.</li> : null}
                {actions.map((action, index) => (
                  <li key={`${action}-${index}`} className="rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-cyan-900">
                    {action}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <div className="card">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Alerts</p>
              <div className="mt-3 space-y-2">
                {alerts.length === 0 ? <p className="text-sm text-slate-600">Sem alertas.</p> : null}
                {alerts.map((alert, index) => (
                  <div key={`${alert.type}-${index}`} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <p className="font-semibold">{alert.type} ({alert.severity})</p>
                    <p>{alert.message}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Timeline</p>
              <div className="mt-3 space-y-2">
                {timeline.length === 0 ? <p className="text-sm text-slate-600">Sem eventos.</p> : null}
                {timeline.slice(0, 12).map((event) => (
                  <div key={event.eventId} className="rounded-xl border border-slate-200 p-3 text-sm">
                    <p className="font-semibold">{event.type}</p>
                    <p className="text-xs text-slate-500">{event.timestamp}</p>
                    <p>{event.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
