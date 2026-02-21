import { PageHeader } from '@/components/page-header';

export default function PolicyBundlesPage() {
  return (
    <section className="space-y-5">
      <PageHeader title="Policies" description="Policy bundles em modo read-only no MVP" />
      <div className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft text-sm text-muted">
        Fonte atual: policies derivadas de capability versions no Registry.
      </div>
    </section>
  );
}
