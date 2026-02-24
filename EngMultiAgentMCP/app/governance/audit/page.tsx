'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@/hooks/use-query';
import { fetchAllAuditEvents, type UnifiedAuditEvent, type AuditSource } from '@/lib/api';
import { PageHeader } from '@/components/page-header';

const SOURCE_COLORS: Record<AuditSource, string> = {
  capability: 'bg-violet-500/20 text-violet-400',
  resource: 'bg-blue-500/20 text-blue-400',
  journey: 'bg-teal-500/20 text-teal-400',
  'ui-component': 'bg-amber-500/20 text-amber-400',
  'knowledge-base': 'bg-cyan-500/20 text-cyan-400',
};

const SOURCE_LABELS: Record<AuditSource, string> = {
  capability: 'Capability',
  resource: 'Resource',
  journey: 'Journey',
  'ui-component': 'UI Component',
  'knowledge-base': 'Knowledge Base',
};

function ActionBadge({ action }: { action: string }) {
  const lower = action.toLowerCase();
  let color = 'bg-slate-500/20 text-slate-400';
  if (lower.includes('create') || lower.includes('register') || lower === 'add_document') color = 'bg-emerald-500/20 text-emerald-400';
  else if (lower.includes('update') || lower.includes('publish') || lower.includes('upsert')) color = 'bg-blue-500/20 text-blue-400';
  else if (lower.includes('delete') || lower.includes('remove') || lower === 'delete_document') color = 'bg-rose-500/20 text-rose-400';
  else if (lower.includes('execute') || lower.includes('run')) color = 'bg-violet-500/20 text-violet-400';
  return <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${color}`}>{action}</span>;
}

function DiffPanel({ before, after }: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }) {
  if (!before && !after) return <p className="text-xs text-muted italic">Sem dados de diff</p>;

  const allKeys = new Set([
    ...Object.keys(before || {}),
    ...Object.keys(after || {}),
  ]);

  const SKIP = new Set(['updated_at', 'created_at', 'embedding', 'original_content', 'chunk_content']);
  const changedKeys = Array.from(allKeys).filter(k => {
    if (SKIP.has(k)) return false;
    const b = JSON.stringify((before as any)?.[k]);
    const a = JSON.stringify((after as any)?.[k]);
    return b !== a;
  });

  if (changedKeys.length === 0 && before && after) return <p className="text-xs text-muted italic">Nenhuma alteracao detectada nos campos visiveis</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-muted uppercase tracking-wide">
            <th className="py-1.5 pr-4">Campo</th>
            {before && <th className="py-1.5 pr-4 text-rose-400">Antes</th>}
            {after && <th className="py-1.5 text-emerald-400">Depois</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {changedKeys.map(key => (
            <tr key={key}>
              <td className="py-1.5 pr-4 font-mono text-slate-300">{key}</td>
              {before && (
                <td className="py-1.5 pr-4 font-mono text-rose-300/80 max-w-xs truncate">
                  {JSON.stringify((before as any)[key]) ?? '—'}
                </td>
              )}
              {after && (
                <td className="py-1.5 font-mono text-emerald-300/80 max-w-xs truncate">
                  {JSON.stringify((after as any)[key]) ?? '—'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PAGE_SIZE = 25;

export default function AuditExplorerPage() {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sourceFilter, setSourceFilter] = useState<AuditSource | ''>('');
  const [actionFilter, setActionFilter] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ['auditAll', dateFrom, dateTo],
    queryFn: () => fetchAllAuditEvents({
      from: dateFrom || undefined,
      to: dateTo || undefined,
    }),
  });

  const events: UnifiedAuditEvent[] = query.data || [];

  const filtered = useMemo(() => {
    return events.filter(e => {
      if (sourceFilter && e.source !== sourceFilter) return false;
      if (actionFilter && !e.action.toLowerCase().includes(actionFilter.toLowerCase())) return false;
      if (actorFilter && !e.actorId.toLowerCase().includes(actorFilter.toLowerCase())) return false;
      return true;
    });
  }, [events, sourceFilter, actionFilter, actorFilter]);

  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);

  const sourceCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of events) counts[e.source] = (counts[e.source] || 0) + 1;
    return counts;
  }, [events]);

  return (
    <section className="space-y-5">
      <PageHeader title="Audit Explorer" description="Eventos unificados de todos os servicos da plataforma" />

      {/* Stats */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold bg-accent/20 text-accent-light px-2 py-1 rounded-full">
          {events.length} eventos
        </span>
        {Object.entries(sourceCounts).map(([source, count]) => (
          <button key={source} onClick={() => setSourceFilter(prev => prev === source ? '' : source as AuditSource)}
            className={`text-[10px] px-2 py-1 rounded-full font-semibold transition ${SOURCE_COLORS[source as AuditSource]} ${sourceFilter === source ? 'ring-1 ring-white/30' : 'opacity-70 hover:opacity-100'}`}>
            {SOURCE_LABELS[source as AuditSource]} ({count})
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card p-4 flex items-center gap-3 flex-wrap">
        <select value={sourceFilter} onChange={e => { setSourceFilter(e.target.value as AuditSource | ''); setPage(0); }}
          className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
          <option value="">Todos Servicos</option>
          <option value="capability">Capability</option>
          <option value="resource">Resource</option>
          <option value="journey">Journey</option>
          <option value="ui-component">UI Component</option>
          <option value="knowledge-base">Knowledge Base</option>
        </select>
        <input placeholder="Filtrar acao..." value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(0); }}
          className="rounded-md px-3 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs w-40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
        <input placeholder="Actor..." value={actorFilter} onChange={e => { setActorFilter(e.target.value); setPage(0); }}
          className="rounded-md px-3 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs w-40 focus:outline-none focus:ring-2 focus:ring-accent/60" />
        <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
          className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none" />
        <span className="text-muted text-xs">ate</span>
        <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
          className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none" />
      </div>

      {/* Table */}
      {query.isLoading ? (
        <div className="card p-6 text-center text-muted text-sm">Carregando eventos...</div>
      ) : query.isError ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">Erro ao carregar audit.</div>
      ) : filtered.length === 0 ? (
        <div className="card p-6 text-center text-muted text-sm">Nenhum evento encontrado.</div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Servico</th>
                <th className="px-4 py-3">Acao</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Entidade</th>
                <th className="px-4 py-3 text-right">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paged.map(ev => {
                const isExpanded = expandedId === ev.id;
                const hasDiff = ev.beforeJson || ev.afterJson;
                return (
                  <tr key={ev.id} className="hover:bg-surface-hover/50 transition-colors align-top">
                    <td className="px-4 py-3 text-muted text-xs whitespace-nowrap">
                      {new Date(ev.timestamp).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${SOURCE_COLORS[ev.source]}`}>
                        {SOURCE_LABELS[ev.source]}
                      </span>
                    </td>
                    <td className="px-4 py-3"><ActionBadge action={ev.action} /></td>
                    <td className="px-4 py-3 text-xs text-slate-300">{ev.actorId || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-slate-300">{ev.entityLabel || ev.entityId || '—'}</span>
                      {ev.entityType && <span className="text-[10px] text-muted ml-1">({ev.entityType})</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {hasDiff ? (
                        <button onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-slate-600/30 text-slate-300 font-semibold hover:bg-slate-600/50 transition-colors">
                          {isExpanded ? 'Fechar' : 'Ver Diff'}
                        </button>
                      ) : (
                        <span className="text-[10px] text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Expanded diff panels */}
          {paged.filter(ev => expandedId === ev.id).map(ev => (
            <div key={`diff-${ev.id}`} className="border-t border-border bg-surface p-4">
              <DiffPanel before={ev.beforeJson} after={ev.afterJson} />
            </div>
          ))}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="border-t border-border p-3 flex items-center justify-between">
              <span className="text-xs text-muted">{filtered.length} evento(s) — pagina {page + 1} de {totalPages}</span>
              <div className="flex gap-1">
                <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
                  className="px-3 py-1 rounded-md bg-surface-hover text-slate-300 text-xs font-semibold disabled:opacity-30 hover:bg-surface-raised/80 border border-border transition-colors">
                  Anterior
                </button>
                <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                  className="px-3 py-1 rounded-md bg-surface-hover text-slate-300 text-xs font-semibold disabled:opacity-30 hover:bg-surface-raised/80 border border-border transition-colors">
                  Proximo
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
