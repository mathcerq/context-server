'use client';

import type { V2UIBlock, V2UIAction } from '@/lib/types';
import { ActionBar } from '@/components/action-bar';

interface DynamicUIRendererProps {
  uiBlock: V2UIBlock | null;
  onAction: (action: V2UIAction) => void;
  sending: boolean;
}

export function DynamicUIRenderer({ uiBlock, onAction, sending }: DynamicUIRendererProps) {
  if (!uiBlock) {
    return (
      <div className="flex items-center justify-center h-full text-muted text-sm">
        <div className="text-center space-y-2">
          <div className="text-4xl opacity-30">📊</div>
          <p>Envie uma mensagem para ver o painel dinâmico.</p>
          <p className="text-[10px]">O componente UI será resolvido automaticamente via MCP V2.</p>
        </div>
      </div>
    );
  }

  // ClarifyPanel
  if (uiBlock.component === 'ClarifyPanel') {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="rounded-2xl border border-border bg-surface-raised p-8 max-w-md text-center space-y-3 shadow-soft">
          <div className="text-3xl">🤔</div>
          <p className="text-sm text-slate-200">{(uiBlock.data?.message as string) || 'Não entendi. Pode reformular?'}</p>
          <p className="text-xs text-muted">Tente descrever o problema de outra forma.</p>
        </div>
      </div>
    );
  }

  // GenericFallbackPanel
  if (uiBlock.component === 'GenericFallbackPanel') {
    return (
      <div className="space-y-4 p-4 overflow-y-auto h-full">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Raw Data</span>
          <span className="text-[10px] text-muted">(nenhum componente UI específico)</span>
        </div>
        <pre className="rounded-xl bg-surface border border-border p-4 text-xs font-mono text-slate-300 overflow-auto max-h-[50vh]">
          {JSON.stringify(uiBlock.data, null, 2)}
        </pre>
        {uiBlock.actions.length > 0 && <ActionBar actions={uiBlock.actions} onAction={onAction} sending={sending} />}
      </div>
    );
  }

  // Contract-driven renderer
  return (
    <div className="space-y-4 p-4 overflow-y-auto h-full">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-white">{uiBlock.component}</span>
        <span className="text-[10px] text-muted">v{uiBlock.version}</span>
        {uiBlock.resolver_score > 0 && <span className="text-[10px] text-cyan-400 font-mono">score: {uiBlock.resolver_score}</span>}
      </div>

      <ContractRenderer contract={uiBlock.contract} data={uiBlock.data} />

      {uiBlock.actions.length > 0 && <ActionBar actions={uiBlock.actions} onAction={onAction} sending={sending} />}
    </div>
  );
}

// ─── Contract-Driven Section Renderer ────────────────────────────────────────

function ContractRenderer({ contract, data }: { contract: { sections: any[] }; data: Record<string, any> }) {
  const sections = contract?.sections || [];

  // Flatten capability outputs
  const flatData: Record<string, any> = {};
  for (const [key, val] of Object.entries(data || {})) {
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      for (const [k, v] of Object.entries(val)) { flatData[k] = v; }
      flatData[key] = val;
    } else {
      flatData[key] = val;
    }
  }

  if (sections.length === 0) {
    return (
      <div className="space-y-3">
        {Object.entries(flatData).map(([key, val]) => (
          <div key={key} className="rounded-xl border border-border bg-surface-raised p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{key}</span>
            {typeof val === 'object' ? (
              <pre className="mt-1 text-xs font-mono text-slate-300 overflow-auto">{JSON.stringify(val, null, 2)}</pre>
            ) : (
              <p className="mt-1 text-sm text-slate-200">{String(val)}</p>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {sections.map((section: any, si: number) => {
        const type = (section.type || section.layout || 'DETAIL').toUpperCase();
        // Accept both fields and columns (contract format variations)
        const rawFields = section.fields || section.columns || [];
        const fields = rawFields.map((f: any) => typeof f === 'string' ? { key: f, label: f.split('.').pop() } : f);
        const title = section.title || section.label;

        if (type === 'HEADER' || type === 'INFO_CARD') {
          return (
            <div key={si} className="rounded-xl border border-border bg-surface-raised p-4">
              {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
              <div className="grid grid-cols-2 gap-2">
                {fields.map((f: any, fi: number) => (
                  <div key={fi} className="flex justify-between items-center rounded-lg bg-surface px-3 py-2">
                    <span className="text-xs text-muted">{f.label || f.key}</span>
                    <span className="text-xs font-semibold text-slate-200">{formatValue(resolveField(flatData, f.key))}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (type === 'KPI') {
          return (
            <div key={si} className="rounded-xl border border-border bg-surface-raised p-4">
              {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
              <div className="grid grid-cols-3 gap-3">
                {fields.map((f: any, fi: number) => (
                  <div key={fi} className="text-center rounded-lg bg-surface px-3 py-3">
                    <p className="text-lg font-bold text-cyan-400">{resolveField(flatData, f.key) ?? '—'}</p>
                    <p className="text-[10px] text-muted uppercase mt-1">{f.label || f.key}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (type === 'TABLE') {
          // Accept both data_key and dataKey
          const dataKey = section.data_key || section.dataKey;
          const rows = resolveTableData(flatData, fields, dataKey);
          return (
            <div key={si} className="rounded-xl border border-border bg-surface-raised overflow-hidden">
              {title && <h3 className="text-sm font-semibold px-4 py-3 border-b border-border text-white">{title}</h3>}
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-surface">
                      {fields.map((f: any, fi: number) => (
                        <th key={fi} className="text-left px-4 py-2 text-muted font-semibold uppercase tracking-wide text-[10px]">{f.label || f.key}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row: any, ri: number) => (
                      <tr key={ri} className="border-t border-border hover:bg-surface/50">
                        {fields.map((f: any, fi: number) => (
                          <td key={fi} className="px-4 py-2 text-slate-200">{typeof row[f.key] === 'object' ? JSON.stringify(row[f.key]) : String(row[f.key] ?? '—')}</td>
                        ))}
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr><td colSpan={fields.length} className="px-4 py-4 text-center text-muted">Sem dados.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        if (type === 'DETAIL' || type === 'SUMMARY_CARD') {
          return (
            <div key={si} className="rounded-xl border border-border bg-surface-raised p-4">
              {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
              <div className="space-y-2">
                {fields.map((f: any, fi: number) => (
                  <div key={fi} className="flex justify-between items-start rounded-lg bg-surface px-3 py-2">
                    <span className="text-xs text-muted shrink-0">{f.label || f.key}</span>
                    <span className="text-xs text-slate-200 text-right ml-3 font-mono">{formatValue(resolveField(flatData, f.key))}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (type === 'FORM') {
          return (
            <div key={si} className="rounded-xl border border-border bg-surface-raised p-4">
              {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
              <div className="space-y-3">
                {fields.map((f: any, fi: number) => (
                  <div key={fi}>
                    <label className="text-[10px] text-muted uppercase tracking-wide">{f.label || f.key}</label>
                    <input
                      defaultValue={resolveField(flatData, f.key) ?? ''}
                      placeholder={f.placeholder || ''}
                      className="w-full mt-1 rounded-lg px-3 py-2 bg-surface text-slate-100 border border-border text-xs focus:outline-none focus:ring-1 focus:ring-accent/60"
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return (
          <div key={si} className="rounded-xl border border-border bg-surface-raised p-4">
            <span className="text-[10px] text-muted uppercase">{type}</span>
            <pre className="mt-1 text-xs font-mono text-slate-300 overflow-auto">{JSON.stringify(section, null, 2)}</pre>
          </div>
        );
      })}
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function resolveField(data: Record<string, any>, key: string): any {
  if (!key) return undefined;
  const parts = key.split('.');
  let val: any = data;
  for (const p of parts) {
    if (val == null) return undefined;
    val = val[p];
  }
  return val;
}

function resolveTableData(data: Record<string, any>, fields: any[], dataKey?: string): any[] {
  if (dataKey && data[dataKey] && Array.isArray(data[dataKey])) return data[dataKey];
  for (const val of Object.values(data)) {
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') return val;
    if (typeof val === 'object' && val !== null) {
      for (const inner of Object.values(val as Record<string, any>)) {
        if (Array.isArray(inner) && inner.length > 0 && typeof inner[0] === 'object') return inner;
      }
    }
  }
  return [];
}

function formatValue(val: any): string {
  if (val === undefined || val === null) return '—';
  if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}
