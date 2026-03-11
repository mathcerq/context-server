'use client';

import { useState, useMemo } from 'react';
import { PageHeader } from '@/components/page-header';
import { useQuery } from '@/hooks/use-query';
import { fetchTokenUsage, fetchMcpApps } from '@/lib/api';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell
} from 'recharts';

const PURPOSE_LABELS: Record<string, string> = {
  intent_classification: 'Classificacao de Intent',
  consulta_contexto: 'Consulta Contexto',
  stage_classification: 'Classificacao de Stage',
  journey_summary: 'Resumo de Journey',
  session_summary: 'Resumo de Sessao',
  tool_loop: 'Tool Loop (Agentico)',
};

const DAYS_OPTIONS = [
  { value: 7, label: '7 dias' },
  { value: 30, label: '30 dias' },
  { value: 90, label: '90 dias' },
];

function estimateCost(tokensIn: number, tokensOut: number): string {
  const cost = (tokensIn * 0.00000015) + (tokensOut * 0.0000006);
  return cost < 0.01 ? '< $0.01' : `$${cost.toFixed(2)}`;
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export default function TokenUsagePage() {
  const [days, setDays] = useState(30);
  const [purposeFilter, setPurposeFilter] = useState('');
  const [appFilter, setAppFilter] = useState('');

  // Drill-down state
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const { data: appsData } = useQuery({ queryKey: ['token-apps'], queryFn: () => fetchMcpApps() });
  const apps = useMemo(() => (Array.isArray(appsData) ? appsData : appsData?.items || []), [appsData]);

  const { data, isLoading } = useQuery({
    queryKey: ['token-usage', days, purposeFilter, appFilter],
    queryFn: () => fetchTokenUsage({
      days,
      purpose: purposeFilter || undefined,
      app_id: appFilter || undefined,
      limit: 200,
    }),
  });

  const summary = data?.summary || { total_calls: 0, total_in: 0, total_out: 0, total_tokens: 0 };
  const daily = data?.daily || [];
  const items = data?.items || [];

  const appNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const a of apps) map[a.id] = a.name;
    return map;
  }, [apps]);

  const purposes = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) if (item.purpose) set.add(item.purpose);
    return Array.from(set).sort();
  }, [items]);

  // Hourly data for selected date
  const hourlyData = useMemo(() => {
    if (!selectedDate) return [];
    const dayItems = items.filter((item: any) => {
      const d = new Date(item.created_at);
      const itemDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return itemDate === selectedDate;
    });

    const hourMap: Record<number, { tokens_in: number; tokens_out: number; count: number }> = {};
    for (let h = 0; h < 24; h++) hourMap[h] = { tokens_in: 0, tokens_out: 0, count: 0 };

    for (const item of dayItems) {
      const h = new Date(item.created_at).getHours();
      hourMap[h].tokens_in += item.tokens_in || 0;
      hourMap[h].tokens_out += item.tokens_out || 0;
      hourMap[h].count += 1;
    }

    return Object.entries(hourMap)
      .map(([hour, data]) => ({ hour: Number(hour), label: `${String(hour).padStart(2, '0')}h`, ...data }))
      .filter(h => h.tokens_in > 0 || h.tokens_out > 0);
  }, [selectedDate, items]);

  // Filtered items for detail table (only after drill-down to hour)
  const detailItems = useMemo(() => {
    if (selectedDate === null || selectedHour === null) return [];
    return items.filter((item: any) => {
      const d = new Date(item.created_at);
      const itemDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return itemDate === selectedDate && d.getHours() === selectedHour;
    });
  }, [selectedDate, selectedHour, items]);

  const handleDayClick = (data: any) => {
    if (!data?.activePayload?.[0]) return;
    const clickedDate = data.activePayload[0].payload.date;
    if (clickedDate === selectedDate) {
      setSelectedDate(null);
      setSelectedHour(null);
    } else {
      setSelectedDate(clickedDate);
      setSelectedHour(null);
    }
  };

  const handleHourClick = (data: any) => {
    if (!data?.activePayload?.[0]) return;
    const clickedHour = data.activePayload[0].payload.hour;
    if (clickedHour === selectedHour) {
      setSelectedHour(null);
    } else {
      setSelectedHour(clickedHour);
    }
  };

  // Reset drill-down when filters change
  const handleFilterChange = (setter: (v: any) => void, value: any) => {
    setter(value);
    setSelectedDate(null);
    setSelectedHour(null);
  };

  const selectedDateFormatted = selectedDate
    ? new Date(selectedDate + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
    : '';

  const kpis = [
    { label: 'Tokens In', value: formatNumber(summary.total_in), color: 'from-cyan-500/20 to-cyan-500/5', icon: '📥' },
    { label: 'Tokens Out', value: formatNumber(summary.total_out), color: 'from-violet-500/20 to-violet-500/5', icon: '📤' },
    { label: 'Chamadas LLM', value: formatNumber(summary.total_calls), color: 'from-blue-500/20 to-blue-500/5', icon: '🤖' },
    { label: 'Custo Estimado', value: estimateCost(summary.total_in, summary.total_out), color: 'from-emerald-500/20 to-emerald-500/5', icon: '💰' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Token Usage" description="Monitoramento de consumo de tokens LLM" />

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <select
          value={days}
          onChange={(e) => handleFilterChange(setDays, Number(e.target.value))}
          className="rounded-lg px-3 py-2 bg-surface text-slate-200 border border-border text-xs focus:outline-none focus:ring-1 focus:ring-accent/60"
        >
          {DAYS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>

        <select
          value={purposeFilter}
          onChange={(e) => handleFilterChange(setPurposeFilter, e.target.value)}
          className="rounded-lg px-3 py-2 bg-surface text-slate-200 border border-border text-xs focus:outline-none focus:ring-1 focus:ring-accent/60"
        >
          <option value="">Todas as finalidades</option>
          {purposes.map((p) => (
            <option key={p} value={p}>{PURPOSE_LABELS[p] || p}</option>
          ))}
        </select>

        <select
          value={appFilter}
          onChange={(e) => handleFilterChange(setAppFilter, e.target.value)}
          className="rounded-lg px-3 py-2 bg-surface text-slate-200 border border-border text-xs focus:outline-none focus:ring-1 focus:ring-accent/60"
        >
          <option value="">Todos os apps</option>
          {apps.map((a: any) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>

        {isLoading && <span className="text-xs text-muted animate-pulse">Carregando...</span>}
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="relative overflow-hidden rounded-2xl border border-border bg-surface-raised p-5 shadow-soft">
            <div className={`absolute inset-0 bg-gradient-to-br ${kpi.color} pointer-events-none`} />
            <div className="relative">
              <span className="text-3xl">{kpi.icon}</span>
              <p className="mt-2 text-sm font-medium text-muted">{kpi.label}</p>
              <p className="mt-1 text-3xl font-bold text-foreground">{kpi.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Daily Chart (Level 1) */}
      {daily.length > 0 && (
        <div className={`rounded-2xl border bg-surface-raised p-4 shadow-soft transition-colors ${selectedDate ? 'border-accent/40' : 'border-border'}`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Consumo Diario</h3>
            <p className="text-[11px] text-muted">Clique em uma barra para detalhar por hora</p>
          </div>
          <div className="h-64 cursor-pointer">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} onClick={handleDayClick}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  tickFormatter={(d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v) => formatNumber(v)} />
                <Tooltip
                  contentStyle={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 11 }}
                  formatter={(value: number, name: string) => [formatNumber(value), name === 'tokens_in' ? 'Tokens In' : 'Tokens Out']}
                  labelFormatter={(d) => new Date(d).toLocaleDateString('pt-BR')}
                />
                <Bar dataKey="tokens_in" stackId="a" fill="#06b6d4" name="tokens_in">
                  {daily.map((entry: any) => (
                    <Cell
                      key={entry.date}
                      fill={selectedDate === entry.date ? '#22d3ee' : '#06b6d4'}
                      opacity={selectedDate && selectedDate !== entry.date ? 0.3 : 1}
                    />
                  ))}
                </Bar>
                <Bar dataKey="tokens_out" stackId="a" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="tokens_out">
                  {daily.map((entry: any) => (
                    <Cell
                      key={entry.date}
                      fill={selectedDate === entry.date ? '#a78bfa' : '#8b5cf6'}
                      opacity={selectedDate && selectedDate !== entry.date ? 0.3 : 1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-center gap-4 mt-2">
            <span className="flex items-center gap-1.5 text-[10px] text-muted"><span className="w-3 h-3 rounded bg-cyan-500 inline-block" /> Tokens In</span>
            <span className="flex items-center gap-1.5 text-[10px] text-muted"><span className="w-3 h-3 rounded bg-violet-500 inline-block" /> Tokens Out</span>
          </div>
        </div>
      )}

      {/* Hourly Chart (Level 2) — appears when a day is selected */}
      {selectedDate && (
        <div className={`rounded-2xl border bg-surface-raised p-4 shadow-soft transition-all ${selectedHour !== null ? 'border-accent/40' : 'border-border'}`}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => { setSelectedDate(null); setSelectedHour(null); }}
                className="text-xs text-muted hover:text-slate-200 transition-colors"
                title="Voltar"
              >
                &larr;
              </button>
              <div>
                <h3 className="text-sm font-semibold text-white">Consumo por Hora</h3>
                <p className="text-[11px] text-accent-light">{selectedDateFormatted}</p>
              </div>
            </div>
            <p className="text-[11px] text-muted">Clique em uma barra para ver detalhes</p>
          </div>

          {hourlyData.length === 0 ? (
            <div className="h-40 flex items-center justify-center text-muted text-sm">
              Nenhum registro neste dia
            </div>
          ) : (
            <div className="h-52 cursor-pointer">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hourlyData} onClick={handleHourClick}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v) => formatNumber(v)} />
                  <Tooltip
                    contentStyle={{ background: '#1e293b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 11 }}
                    formatter={(value: number, name: string) => [formatNumber(value), name === 'tokens_in' ? 'Tokens In' : 'Tokens Out']}
                    labelFormatter={(l) => `${l}`}
                  />
                  <Bar dataKey="tokens_in" stackId="a" fill="#06b6d4" name="tokens_in">
                    {hourlyData.map((entry) => (
                      <Cell
                        key={entry.hour}
                        fill={selectedHour === entry.hour ? '#22d3ee' : '#06b6d4'}
                        opacity={selectedHour !== null && selectedHour !== entry.hour ? 0.3 : 1}
                      />
                    ))}
                  </Bar>
                  <Bar dataKey="tokens_out" stackId="a" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="tokens_out">
                    {hourlyData.map((entry) => (
                      <Cell
                        key={entry.hour}
                        fill={selectedHour === entry.hour ? '#a78bfa' : '#8b5cf6'}
                        opacity={selectedHour !== null && selectedHour !== entry.hour ? 0.3 : 1}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Detail Table (Level 3) — appears only after selecting day + hour */}
      {selectedDate !== null && selectedHour !== null && (
        <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSelectedHour(null)}
                className="text-xs text-muted hover:text-slate-200 transition-colors"
                title="Voltar"
              >
                &larr;
              </button>
              <div>
                <h3 className="text-sm font-semibold text-white">Detalhamento</h3>
                <p className="text-[11px] text-accent-light">
                  {selectedDateFormatted} &middot; {String(selectedHour).padStart(2, '0')}:00 - {String(selectedHour).padStart(2, '0')}:59
                  <span className="ml-2 text-muted">({detailItems.length} registro{detailItems.length !== 1 ? 's' : ''})</span>
                </p>
              </div>
            </div>
          </div>

          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
              <tr>
                <th className="pb-2">Data/Hora</th>
                <th className="pb-2">App</th>
                <th className="pb-2">Finalidade</th>
                <th className="pb-2">Modelo</th>
                <th className="pb-2 text-right">In</th>
                <th className="pb-2 text-right">Out</th>
                <th className="pb-2 text-right">Total</th>
                <th className="pb-2">Capability</th>
              </tr>
            </thead>
            <tbody>
              {detailItems.length === 0 && (
                <tr><td colSpan={8} className="py-8 text-center text-muted text-xs">
                  Nenhum registro neste horario.
                </td></tr>
              )}
              {detailItems.map((item: any) => (
                <tr key={item.id} className="border-t border-border">
                  <td className="py-2 text-xs text-slate-400">
                    {new Date(item.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="py-2 text-xs">{appNames[item.app_id] || item.app_id?.slice(0, 8) || '-'}</td>
                  <td className="py-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent/20 text-accent-light">
                      {PURPOSE_LABELS[item.purpose] || item.purpose || '-'}
                    </span>
                  </td>
                  <td className="py-2 text-xs text-slate-400 font-mono">{item.model || '-'}</td>
                  <td className="py-2 text-xs text-right text-cyan-400 font-mono">{item.tokens_in?.toLocaleString()}</td>
                  <td className="py-2 text-xs text-right text-violet-400 font-mono">{item.tokens_out?.toLocaleString()}</td>
                  <td className="py-2 text-xs text-right font-semibold font-mono">{item.total_tokens?.toLocaleString()}</td>
                  <td className="py-2 text-xs text-slate-400">{item.capability_key || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
