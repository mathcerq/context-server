'use client';

import { Brain, MessageSquare, Zap, MapPin } from 'lucide-react';

interface SessionSummaryProps {
  summary: {
    turnCount: number;
    conversationSummary: string | null;
    currentStage: string | null;
    currentStageName: string | null;
    stagesVisited: number;
    lastCapabilities: { capabilityKey: string; status: string; durationMs: number | null }[];
    learnedFacts: Record<string, unknown>;
    preferences: Record<string, unknown>;
  } | null;
}

export function SessionSummaryCard({ summary }: SessionSummaryProps) {
  if (!summary) {
    return (
      <div className="rounded-xl bg-surface border border-border p-3">
        <p className="text-[10px] text-muted text-center">Aguardando interacao...</p>
      </div>
    );
  }

  const factCount = Object.keys(summary.learnedFacts || {}).length;
  const prefCount = Object.keys(summary.preferences || {}).length;

  return (
    <div className="rounded-xl bg-surface border border-border p-3 space-y-2.5">
      {/* Conversation stats */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <MessageSquare size={11} className="text-accent" />
          <span className="text-[10px] text-muted">{summary.turnCount} turnos</span>
        </div>
        {summary.stagesVisited > 0 && (
          <div className="flex items-center gap-1.5">
            <MapPin size={11} className="text-indigo-400" />
            <span className="text-[10px] text-muted">{summary.stagesVisited} estagios</span>
          </div>
        )}
        {factCount + prefCount > 0 && (
          <div className="flex items-center gap-1.5">
            <Brain size={11} className="text-violet-400" />
            <span className="text-[10px] text-muted">{factCount + prefCount} memorias</span>
          </div>
        )}
      </div>

      {/* Conversation summary */}
      {summary.conversationSummary && (
        <p className="text-[11px] text-slate-300 leading-relaxed border-l-2 border-accent/30 pl-2">
          {summary.conversationSummary}
        </p>
      )}

      {/* Last capabilities */}
      {summary.lastCapabilities.length > 0 && (
        <div className="space-y-1">
          <span className="text-[9px] font-semibold uppercase tracking-wide text-muted">Ultimas Capabilities</span>
          <div className="flex flex-wrap gap-1">
            {summary.lastCapabilities.map((cap, i) => (
              <span
                key={i}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                  cap.status === 'SUCCEEDED'
                    ? 'bg-emerald-900/40 text-emerald-400'
                    : 'bg-rose-900/40 text-rose-400'
                }`}
              >
                <Zap size={8} />
                {cap.capabilityKey}
                {cap.durationMs && <span className="text-[8px] opacity-60">{cap.durationMs}ms</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Current stage */}
      {summary.currentStage && (
        <div className="flex items-center gap-1.5 pt-1 border-t border-border">
          <MapPin size={10} className="text-accent" />
          <span className="text-[10px] text-muted">Estagio:</span>
          <span className="text-[10px] font-semibold text-accent-light">
            {summary.currentStageName || summary.currentStage}
          </span>
        </div>
      )}
    </div>
  );
}
