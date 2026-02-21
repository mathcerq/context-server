'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/page-header';

interface CustomerSummary {
  name?: string;
  cpf?: string;
  segment?: string;
  lifecycle_stage?: string;
  risk_score?: number;
  risk_level?: string;
  products?: string[];
  recommended_actions?: string[];
  alerts?: string[];
  timeline?: TimelineEvent[];
}

interface TimelineEvent {
  date?: string;
  event?: string;
  channel?: string;
}

interface RiskBadgeProps {
  level?: string;
}

async function mcpCall(tool: string, payload: Record<string, unknown>, role: string) {
  const res = await fetch(`/api/proxy/bff/mcp/${tool}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': role },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`${tool} failed`);
  return res.json();
}

function RiskBadge({ level }: RiskBadgeProps) {
  if (!level) return null;

  const classes: Record<string, string> = {
    HIGH: 'bg-rose-500/20 text-rose-300 border border-rose-500/30',
    MEDIUM: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    LOW: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
  };

  const cls = classes[level.toUpperCase()] ?? 'bg-slate-500/20 text-slate-300 border border-slate-500/30';

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cls}`}>
      {level}
    </span>
  );
}

export default function AgentCallPage() {
  const [cpf, setCpf] = useState('');
  const [role, setRole] = useState<'AGENT' | 'SUPERVISOR' | 'ADMIN'>('AGENT');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<CustomerSummary | null>(null);
  const [riskData, setRiskData] = useState<{ risk_level?: string; risk_score?: number } | null>(null);
  const [actions, setActions] = useState<{ actions?: string[] } | null>(null);

  const handleLoadContext = async () => {
    if (!cpf.trim()) {
      setError('Please enter a CPF.');
      return;
    }
    setLoading(true);
    setError(null);
    setContext(null);
    setRiskData(null);
    setActions(null);

    try {
      const [ctxRes, riskRes, actRes] = await Promise.allSettled([
        mcpCall('getCustomerContext', { cpf }, role),
        mcpCall('getRiskScore', { cpf }, role),
        mcpCall('recommendNextBestAction', { cpf }, role),
      ]);

      if (ctxRes.status === 'fulfilled') setContext(ctxRes.value?.result ?? ctxRes.value);
      if (riskRes.status === 'fulfilled') setRiskData(riskRes.value?.result ?? riskRes.value);
      if (actRes.status === 'fulfilled') setActions(actRes.value?.result ?? actRes.value);

      if (ctxRes.status === 'rejected') {
        setError(`Context fetch failed: ${(ctxRes.reason as Error).message}`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const riskLevel = riskData?.risk_level ?? context?.risk_level;
  const riskScore = riskData?.risk_score ?? context?.risk_score;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Call Screen"
        description="Load customer context during an active call. All data is fetched in real-time via MCP tools."
      />

      {/* Controls */}
      <div className="card p-4">
        <h2 className="text-slate-100 font-semibold mb-4 text-sm uppercase tracking-wide">Customer Lookup</h2>
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-end">
          <div className="flex-1">
            <label className="block text-slate-300 text-sm mb-1" htmlFor="cpf-input">
              CPF
            </label>
            <input
              id="cpf-input"
              type="text"
              value={cpf}
              onChange={(e) => setCpf(e.target.value)}
              placeholder="000.000.000-00"
              className="w-full rounded-md px-3 py-2 bg-surface text-slate-200 placeholder:text-muted border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
            />
          </div>
          <div>
            <label className="block text-slate-300 text-sm mb-1" htmlFor="role-select">
              Role
            </label>
            <select
              id="role-select"
              value={role}
              onChange={(e) => setRole(e.target.value as 'AGENT' | 'SUPERVISOR' | 'ADMIN')}
              className="rounded-md px-3 py-2 bg-surface text-slate-200 border border-border focus:outline-none focus:ring-2 focus:ring-accent/50 text-sm"
            >
              <option value="AGENT">AGENT</option>
              <option value="SUPERVISOR">SUPERVISOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <button
            onClick={handleLoadContext}
            disabled={loading}
            className="px-5 py-2 rounded-md bg-accent text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
          >
            {loading ? 'Loading...' : 'Load Context'}
          </button>
        </div>

        {error && (
          <p className="mt-3 text-rose-300 text-sm">{error}</p>
        )}
      </div>

      {/* Results */}
      {context && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Customer Summary */}
          <div className="card p-4 lg:col-span-2 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-slate-100 font-semibold text-lg">{context.name ?? 'Unknown Customer'}</h2>
                <p className="text-muted text-sm">CPF: {context.cpf ?? cpf}</p>
              </div>
              {riskLevel && <RiskBadge level={riskLevel} />}
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Segment</p>
                <p className="text-slate-200">{context.segment ?? '—'}</p>
              </div>
              <div className="bg-surface-raised rounded-md p-3">
                <p className="text-muted text-xs uppercase tracking-wide mb-1">Lifecycle Stage</p>
                <p className="text-slate-200">{context.lifecycle_stage ?? '—'}</p>
              </div>
              {riskScore !== undefined && (
                <div className="bg-surface-raised rounded-md p-3">
                  <p className="text-muted text-xs uppercase tracking-wide mb-1">Risk Score</p>
                  <p className="text-slate-200 font-mono">{riskScore}</p>
                </div>
              )}
            </div>

            {/* Products */}
            {context.products && context.products.length > 0 && (
              <div>
                <h3 className="text-slate-300 text-sm font-semibold mb-2">Products</h3>
                <div className="flex flex-wrap gap-2">
                  {context.products.map((p, i) => (
                    <span key={i} className="px-2.5 py-1 rounded bg-accent/20 text-accent-light text-xs font-medium">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Alerts */}
            {context.alerts && context.alerts.length > 0 && (
              <div>
                <h3 className="text-slate-300 text-sm font-semibold mb-2">Alerts</h3>
                <ul className="space-y-1">
                  {context.alerts.map((alert, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-rose-400 flex-shrink-0" />
                      <span className="text-rose-300">{alert}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Sidebar: Recommended Actions + Timeline */}
          <div className="space-y-4">
            {/* Recommended Actions */}
            <div className="card p-4">
              <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-3">
                Recommended Actions
              </h3>
              {(actions?.actions ?? context.recommended_actions) ? (
                <ul className="space-y-2">
                  {(actions?.actions ?? context.recommended_actions ?? []).map((action, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
                      <span className="text-slate-300">{action}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted text-sm">No recommendations available.</p>
              )}
            </div>

            {/* Timeline */}
            {context.timeline && context.timeline.length > 0 && (
              <div className="card p-4">
                <h3 className="text-slate-100 font-semibold text-sm uppercase tracking-wide mb-3">
                  Recent Timeline
                </h3>
                <ol className="space-y-3">
                  {context.timeline.slice(0, 5).map((event, i) => (
                    <li key={i} className="flex gap-3 text-sm">
                      <div className="flex flex-col items-center">
                        <span className="w-2 h-2 rounded-full bg-accent mt-1 flex-shrink-0" />
                        {i < (context.timeline?.length ?? 0) - 1 && (
                          <span className="w-px flex-1 bg-border mt-1" />
                        )}
                      </div>
                      <div className="pb-3">
                        <p className="text-slate-200">{event.event}</p>
                        <p className="text-muted text-xs mt-0.5">
                          {event.date} {event.channel ? `· ${event.channel}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {!context && !loading && !error && (
        <div className="card p-8 text-center">
          <p className="text-muted text-sm">Enter a CPF and click <span className="text-slate-300 font-medium">Load Context</span> to begin.</p>
        </div>
      )}
    </div>
  );
}
