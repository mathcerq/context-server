import { PageHeader } from '@/components/page-header';

export default function SettingsPage() {
  return (
    <section className="space-y-5">
      <PageHeader title="Settings" description="Preferencias de ambiente e UX" />
      <div className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft text-sm text-muted">Use o topbar para trocar role/tenant/env no MVP.</div>
    </section>
  );
}
