import { PageHeader } from '@/components/page-header';

export default function TenantsPage() {
  return (
    <section className="space-y-5">
      <PageHeader title="Tenants" description="MVP mock para futura isolacao multi-tenant" />
      <div className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft text-sm text-muted">No tenant management in MVP.</div>
    </section>
  );
}
