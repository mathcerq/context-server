'use client';

import { useState, useMemo } from 'react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';

const CHART_COLORS = ['#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#ec4899', '#6366f1', '#14b8a6'];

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

  // Flatten nested data (2 levels deep, skip arrays)
  const flatData: Record<string, any> = {};
  const flatten = (obj: Record<string, any>, depth: number) => {
    for (const [key, val] of Object.entries(obj)) {
      if (flatData[key] === undefined) flatData[key] = val;
      if (typeof val === 'object' && val !== null && !Array.isArray(val) && depth > 0) {
        flatten(val, depth - 1);
      }
    }
  };
  flatten(data || {}, 2);

  return (
    <div className="rounded-xl border border-slate-600/50 bg-[#0c1220] overflow-hidden shadow-xl">
      {/* Header bar */}
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-600/40 bg-[#111a2e]">
        <span className="text-[11px] font-bold tracking-wide text-white">{component}</span>
        <span className="text-[10px] text-slate-400 font-mono">v{version}</span>
      </div>

      {/* Sections */}
      <div className="p-3 space-y-3">
        {sections.length === 0 ? (
          <div className="space-y-2">
            {Object.entries(flatData).map(([key, val]) => (
              <div key={key} className="rounded-lg bg-[#152036] border border-slate-700/30 px-3 py-2">
                <span className="text-[9px] font-bold uppercase tracking-wider text-cyan-400/80">{key}</span>
                {typeof val === 'object' ? (
                  <pre className="mt-1 text-[10px] font-mono text-slate-300 overflow-auto">{JSON.stringify(val, null, 2)}</pre>
                ) : (
                  <p className="mt-0.5 text-[11px] text-white/90">{String(val)}</p>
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
                <div key={si} className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
                  {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2.5">{title}</p>}
                  <div className="space-y-1.5">
                    {fields.map((f: any, fi: number) => {
                      const label = typeof f === 'string' ? f : (f.label || f.key);
                      const val = resolveField(flatData, typeof f === 'string' ? f : f.key);
                      return (
                        <div key={fi} className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-400 shrink-0">{label}</span>
                          <span className="text-[11px] font-medium text-white text-right truncate">{formatValue(val)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (type === 'KPI') {
              return (
                <div key={si} className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
                  {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2.5">{title}</p>}
                  <div className={`grid gap-2 ${fields.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                    {fields.map((f: any, fi: number) => {
                      const label = typeof f === 'string' ? f : (f.label || f.key);
                      const val = resolveField(flatData, typeof f === 'string' ? f : f.key);
                      return (
                        <div key={fi} className="text-center rounded-md bg-[#1a2a4a] border border-slate-700/20 px-2 py-2.5">
                          <p className="text-sm font-bold text-cyan-300 truncate">{formatValue(val)}</p>
                          <p className="text-[9px] text-slate-400 uppercase mt-0.5 truncate">{label}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (type === 'TABLE') {
              const rows = resolveTableData(flatData, fields, section.data_key);
              // If no array data found, build a single-row table from flatData
              const effectiveRows = rows.length > 0 ? rows : (() => {
                const singleRow: Record<string, any> = {};
                let hasAny = false;
                for (const f of fields) {
                  const key = typeof f === 'string' ? f : f.key;
                  const val = resolveField(flatData, key);
                  if (val !== undefined) { singleRow[key] = val; hasAny = true; }
                }
                return hasAny ? [singleRow] : [];
              })();
              return (
                <div key={si} className="rounded-lg bg-[#152036] border border-slate-700/30 overflow-hidden">
                  {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 px-3 py-2 border-b border-slate-700/30">{title}</p>}
                  <div className="overflow-x-auto">
                    <table className="w-full text-[10px]">
                      <thead>
                        <tr className="bg-[#1a2a4a]">
                          {fields.map((f: any, fi: number) => (
                            <th key={fi} className="text-left px-3 py-1.5 text-slate-400 font-bold uppercase tracking-wider text-[9px]">{typeof f === 'string' ? f : (f.label || f.key)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {effectiveRows.map((row: any, ri: number) => (
                          <tr key={ri} className="border-t border-slate-700/20">
                            {fields.map((f: any, fi: number) => {
                              const key = typeof f === 'string' ? f : f.key;
                              const val = row[key] !== undefined ? row[key] : resolveField(row, key);
                              return <td key={fi} className="px-3 py-1.5 text-white/80">{formatValue(val)}</td>;
                            })}
                          </tr>
                        ))}
                        {effectiveRows.length === 0 && (
                          <tr><td colSpan={fields.length} className="px-3 py-3 text-center text-slate-500 text-[10px]">Sem dados</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            }

            if (type === 'DETAIL' || type === 'INFO_CARD') {
              return (
                <div key={si} className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
                  {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2.5">{title}</p>}
                  <div className="space-y-1">
                    {fields.map((f: any, fi: number) => {
                      const label = typeof f === 'string' ? f : (f.label || f.key);
                      const val = resolveField(flatData, typeof f === 'string' ? f : f.key);
                      return (
                        <div key={fi} className="flex items-start justify-between gap-2 py-1 border-b border-slate-700/20 last:border-0">
                          <span className="text-[10px] text-slate-400 shrink-0">{label}</span>
                          <span className="text-[10px] text-white/80 text-right font-mono truncate">{formatValue(val)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (type === 'FORM') {
              return (
                <div key={si} className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
                  {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2.5">{title}</p>}
                  <div className="space-y-2">
                    {fields.map((f: any, fi: number) => {
                      const key = typeof f === 'string' ? f : f.key;
                      const label = typeof f === 'string' ? f : (f.label || f.key);
                      return (
                        <div key={fi}>
                          <label className="text-[9px] text-slate-400 uppercase tracking-wider">{label}</label>
                          <input
                            defaultValue={resolveField(flatData, key) ?? ''}
                            readOnly
                            className="w-full mt-0.5 rounded-md px-2.5 py-1.5 bg-[#1a2a4a] text-white/80 border border-slate-700/30 text-[10px] focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (type === 'CHART') {
              return <ChartPreview key={si} section={section} data={flatData} title={title} />;
            }

            if (type === 'CHOICE') {
              return <ChoicePreview key={si} section={section} data={flatData} title={title} />;
            }

            if (type === 'CONFIRMATION') {
              return <ConfirmationPreview key={si} section={section} data={flatData} title={title} />;
            }

            // ACTION_BAR is rendered separately via the actions prop
            if (type === 'ACTION_BAR') return null;

            // Fallback: render as DETAIL-like card for unrecognized types
            if (fields.length > 0) {
              return (
                <div key={si} className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
                  {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2.5">{title}</p>}
                  <div className="space-y-1">
                    {fields.map((f: any, fi: number) => {
                      const label = typeof f === 'string' ? f : (f.label || f.key);
                      const val = resolveField(flatData, typeof f === 'string' ? f : f.key);
                      return (
                        <div key={fi} className="flex items-start justify-between gap-2 py-1 border-b border-slate-700/20 last:border-0">
                          <span className="text-[10px] text-slate-400 shrink-0">{label}</span>
                          <span className="text-[10px] text-white/80 text-right font-mono truncate">{formatValue(val)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            return (
              <div key={si} className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
                <span className="text-[9px] text-slate-500 uppercase">{type}</span>
                <pre className="mt-1 text-[10px] font-mono text-slate-400 overflow-auto">{JSON.stringify(section, null, 2)}</pre>
              </div>
            );
          })
        )}

        {/* Actions */}
        {actions && actions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-700/30">
            {actions.map((action, i) => {
              const styleMap: Record<string, string> = {
                primary: 'bg-cyan-600 text-white',
                secondary: 'bg-[#1a2a4a] text-slate-200 border border-slate-600/40',
                danger: 'bg-rose-600/20 border border-rose-500/30 text-rose-300',
              };
              return (
                <button key={i} disabled className={`px-3 py-1.5 rounded-md text-[10px] font-semibold cursor-default ${styleMap[action.style || 'secondary'] || styleMap.secondary}`}>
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

// ─── Chart Prompt Parser ────────────────────────────────────────────────────

interface ChartOverrides {
  chartType?: string;
  sliceCount?: number;
  sortDir?: 'asc' | 'desc' | null;
}

function parseChartPrompt(prompt: string): ChartOverrides {
  const p = prompt.toLowerCase().trim();
  const result: ChartOverrides = {};

  // Chart type detection
  if (/\b(linha|line)\b/.test(p)) result.chartType = 'line';
  else if (/\b(barra|bar)\b/.test(p)) result.chartType = 'bar';
  else if (/\b(area|área)\b/.test(p)) result.chartType = 'area';
  else if (/\b(pizza|pie)\b/.test(p)) result.chartType = 'pie';
  else if (/\b(donut|rosca)\b/.test(p)) result.chartType = 'donut';

  // Time/count filter: "ultimos 6 meses", "last 3", "3m", "6m", "12m"
  const monthMatch = p.match(/(?:ultimos?|últimos?|last)\s+(\d+)\s*(?:meses?|m(?:onths?)?)?/);
  if (monthMatch) result.sliceCount = parseInt(monthMatch[1]);
  const shortMatch = p.match(/^(\d+)\s*m$/);
  if (shortMatch) result.sliceCount = parseInt(shortMatch[1]);
  const countMatch = p.match(/(?:ultimos?|últimos?|last)\s+(\d+)\b/);
  if (!result.sliceCount && countMatch) result.sliceCount = parseInt(countMatch[1]);
  // "primeiros N" / "first N"
  const firstMatch = p.match(/(?:primeiros?|first)\s+(\d+)/);
  if (firstMatch) result.sliceCount = -parseInt(firstMatch[1]); // negative = from start

  // Sort
  if (/\b(crescente|asc(?:endente)?|menor|sort\s*asc)\b/.test(p)) result.sortDir = 'asc';
  else if (/\b(decrescente|desc(?:endente)?|maior|sort\s*desc)\b/.test(p)) result.sortDir = 'desc';

  return result;
}

const CHART_TYPE_ICONS: { type: string; label: string; icon: string }[] = [
  { type: 'bar', label: 'Barra', icon: '▊' },
  { type: 'line', label: 'Linha', icon: '╱' },
  { type: 'area', label: 'Area', icon: '▓' },
];

const TIME_PRESETS = [
  { label: '3m', count: 3 },
  { label: '6m', count: 6 },
  { label: '12m', count: 12 },
  { label: 'Tudo', count: 0 },
];

// ─── Chart Preview ──────────────────────────────────────────────────────────

function ChartPreview({ section, data, title }: { section: any; data: Record<string, any>; title?: string }) {
  const [filterValues, setFilterValues] = useState<Record<string, string>>(() => {
    const defaults: Record<string, string> = {};
    (section.filters || []).forEach((f: any) => { if (f.default) defaults[f.key] = f.default; });
    return defaults;
  });

  const defaultChartType = (section.chart_type || 'bar').toLowerCase();
  const [activeChartType, setActiveChartType] = useState(defaultChartType);
  const [sliceCount, setSliceCount] = useState(0);
  const [sortDir, setSortDir] = useState<'asc' | 'desc' | null>(null);
  const [promptValue, setPromptValue] = useState('');
  const [promptHistory, setPromptHistory] = useState<string[]>([]);

  const dataKey = section.data_key || section.dataKey;
  const xKey = section.x_key || 'name';
  const yKey = section.y_key || 'value';
  const color = section.color || CHART_COLORS[0];
  const yFormat = section.y_format;

  const rawRows = useMemo(() => {
    if (dataKey && data[dataKey] && Array.isArray(data[dataKey])) return data[dataKey];
    for (const val of Object.values(data)) {
      if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') return val;
    }
    return [];
  }, [data, dataKey]);

  const rows = useMemo(() => {
    let filtered = [...rawRows];

    // Apply legacy section filters
    for (const [fKey, fVal] of Object.entries(filterValues)) {
      if (!fVal) continue;
      const filterDef = (section.filters || []).find((f: any) => f.key === fKey);
      if (filterDef?.type === 'select' && fVal) {
        const n = parseInt(fVal);
        if (!isNaN(n) && n < filtered.length) filtered = filtered.slice(-n);
      }
    }

    // Apply interactive slice
    if (sliceCount > 0 && sliceCount < filtered.length) {
      filtered = filtered.slice(-sliceCount);
    } else if (sliceCount < 0 && Math.abs(sliceCount) < filtered.length) {
      filtered = filtered.slice(0, Math.abs(sliceCount));
    }

    // Apply sort
    if (sortDir) {
      filtered.sort((a, b) => {
        const av = Number(a[yKey]) || 0;
        const bv = Number(b[yKey]) || 0;
        return sortDir === 'asc' ? av - bv : bv - av;
      });
    }

    return filtered;
  }, [rawRows, filterValues, section.filters, sliceCount, sortDir, yKey]);

  const handlePromptSubmit = () => {
    if (!promptValue.trim()) return;
    const overrides = parseChartPrompt(promptValue);
    if (overrides.chartType) setActiveChartType(overrides.chartType);
    if (overrides.sliceCount !== undefined) setSliceCount(overrides.sliceCount);
    if (overrides.sortDir !== undefined) setSortDir(overrides.sortDir);
    setPromptHistory(prev => [...prev.slice(-4), promptValue.trim()]);
    setPromptValue('');
  };

  const handleReset = () => {
    setActiveChartType(defaultChartType);
    setSliceCount(0);
    setSortDir(null);
    setPromptHistory([]);
  };

  const hasOverrides = activeChartType !== defaultChartType || sliceCount !== 0 || sortDir !== null;

  const formatTick = (val: any) => {
    if (yFormat === 'currency') return `R$ ${Number(val).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`;
    if (yFormat === 'percent') return `${val}%`;
    return String(val);
  };

  const tooltipFormatter = (val: any) => {
    if (yFormat === 'currency') return [`R$ ${Number(val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, ''];
    if (yFormat === 'percent') return [`${val}%`, ''];
    return [String(val), ''];
  };

  const tooltipStyle = { background: '#1a2a4a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 6, fontSize: 10 };

  const chartType = activeChartType;

  if (chartType === 'sparkline') {
    const lastVal = rows.length > 0 ? rows[rows.length - 1]?.[yKey] : null;
    return (
      <div className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
        {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2">{title}</p>}
        <div className="flex items-center gap-3">
          <div>
            <p className="text-base font-bold text-cyan-300">{lastVal != null ? formatTick(lastVal) : '—'}</p>
            <p className="text-[9px] text-slate-400">{xKey}</p>
          </div>
          <div className="flex-1 h-10">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={rows}>
                <Area type="monotone" dataKey={yKey} stroke={color} fill={color} fillOpacity={0.2} strokeWidth={2} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
      {/* Header + Controls */}
      <div className="flex items-center justify-between mb-1">
        {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">{title}</p>}
        {(section.filters || []).length > 0 && (
          <div className="flex gap-1">
            {section.filters.map((filter: any, fi: number) => (
              <select
                key={fi}
                value={filterValues[filter.key] || ''}
                onChange={(e) => setFilterValues(prev => ({ ...prev, [filter.key]: e.target.value }))}
                className="rounded-md px-1.5 py-0.5 bg-[#1a2a4a] text-slate-200 border border-slate-700/30 text-[9px] focus:outline-none"
              >
                {(filter.options || []).map((opt: any) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Toolbar */}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {/* Chart type switcher */}
        <div className="flex items-center bg-[#1a2a4a] rounded-md border border-slate-700/30 overflow-hidden">
          {CHART_TYPE_ICONS.map((ct) => (
            <button
              key={ct.type}
              onClick={() => setActiveChartType(ct.type)}
              title={ct.label}
              className={`px-2 py-1 text-[9px] transition-colors ${
                chartType === ct.type
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {ct.icon}
            </button>
          ))}
        </div>

        {/* Time presets */}
        <div className="flex items-center bg-[#1a2a4a] rounded-md border border-slate-700/30 overflow-hidden">
          {TIME_PRESETS.map((tp) => (
            <button
              key={tp.label}
              onClick={() => setSliceCount(tp.count)}
              className={`px-2 py-1 text-[9px] transition-colors ${
                sliceCount === tp.count
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {tp.label}
            </button>
          ))}
        </div>

        {/* Sort buttons */}
        <div className="flex items-center bg-[#1a2a4a] rounded-md border border-slate-700/30 overflow-hidden">
          <button
            onClick={() => setSortDir(sortDir === 'asc' ? null : 'asc')}
            title="Ordenar crescente"
            className={`px-2 py-1 text-[9px] transition-colors ${
              sortDir === 'asc' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            &uarr;
          </button>
          <button
            onClick={() => setSortDir(sortDir === 'desc' ? null : 'desc')}
            title="Ordenar decrescente"
            className={`px-2 py-1 text-[9px] transition-colors ${
              sortDir === 'desc' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            &darr;
          </button>
        </div>

        {/* Reset */}
        {hasOverrides && (
          <button
            onClick={handleReset}
            className="px-2 py-1 rounded-md text-[9px] text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors"
          >
            Reset
          </button>
        )}

        {/* Data count */}
        <span className="text-[9px] text-slate-600 ml-auto">
          {rows.length}/{rawRows.length} pontos
        </span>
      </div>

      {/* Chart */}
      {rows.length === 0 ? (
        <p className="text-[10px] text-slate-500 text-center py-6">Sem dados</p>
      ) : (
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'bar' ? (
              <BarChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                <XAxis dataKey={xKey} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <YAxis tickFormatter={formatTick} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <Tooltip formatter={tooltipFormatter} contentStyle={tooltipStyle} />
                <Bar dataKey={yKey} fill={color} radius={[3, 3, 0, 0]} />
              </BarChart>
            ) : chartType === 'line' ? (
              <LineChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                <XAxis dataKey={xKey} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <YAxis tickFormatter={formatTick} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <Tooltip formatter={tooltipFormatter} contentStyle={tooltipStyle} />
                <Line type="monotone" dataKey={yKey} stroke={color} strokeWidth={2} dot={{ r: 2, fill: color }} />
              </LineChart>
            ) : chartType === 'pie' || chartType === 'donut' ? (
              <PieChart>
                <Pie
                  data={rows}
                  nameKey={xKey}
                  dataKey={yKey}
                  cx="50%"
                  cy="50%"
                  innerRadius={chartType === 'donut' ? '55%' : 0}
                  outerRadius="80%"
                  label={({ name, percent }: any) => `${name} ${(percent * 100).toFixed(0)}%`}
                  labelLine={false}
                  fontSize={9}
                >
                  {rows.map((_: any, i: number) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={tooltipFormatter} contentStyle={tooltipStyle} />
              </PieChart>
            ) : (
              <AreaChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                <XAxis dataKey={xKey} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <YAxis tickFormatter={formatTick} tick={{ fontSize: 9, fill: '#94a3b8' }} />
                <Tooltip formatter={tooltipFormatter} contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey={yKey} stroke={color} fill={color} fillOpacity={0.15} strokeWidth={2} />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      {/* Prompt Input */}
      <div className="mt-3 pt-2 border-t border-slate-700/30">
        {promptHistory.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-2">
            {promptHistory.map((cmd, i) => (
              <span key={i} className="text-[8px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400/70 border border-cyan-500/20">
                {cmd}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-slate-600">&gt;</span>
          <input
            value={promptValue}
            onChange={(e) => setPromptValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handlePromptSubmit(); }}
            placeholder="Ex: ultimos 6 meses, tipo linha, ordenar crescente..."
            className="flex-1 bg-transparent text-[10px] text-slate-300 placeholder:text-slate-600 focus:outline-none"
          />
          {promptValue && (
            <button
              onClick={handlePromptSubmit}
              className="px-2 py-0.5 rounded text-[9px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/30 transition-colors"
            >
              Aplicar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Choice Preview ─────────────────────────────────────────────────────────

function ChoicePreview({ section, data, title }: { section: any; data: Record<string, any>; title?: string }) {
  const [selected, setSelected] = useState<any>(null);
  const optionsKey = section.options_key;
  const valueKey = section.option_value_key || 'value';
  const choiceType = section.choice_type || 'radio';
  const detailFields = section.detail_fields || [];
  const labelTemplate = section.option_label_template;

  const options: any[] = optionsKey && data[optionsKey] && Array.isArray(data[optionsKey])
    ? data[optionsKey]
    : section.options || [];

  const renderLabel = (opt: any) => {
    if (labelTemplate) return labelTemplate.replace(/\{(\w+)\}/g, (_: string, k: string) => formatValue(opt[k]));
    return opt.label || opt.name || opt[valueKey] || JSON.stringify(opt);
  };

  if (choiceType === 'card') {
    return (
      <div className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
        {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2">{title}</p>}
        <div className="grid gap-1.5">
          {options.map((opt: any, i: number) => {
            const val = opt[valueKey] ?? i;
            const isSelected = selected === val;
            return (
              <button
                key={i}
                onClick={() => setSelected(val)}
                className={`w-full text-left rounded-md border p-2.5 transition-all ${
                  isSelected ? 'border-cyan-500/50 bg-cyan-500/10' : 'border-slate-700/30 bg-[#1a2a4a] hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium text-white">{renderLabel(opt)}</span>
                  {isSelected && <span className="text-cyan-400 text-[10px]">&#10003;</span>}
                </div>
                {detailFields.length > 0 && (
                  <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5">
                    {detailFields.map((f: any, fi: number) => (
                      <div key={fi} className="flex justify-between">
                        <span className="text-[9px] text-slate-400">{f.label}</span>
                        <span className="text-[9px] text-slate-200 font-mono">{formatValue(opt[f.key])}</span>
                      </div>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
      {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2">{title}</p>}
      <div className="space-y-1">
        {options.map((opt: any, i: number) => {
          const val = opt[valueKey] ?? i;
          const isSelected = selected === val;
          return (
            <button
              key={i}
              onClick={() => setSelected(val)}
              className={`w-full flex items-center gap-2 rounded-md px-3 py-2 border transition-all text-left ${
                isSelected ? 'border-cyan-500/50 bg-cyan-500/10' : 'border-slate-700/30 bg-[#1a2a4a] hover:border-slate-500'
              }`}
            >
              <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                isSelected ? 'border-cyan-500' : 'border-slate-500'
              }`}>
                {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />}
              </div>
              <span className="text-[10px] text-slate-200">{renderLabel(opt)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Confirmation Preview ───────────────────────────────────────────────────

function ConfirmationPreview({ section, data, title }: { section: any; data: Record<string, any>; title?: string }) {
  const [selected, setSelected] = useState<any>(null);
  const message = section.message_key ? resolveField(data, section.message_key) : null;
  const options = section.options || [
    { value: true, label: 'Sim', style: 'primary' },
    { value: false, label: 'Não', style: 'secondary' },
  ];

  const styleMap: Record<string, string> = {
    primary: 'bg-cyan-600 text-white hover:bg-cyan-500',
    secondary: 'bg-[#1a2a4a] text-slate-200 border border-slate-600/40',
    danger: 'bg-rose-600/20 border border-rose-500/30 text-rose-300',
  };

  return (
    <div className="rounded-lg bg-[#152036] border border-slate-700/30 p-3">
      {title && <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2">{title}</p>}
      {message && <p className="text-[10px] text-slate-300 mb-2">{String(message)}</p>}
      <div className="flex gap-1.5">
        {options.map((opt: any, i: number) => {
          const isSelected = selected === opt.value;
          return (
            <button
              key={i}
              onClick={() => setSelected(opt.value)}
              className={`px-3 py-1.5 rounded-md text-[10px] font-semibold transition-all ${
                isSelected ? 'ring-1 ring-cyan-500/50' : ''
              } ${styleMap[opt.style] || styleMap.secondary}`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert camelCase to snake_case: "phoneNumber" → "phone_number" */
function toSnakeCase(s: string): string {
  return s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

/** Convert snake_case to camelCase: "phone_number" → "phoneNumber" */
function toCamelCase(s: string): string {
  return s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function findKeyInObj(obj: any, key: string): string | undefined {
  if (typeof obj !== 'object' || obj === null) return undefined;
  const keys = Object.keys(obj);
  // 1. Exact match
  if (keys.includes(key)) return key;
  // 2. Case-insensitive
  const lower = key.toLowerCase();
  const ci = keys.find(k => k.toLowerCase() === lower);
  if (ci) return ci;
  // 3. snake_case ↔ camelCase
  const snake = toSnakeCase(key);
  if (keys.includes(snake)) return snake;
  const camel = toCamelCase(key);
  if (keys.includes(camel)) return camel;
  // 4. Case-insensitive snake/camel
  const snakeLower = snake.toLowerCase();
  const camelLower = camel.toLowerCase();
  return keys.find(k => {
    const kl = k.toLowerCase();
    return kl === snakeLower || kl === camelLower;
  });
}

function resolveField(data: Record<string, any>, key: string): any {
  if (!key) return undefined;

  // Try dot-notation as underscore (e.g., "address.street" → "address_street")
  if (key.includes('.')) {
    const underscored = key.replace(/\./g, '_');
    const flatKey = findKeyInObj(data, underscored);
    if (flatKey && data[flatKey] !== undefined) return data[flatKey];
  }

  const parts = key.split('.');
  let val: any = data;
  for (const p of parts) {
    if (val == null) return undefined;
    const found = findKeyInObj(val, p);
    val = found ? val[found] : undefined;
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
