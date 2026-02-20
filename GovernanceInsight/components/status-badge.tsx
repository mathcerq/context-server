const map: Record<string, string> = {
  SUCCESS: 'bg-emerald-100 text-emerald-700',
  SUCCEEDED: 'bg-emerald-100 text-emerald-700',
  FAILED: 'bg-rose-100 text-rose-700',
  RUNNING: 'bg-sky-100 text-sky-700',
  PENDING: 'bg-slate-100 text-slate-700',
  RETRYING: 'bg-amber-100 text-amber-700',
  CANCELLED: 'bg-slate-200 text-slate-800',
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  DRAFT: 'bg-amber-100 text-amber-700',
  DEPRECATED: 'bg-slate-200 text-slate-800'
};

export function StatusBadge({ value }: { value: string }) {
  const key = String(value || '').toUpperCase();
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${map[key] || 'bg-slate-100 text-slate-700'}`}>{value}</span>;
}
