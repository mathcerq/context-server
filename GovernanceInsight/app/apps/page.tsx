import { PageHeader } from '@/components/page-header';
import { ExternalLink } from 'lucide-react';

const frontends = [
  {
    name: 'Governance Console',
    description: 'Governanca, auditoria, dashboard e administracao.',
    url: 'http://localhost:3100/dashboard'
  },
  {
    name: 'Buddy Agent UI',
    description: 'Tela do operador para atendimento com contexto em tempo real.',
    url: 'http://localhost:3300/call'
  },
  {
    name: 'Journey Designer',
    description: 'Design e simulacao de jornadas.',
    url: 'http://localhost:3000/journeys'
  },
  {
    name: 'Orchestrator Web',
    description: 'Monitoramento e operacao de execution plans.',
    url: 'http://localhost:3200/plans'
  }
];

const services = [
  { name: 'MCP BFF', url: 'http://localhost:5000/health' },
  { name: 'Context Server', url: 'http://localhost:4000/health' },
  { name: 'Capability Registry', url: 'http://localhost:4200/health' },
  { name: 'Journey Definition Engine', url: 'http://localhost:4400/health' },
  { name: 'Orchestrator API', url: 'http://localhost:4300/health' },
  { name: 'Resource Registry API', url: 'http://localhost:4500/health' }
];

export default function AppsHubPage() {
  return (
    <section className="space-y-5">
      <PageHeader title="Apps Hub" description="Menu geral com acesso rapido a todas as aplicacoes da plataforma Buddy." />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {frontends.map((app) => (
          <a
            key={app.name}
            href={app.url}
            target="_blank"
            rel="noreferrer"
            className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-semibold text-foreground">{app.name}</h3>
              <ExternalLink size={16} className="mt-1 text-muted" />
            </div>
            <p className="mt-2 text-sm text-muted">{app.description}</p>
            <p className="mt-3 text-xs text-accent-light">{app.url}</p>
          </a>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-5 shadow-soft">
        <h3 className="text-lg font-semibold text-foreground">Service Shortcuts</h3>
        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {services.map((service) => (
            <a
              key={service.name}
              href={service.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-border px-3 py-2 text-sm text-foreground transition hover:bg-surface"
            >
              <span className="font-medium">{service.name}</span>
              <span className="ml-2 text-xs text-muted">{service.url}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
