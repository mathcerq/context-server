'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { HowItWorksAPICatalog } from '@/components/how-it-works-content';
import { SERVICES } from '@/lib/api-catalog';

const METHOD_COLORS: Record<string, string> = {
  GET: 'bg-emerald-500/20 text-emerald-300',
  POST: 'bg-cyan-500/20 text-cyan-300',
  PUT: 'bg-amber-500/20 text-amber-300',
  PATCH: 'bg-violet-500/20 text-violet-300',
  DELETE: 'bg-rose-500/20 text-rose-300',
};

type HealthMap = Record<string, 'up' | 'down' | 'loading'>;

export default function APICatalogPage() {
  const [health, setHealth] = useState<HealthMap>(() =>
    Object.fromEntries(SERVICES.map((s) => [s.proxyKey, 'loading'])),
  );
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const checkAll = async () => {
      const updates: HealthMap = {};
      await Promise.allSettled(
        SERVICES.map(async (svc) => {
          try {
            const healthUrl = svc.proxyKey.startsWith('_')
              ? svc.healthPath
              : `/api/proxy/${svc.proxyKey}${svc.healthPath}`;
            const res = await fetch(healthUrl, {
              signal: AbortSignal.timeout(5000),
            });
            updates[svc.proxyKey] = res.ok ? 'up' : 'down';
          } catch {
            updates[svc.proxyKey] = 'down';
          }
        }),
      );
      setHealth((prev) => ({ ...prev, ...updates }));
    };

    checkAll();
    const interval = setInterval(checkAll, 30_000);
    return () => clearInterval(interval);
  }, []);

  const toggleExpanded = (key: string) => {
    setExpanded((prev) => (prev === key ? null : key));
  };

  const totalUp = Object.values(health).filter((v) => v === 'up').length;
  const totalDown = Object.values(health).filter((v) => v === 'down').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Catalog"
        description="All platform APIs, their endpoints, and live health status."
        actions={<HowItWorksAPICatalog />}
      />

      {/* Summary */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="text-slate-300">{totalUp} online</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="w-2 h-2 rounded-full bg-rose-400" />
          <span className="text-slate-300">{totalDown} offline</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface-raised border border-border text-sm">
          <span className="w-2 h-2 rounded-full bg-slate-500 animate-pulse" />
          <span className="text-muted">{Object.values(health).filter((v) => v === 'loading').length} checking</span>
        </div>
      </div>

      {/* Service Cards */}
      <div className="space-y-3">
        {SERVICES.map((svc) => {
          const status = health[svc.proxyKey] ?? 'loading';
          const isExpanded = expanded === svc.proxyKey;

          return (
            <div key={svc.proxyKey} className="card overflow-hidden p-0">
              {/* Header */}
              <button
                onClick={() => toggleExpanded(svc.proxyKey)}
                className="w-full text-left px-5 py-4 flex items-start justify-between gap-4 hover:bg-surface-raised/40 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="text-slate-100 font-semibold text-sm">{svc.name}</h3>
                    <span className="text-muted text-xs font-mono">:{svc.port}</span>
                    <span className="text-muted text-xs font-mono bg-surface-raised px-2 py-0.5 rounded border border-border">
                      {svc.proxyKey.startsWith('_') ? 'internal' : `/api/proxy/${svc.proxyKey}`}
                    </span>
                  </div>
                  <p className="text-muted text-xs mt-1">{svc.description}</p>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  {/* Health dot */}
                  <span className="flex items-center gap-1.5 text-xs">
                    {status === 'loading' && (
                      <>
                        <span className="w-2 h-2 rounded-full bg-slate-500 animate-pulse" />
                        <span className="text-muted">Checking</span>
                      </>
                    )}
                    {status === 'up' && (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span className="text-emerald-300">Online</span>
                      </>
                    )}
                    {status === 'down' && (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-400" />
                        <span className="text-rose-300">Offline</span>
                      </>
                    )}
                  </span>
                  <span className={`text-muted text-xs transition-transform ${isExpanded ? 'rotate-90' : ''}`}>
                    ›
                  </span>
                </div>
              </button>

              {/* Endpoints */}
              {isExpanded && (
                <div className="border-t border-border px-5 py-4">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-slate-300 text-xs font-semibold uppercase tracking-wide">
                      Endpoints
                    </h4>
                    <span className="text-muted text-xs">{svc.endpoints.length} endpoints</span>
                  </div>
                  <div className="space-y-2">
                    {svc.endpoints.map((ep, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-3 py-2 px-3 rounded bg-surface-raised border border-border text-sm"
                      >
                        <span className={`flex-shrink-0 px-1.5 py-0.5 rounded text-xs font-bold font-mono min-w-[48px] text-center ${METHOD_COLORS[ep.method] ?? 'bg-slate-500/20 text-slate-300'}`}>
                          {ep.method}
                        </span>
                        <span className="text-slate-200 font-mono text-xs flex-1 min-w-0 break-all">{ep.path}</span>
                        <span className="text-muted text-xs flex-shrink-0 hidden sm:block">{ep.description}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                    <span>Health endpoint:</span>
                    <code className="font-mono bg-surface-raised px-1.5 py-0.5 rounded border border-border text-slate-300">
                      GET {svc.proxyKey.startsWith('_') ? svc.healthPath : `/api/proxy/${svc.proxyKey}${svc.healthPath}`}
                    </code>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
