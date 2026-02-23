'use client';

import { PageHeader } from '@/components/page-header';
import { HowItWorksTraces } from '@/components/how-it-works-content';

export default function TraceExplorerPage() {
  return (
    <section className="space-y-5">
      <PageHeader title="Trace Explorer" description="Busca por planId, intent, customerRef ou capabilityKey" actions={<HowItWorksTraces />} />
      <div className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft text-sm text-muted">
        MVP: use a tabela de Execution Plans para drill-down. Proxima iteracao: correlacao full de traces cross-service.
      </div>
    </section>
  );
}
