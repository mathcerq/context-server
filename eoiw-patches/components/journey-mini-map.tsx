'use client';

import { CheckCircle2, Circle, ArrowRight } from 'lucide-react';

interface JourneyStage {
  stageKey: string;
  stageName: string;
  stageType: string;
  capabilities: { capabilityKey: string; status: string }[];
  timestamp: string;
}

interface JourneyMiniMapProps {
  journeyPath: JourneyStage[];
  currentStage: string | null;
}

const stageTypeColors: Record<string, string> = {
  TRIAGE: 'border-violet-500 bg-violet-500/20',
  RESOLUTION: 'border-emerald-500 bg-emerald-500/20',
  CLOSURE: 'border-cyan-500 bg-cyan-500/20',
  ESCALATION: 'border-rose-500 bg-rose-500/20',
};

export function JourneyMiniMap({ journeyPath, currentStage }: JourneyMiniMapProps) {
  if (!journeyPath || journeyPath.length === 0) {
    return (
      <div className="rounded-xl bg-surface border border-border p-3">
        <p className="text-[10px] text-muted text-center">Nenhuma jornada ativa.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-surface border border-border p-3">
      <span className="text-[9px] font-semibold uppercase tracking-wide text-muted">Progresso da Jornada</span>
      <div className="flex items-center gap-1 mt-2 overflow-x-auto pb-1">
        {journeyPath.map((stage, i) => {
          const isCurrent = stage.stageKey === currentStage;
          const colorClass = stageTypeColors[stage.stageType] || 'border-slate-500 bg-slate-500/20';
          return (
            <div key={stage.stageKey + i} className="flex items-center gap-1 shrink-0">
              {i > 0 && <ArrowRight size={10} className="text-slate-600" />}
              <div
                className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] ${
                  isCurrent
                    ? `${colorClass} ring-1 ring-accent/50`
                    : 'border-border bg-surface-hover'
                }`}
                title={`${stage.stageName} (${stage.stageType})\n${stage.capabilities.length} capabilities`}
              >
                {isCurrent ? (
                  <Circle size={8} className="text-accent fill-accent" />
                ) : (
                  <CheckCircle2 size={8} className="text-emerald-500" />
                )}
                <span className={`font-semibold ${isCurrent ? 'text-white' : 'text-slate-400'}`}>
                  {stage.stageName || stage.stageKey}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
