'use client';

import { useState, useEffect, useCallback } from 'react';
import { History, Filter, ChevronDown, Zap, MapPin, Brain, MessageSquare, StickyNote } from 'lucide-react';
import { API_PROXY } from '@/lib/api';

interface TimelineEvent {
  id: string;
  type: string;
  actor: string;
  payload: Record<string, unknown>;
  durationMs: number | null;
  ts: string;
}

interface TimelineDrawerProps {
  sessionId: string;
}

const typeConfig: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  'journey.resolved': { icon: MapPin, color: 'text-indigo-400', label: 'Jornada' },
  'journey.resolve_failed': { icon: MapPin, color: 'text-rose-400', label: 'Jornada Falhou' },
  'capability.executed': { icon: Zap, color: 'text-emerald-400', label: 'Capability' },
  'capability.failed': { icon: Zap, color: 'text-rose-400', label: 'Capability Falhou' },
  'llm.intent_classification': { icon: Brain, color: 'text-violet-400', label: 'Classificacao' },
  'agent.note': { icon: StickyNote, color: 'text-amber-400', label: 'Nota' },
};

function getTypeConfig(type: string) {
  if (typeConfig[type]) return typeConfig[type];
  const prefix = type.split('.')[0];
  if (prefix === 'journey') return { icon: MapPin, color: 'text-indigo-400', label: type };
  if (prefix === 'capability') return { icon: Zap, color: 'text-emerald-400', label: type };
  if (prefix === 'llm') return { icon: Brain, color: 'text-violet-400', label: type };
  return { icon: History, color: 'text-slate-400', label: type };
}

function formatTime(ts: string) {
  return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function TimelineDrawer({ sessionId }: TimelineDrawerProps) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<string | null>(null);
  const [showFilter, setShowFilter] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const url = filter
        ? `${API_PROXY}/context/eoiw/sessions/${sessionId}/timeline?limit=100&type=${filter}`
        : `${API_PROXY}/context/eoiw/sessions/${sessionId}/timeline?limit=100`;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setEvents(data.items || []);
      }
    } catch {}
    setLoading(false);
  }, [sessionId, filter]);

  useEffect(() => { load(); }, [load]);

  const filters = [
    { key: null, label: 'Todos' },
    { key: 'journey', label: 'Jornada' },
    { key: 'capability', label: 'Capabilities' },
    { key: 'llm', label: 'LLM' },
    { key: 'agent', label: 'Notas' },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Filter bar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border">
        <div className="flex items-center gap-1">
          {filters.map((f) => (
            <button
              key={f.key ?? 'all'}
              onClick={() => setFilter(f.key)}
              className={`px-2 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide transition ${
                filter === f.key ? 'bg-accent/20 text-accent-light' : 'text-muted hover:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button onClick={load} className="text-[9px] text-accent hover:text-accent-light transition">
          Atualizar
        </button>
      </div>

      {/* Events list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loading && events.length === 0 && (
          <p className="text-[10px] text-muted text-center py-4">Carregando timeline...</p>
        )}
        {!loading && events.length === 0 && (
          <p className="text-[10px] text-muted text-center py-4">Nenhum evento registrado.</p>
        )}
        {events.map((evt) => {
          const cfg = getTypeConfig(evt.type);
          const Icon = cfg.icon;
          return (
            <div key={evt.id} className="flex gap-2 rounded-lg bg-surface px-2.5 py-2 border border-border">
              <Icon size={12} className={`${cfg.color} shrink-0 mt-0.5`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-slate-200 truncate">
                    {evt.type === 'agent.note'
                      ? (evt.payload as any)?.content?.slice(0, 50) || 'Nota do agente'
                      : cfg.label}
                  </span>
                  <span className="text-[9px] text-muted font-mono shrink-0 ml-2">{formatTime(evt.ts)}</span>
                </div>
                {evt.type !== 'agent.note' && evt.payload && (
                  <p className="text-[9px] text-muted truncate mt-0.5">
                    {(evt.payload as any)?.capabilityKey ||
                     (evt.payload as any)?.journeyName ||
                     (evt.payload as any)?.intent ||
                     (evt.payload as any)?.error ||
                     ''}
                  </p>
                )}
                {evt.durationMs && (
                  <span className="text-[8px] text-slate-500">{evt.durationMs}ms</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
