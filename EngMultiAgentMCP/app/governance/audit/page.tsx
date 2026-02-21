'use client';

import { useQuery } from '@/hooks/use-query';
import { fetchRegistryAudit } from '@/lib/api';
import { PageHeader } from '@/components/page-header';

export default function AuditExplorerPage() {
  const query = useQuery({ queryKey: ['auditEvents'], queryFn: fetchRegistryAudit });

  if (query.isLoading) return <div className="rounded-2xl border border-border bg-surface-raised p-6">Loading audit...</div>;
  if (query.isError) return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">Failed to load audit events.</div>;

  return (
    <section className="space-y-5">
      <PageHeader title="Audit Explorer" description="Eventos de governanca e execucao" />
      <div className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.2em] text-muted">
            <tr>
              <th className="pb-2">Timestamp</th>
              <th className="pb-2">Action</th>
              <th className="pb-2">Actor</th>
              <th className="pb-2">Entity</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items || []).map((row: any) => (
              <tr key={row.audit_id} className="border-t border-border">
                <td className="py-3">{row.created_at}</td>
                <td className="py-3">{row.action}</td>
                <td className="py-3">{row.actor_id}</td>
                <td className="py-3">{row.entity_type}:{row.entity_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
