'use client';

import { AlertTriangle, ShieldAlert, TrendingDown, Info } from 'lucide-react';

export interface MemoryFlag {
  key: string;
  label: string;
  severity: string;
  detail: Record<string, unknown>;
  createdAt: string | null;
}

interface MemoryFlagsBannerProps {
  flags: MemoryFlag[];
}

const severityConfig: Record<string, { bg: string; border: string; text: string; icon: React.ElementType }> = {
  HIGH: { bg: 'bg-rose-500/10', border: 'border-rose-500/30', text: 'text-rose-300', icon: ShieldAlert },
  MEDIUM: { bg: 'bg-amber-500/10', border: 'border-amber-500/30', text: 'text-amber-300', icon: AlertTriangle },
  LOW: { bg: 'bg-cyan-500/10', border: 'border-cyan-500/30', text: 'text-cyan-300', icon: Info },
};

export function MemoryFlagsBanner({ flags }: MemoryFlagsBannerProps) {
  if (!flags || flags.length === 0) return null;

  // Sort HIGH first
  const sorted = [...flags].sort((a, b) => {
    const order: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    return (order[a.severity] ?? 3) - (order[b.severity] ?? 3);
  });

  const highCount = sorted.filter(f => f.severity === 'HIGH').length;

  return (
    <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border ${
      highCount > 0 ? 'bg-rose-500/10 border-rose-500/25' : 'bg-amber-500/10 border-amber-500/25'
    }`}>
      {highCount > 0 ? (
        <ShieldAlert size={14} className="text-rose-400 shrink-0" />
      ) : (
        <AlertTriangle size={14} className="text-amber-400 shrink-0" />
      )}
      <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
        {sorted.map((flag) => {
          const cfg = severityConfig[flag.severity] || severityConfig.LOW;
          return (
            <span
              key={flag.key}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide border ${cfg.bg} ${cfg.border} ${cfg.text}`}
              title={JSON.stringify(flag.detail, null, 2)}
            >
              {flag.label}
            </span>
          );
        })}
      </div>
      <span className="text-[10px] text-muted shrink-0">
        {flags.length} alerta{flags.length !== 1 ? 's' : ''}
      </span>
    </div>
  );
}
