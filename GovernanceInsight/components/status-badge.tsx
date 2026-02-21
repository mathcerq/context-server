const map: Record<string, string> = {
  SUCCESS: 'bg-emerald-100 text-emerald-700',
  SUCCEEDED: 'bg-emerald-100 text-emerald-700',
  FAILED: 'bg-rose-100 text-rose-700',
  RUNNING: 'bg-accent/15 text-accent-light',
  PENDING: 'bg-surface-hover text-slate-300',
  RETRYING: 'bg-amber-100 text-amber-400',
  CANCELLED: 'bg-slate-200 text-slate-800',
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  DRAFT: 'bg-amber-100 text-amber-400',
  DEPRECATED: 'bg-slate-200 text-slate-800'
};

export function StatusBadge({ value }: { value: string }) {
  const key = String(value || '').toUpperCase();
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${map[key] || 'bg-surface-hover text-slate-300'}`}>{value}</span>;
}
