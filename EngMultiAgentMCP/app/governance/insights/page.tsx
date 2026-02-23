'use client';

import { useMemo } from 'react';
import { useQuery } from '@/hooks/use-query';
import { fetchCapabilityExecutions, fetchPlans } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { HowItWorksInsights } from '@/components/how-it-works-content';

export default function InsightsPage() {
  const plansQ = useQuery({ queryKey: ['plansList'], queryFn: fetchPlans });
  const execQ = useQuery({ queryKey: ['capabilityExecutions'], queryFn: fetchCapabilityExecutions });

  const insights = useMemo(() => {
    const plans = plansQ.data?.items || [];
    const executions = execQ.data?.items || [];
    const failed = plans.filter((p: any) => p.status === 'failed').length;
    const retryable = executions.filter((e: any) => ['failed', 'timeout'].includes(String(e.status || '').toLowerCase())).length;

    return [
      { title: 'Failure Spike', text: failed > 3 ? `Falhas elevadas (${failed}) nas ultimas execucoes` : 'Sem spike relevante detectado' },
      { title: 'Retry Pressure', text: retryable > 2 ? `${retryable} execucoes com potencial de retry` : 'Taxa de retry controlada' },
      { title: 'Duration Drift', text: 'Monitorar intents com aumento de latencia media' }
    ];
  }, [plansQ.data, execQ.data]);

  return (
    <section className="space-y-5">
      <PageHeader title="Insights" description="Deteccoes rule-based para governanca operacional" actions={<HowItWorksInsights />} />
      <div className="grid gap-4 md:grid-cols-3">
        {insights.map((item) => (
          <div key={item.title} className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
            <h3 className="text-lg font-semibold">{item.title}</h3>
            <p className="mt-2 text-sm text-muted">{item.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
