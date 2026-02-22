'use client';

interface UIPreviewRendererProps {
  component: string;
  version: string;
  schema: Record<string, any>;
  contract: { sections: any[] };
  data: Record<string, any>;
  actions?: { label: string; style?: string; requires_confirmation?: boolean }[];
}

export function UIPreviewRenderer({ component, version, schema, contract, data, actions }: UIPreviewRendererProps) {
  const sections = contract?.sections || [];

  // Flatten nested data
  const flatData: Record<string, any> = {};
  for (const [key, val] of Object.entries(data || {})) {
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      for (const [k, v] of Object.entries(val)) { flatData[k] = v; }
      flatData[key] = val;
    } else {
      flatData[key] = val;
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface-raised overflow-hidden">
      {/* Header bar */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border bg-surface">
        <span className="text-xs font-semibold uppercase tracking-wide text-white">{component}</span>
        <span className="text-[10px] text-muted">v{version}</span>
      </div>

      {/* Sections */}
      <div className="p-4 space-y-4">
        {sections.length === 0 ? (
          <div className="space-y-3">
            {Object.entries(flatData).map(([key, val]) => (
              <div key={key} className="rounded-xl border border-border bg-surface p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{key}</span>
                {typeof val === 'object' ? (
                  <pre className="mt-1 text-xs font-mono text-slate-300 overflow-auto">{JSON.stringify(val, null, 2)}</pre>
                ) : (
                  <p className="mt-1 text-sm text-slate-200">{String(val)}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          sections.map((section: any, si: number) => {
            const type = (section.type || 'DETAIL').toUpperCase();
            const fields = section.fields || [];
            const title = section.title || section.label;

            if (type === 'HEADER') {
              return (
                <div key={si} className="rounded-xl border border-border bg-surface p-4">
                  {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
                  <div className="grid grid-cols-2 gap-2">
                    {fields.map((f: any, fi: number) => (
                      <div key={fi} className="flex justify-between items-center rounded-lg bg-surface-hover px-3 py-2">
                        <span className="text-xs text-muted">{f.label || f.key || f}</span>
                        <span className="text-xs font-semibold text-slate-200">{resolveField(flatData, typeof f === 'string' ? f : f.key)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (type === 'KPI') {
              return (
                <div key={si} className="rounded-xl border border-border bg-surface p-4">
                  {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
                  <div className="grid grid-cols-3 gap-3">
                    {fields.map((f: any, fi: number) => (
                      <div key={fi} className="text-center rounded-lg bg-surface-hover px-3 py-3">
                        <p className="text-lg font-bold text-cyan-400">{resolveField(flatData, typeof f === 'string' ? f : f.key) ?? '—'}</p>
                        <p className="text-[10px] text-muted uppercase mt-1">{typeof f === 'string' ? f : (f.label || f.key)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (type === 'TABLE') {
              const rows = resolveTableData(flatData, fields, section.data_key);
              return (
                <div key={si} className="rounded-xl border border-border bg-surface overflow-hidden">
                  {title && <h3 className="text-sm font-semibold px-4 py-3 border-b border-border text-white">{title}</h3>}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-surface-hover">
                          {fields.map((f: any, fi: number) => (
                            <th key={fi} className="text-left px-4 py-2 text-muted font-semibold uppercase tracking-wide text-[10px]">{typeof f === 'string' ? f : (f.label || f.key)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row: any, ri: number) => (
                          <tr key={ri} className="border-t border-border">
                            {fields.map((f: any, fi: number) => {
                              const key = typeof f === 'string' ? f : f.key;
                              return <td key={fi} className="px-4 py-2 text-slate-200">{formatValue(row[key])}</td>;
                            })}
                          </tr>
                        ))}
                        {rows.length === 0 && (
                          <tr><td colSpan={fields.length} className="px-4 py-4 text-center text-muted">No data.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            }

            if (type === 'DETAIL') {
              return (
                <div key={si} className="rounded-xl border border-border bg-surface p-4">
                  {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
                  <div className="space-y-2">
                    {fields.map((f: any, fi: number) => (
                      <div key={fi} className="flex justify-between items-start rounded-lg bg-surface-hover px-3 py-2">
                        <span className="text-xs text-muted shrink-0">{typeof f === 'string' ? f : (f.label || f.key)}</span>
                        <span className="text-xs text-slate-200 text-right ml-3 font-mono">{formatValue(resolveField(flatData, typeof f === 'string' ? f : f.key))}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (type === 'FORM') {
              return (
                <div key={si} className="rounded-xl border border-border bg-surface p-4">
                  {title && <h3 className="text-sm font-semibold mb-3 text-white">{title}</h3>}
                  <div className="space-y-3">
                    {fields.map((f: any, fi: number) => {
                      const key = typeof f === 'string' ? f : f.key;
                      return (
                        <div key={fi}>
                          <label className="text-[10px] text-muted uppercase tracking-wide">{typeof f === 'string' ? f : (f.label || f.key)}</label>
                          <input
                            defaultValue={resolveField(flatData, key) ?? ''}
                            readOnly
                            className="w-full mt-1 rounded-lg px-3 py-2 bg-surface-hover text-slate-100 border border-border text-xs"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            return (
              <div key={si} className="rounded-xl border border-border bg-surface p-4">
                <span className="text-[10px] text-muted uppercase">{type}</span>
                <pre className="mt-1 text-xs font-mono text-slate-300 overflow-auto">{JSON.stringify(section, null, 2)}</pre>
              </div>
            );
          })
        )}

        {/* Actions */}
        {actions && actions.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
            {actions.map((action, i) => {
              const styleMap: Record<string, string> = {
                primary: 'bg-accent text-white',
                secondary: 'bg-surface text-slate-200 border border-border',
                danger: 'bg-rose-600/20 border border-rose-500/30 text-rose-300',
              };
              return (
                <button key={i} disabled className={`px-4 py-2 rounded-lg text-xs font-semibold opacity-60 cursor-default ${styleMap[action.style || 'secondary'] || styleMap.secondary}`}>
                  {action.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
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
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}
