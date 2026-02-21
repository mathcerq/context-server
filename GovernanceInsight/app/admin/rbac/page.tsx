import { PageHeader } from '@/components/page-header';
import { APP_KEYS } from '@/lib/auth/types';

export default function RbacPage() {
  return (
    <section className="space-y-5">
      <PageHeader title="Roles & Permissions" description="Perfis por aplicação (MVP)" />
      <div className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft text-sm">
        <p className="mb-3 text-muted">Modelo atual: permissões por app com escopos `READ`, `WRITE`, `ADMIN`.</p>
        <div className="space-y-2">
          {APP_KEYS.map((app) => (
            <div key={app} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <span>{app}</span>
              <span className="text-xs text-muted">READ / WRITE / ADMIN</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
