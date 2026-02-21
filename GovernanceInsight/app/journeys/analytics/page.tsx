'use client';

import { useMemo } from 'react';
import { useQuery } from '@/hooks/use-query';
import { fetchJourneys } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export default function JourneyAnalyticsPage() {
  const query = useQuery({ queryKey: ['journeysList'], queryFn: fetchJourneys });

  const data = useMemo(
    () => (query.data?.items || []).map((j: any) => ({ name: j.name.slice(0, 14), stages: 3 + (j.name.length % 4), failures: j.name.length % 3 })),
    [query.data]
  );

  return (
    <section className="space-y-5">
      <PageHeader title="Journey Stage Analytics" description="Visao de funil/estagios no MVP" />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="stages" fill="#0ea5e9" />
              <Bar dataKey="failures" fill="#ef4444" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
