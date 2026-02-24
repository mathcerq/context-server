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
  return <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${color}`}>{action}</span>;
}

function FieldDiff({ before, after }: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }) {
  if (!before && !after) return null;

  const SKIP = new Set(['updated_at', 'created_at', 'embedding', 'original_content', 'chunk_content']);
  const allKeys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  const changed = Array.from(allKeys).filter(k => {
    if (SKIP.has(k)) return false;
    return JSON.stringify((before as any)?.[k]) !== JSON.stringify((after as any)?.[k]);
  });

  if (changed.length === 0) return <p className="text-[10px] text-muted italic">Sem alteracoes visiveis</p>;

  return (
    <table className="w-full text-[11px] mt-2">
      <thead>
        <tr className="text-left text-muted">
          <th className="py-0.5 pr-3 font-medium">Campo</th>
          {before && <th className="py-0.5 pr-3 font-medium text-rose-400">Antes</th>}
          {after && <th className="py-0.5 font-medium text-emerald-400">Depois</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-border/50">
        {changed.map(key => (
          <tr key={key}>
            <td className="py-0.5 pr-3 font-mono text-slate-400">{key}</td>
            {before && <td className="py-0.5 pr-3 font-mono text-rose-300/70 max-w-[200px] truncate">{JSON.stringify((before as any)[key]) ?? '—'}</td>}
            {after && <td className="py-0.5 font-mono text-emerald-300/70 max-w-[200px] truncate">{JSON.stringify((after as any)[key]) ?? '—'}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function AuditLogPage() {
  const [sourceFilter, setSourceFilter] = useState<AuditSource | ''>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['auditLog'],
    queryFn: () => fetchAllAuditEvents(),
  });

  const mutations = useMemo(() => {
    const events: UnifiedAuditEvent[] = query.data || [];
    let filtered = events.filter(e => e.isMutation);
    if (sourceFilter) filtered = filtered.filter(e => e.source === sourceFilter);
    return filtered;
  }, [query.data, sourceFilter]);

  // Group by date
  const grouped = useMemo(() => {
    const groups: Record<string, UnifiedAuditEvent[]> = {};
    for (const ev of mutations) {
      const day = new Date(ev.timestamp).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
      if (!groups[day]) groups[day] = [];
      groups[day].push(ev);
    }
    return Object.entries(groups);
  }, [mutations]);

  return (
    <section className="space-y-5">
      <PageHeader title="Log de Auditoria" description="Registro de todas as alteracoes feitas no sistema" />

      {/* Filters */}
      <div className="card p-4 flex items-center gap-3">
        <span className="text-xs font-semibold bg-accent/20 text-accent-light px-2 py-1 rounded-full">
          {mutations.length} mutacao(es)
        </span>
        <select value={sourceFilter} onChange={e => setSourceFilter(e.target.value as AuditSource | '')}
          className="rounded-md px-2 py-1.5 bg-surface-hover text-slate-100 border border-slate-600/40 text-xs focus:outline-none">
          <option value="">Todos Servicos</option>
          <option value="capability">Capability</option>
          <option value="resource">Resource</option>
          <option value="journey">Journey</option>
          <option value="ui-component">UI Component</option>
          <option value="knowledge-base">Knowledge Base</option>
        </select>
      </div>

      {/* Content */}
      {query.isLoading ? (
        <div className="card p-6 text-center text-muted text-sm">Carregando...</div>
      ) : query.isError ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">Erro ao carregar log de auditoria.</div>
      ) : grouped.length === 0 ? (
        <div className="card p-6 text-center text-muted text-sm">Nenhuma alteracao registrada.</div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([day, events]) => (
            <div key={day}>
              <h3 className="text-xs font-semibold text-muted uppercase tracking-wide mb-3 px-1">{day}</h3>
              <div className="space-y-2">
                {events.map(ev => {
                  const isExpanded = expandedId === ev.id;
                  const hasDiff = ev.beforeJson || ev.afterJson;
                  return (
                    <div key={ev.id} className="card p-4 hover:bg-surface-hover/30 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <ActionBadge action={ev.action} />
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${SOURCE_COLORS[ev.source]}`}>
                            {SOURCE_LABELS[ev.source]}
                          </span>
                          <span className="text-xs text-slate-300">
                            {ev.entityLabel || ev.entityId || '—'}
                            {ev.entityType && <span className="text-muted ml-1">({ev.entityType})</span>}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-muted">{ev.actorId || 'system'}</span>
                          <span className="text-[10px] text-muted">
                            {new Date(ev.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>

                      {hasDiff && (
                        <div className="mt-2">
                          <button onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                            className="text-[10px] px-2 py-0.5 rounded-md bg-slate-600/30 text-slate-400 font-semibold hover:bg-slate-600/50 transition-colors">
                            {isExpanded ? 'Ocultar alteracoes' : 'Ver alteracoes'}
                          </button>
                          {isExpanded && (
                            <div className="mt-2 rounded-lg bg-surface border border-border p-3">
                              <FieldDiff before={ev.beforeJson} after={ev.afterJson} />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
