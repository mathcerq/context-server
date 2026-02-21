'use client';

import { PageHeader } from '@/components/page-header';
import { ExternalLink } from 'lucide-react';

function useBaseHost() {
  if (typeof window === 'undefined') return 'localhost';
  return window.location.hostname;
}

const frontends = [
  {
    name: 'Governance Console',
    description: 'Governanca, auditoria, dashboard e administracao.',
    port: 4400,
    path: '/dashboard'
  },
  {
    name: 'Buddy Agent UI',
    description: 'Tela do operador para atendimento com contexto em tempo real.',
    port: 3100,
    path: '/call'
  },
  {
    name: 'Journey Designer',
    description: 'Design e simulacao de jornadas.',
    port: 3400,
    path: '/journeys'
  },
  {
    name: 'Orchestrator Web',
    description: 'Monitoramento e operacao de execution plans.',
    port: 3200,
    path: '/plans'
  }
];

const services = [
  { name: 'MCP BFF', port: 5000, path: '/health' },
  { name: 'Context Server', port: 4600, path: '/health' },
  { name: 'Capability Registry', port: 4200, path: '/health' },
  { name: 'Journey Definition Engine', port: 4400, path: '/health' },
  { name: 'Orchestrator API', port: 4300, path: '/health' },
  { name: 'Resource Registry API', port: 4500, path: '/health' }
];

export default function AppsHubPage() {
  const host = useBaseHost();

  return (
    <section className="space-y-5">
      <PageHeader title="Apps Hub" description="Menu geral com acesso rapido a todas as aplicacoes da plataforma Buddy." />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {frontends.map((app) => {
          const url = `http://${host}:${app.port}${app.path}`;
          return (
            <a
              key={app.name}
              href={url}
              target="_blank"
              rel="noreferrer"
              className="rounded-2xl border border-border bg-surface-raised p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg font-semibold text-foreground">{app.name}</h3>
                <ExternalLink size={16} className="mt-1 text-muted" />
              </div>
              <p className="mt-2 text-sm text-muted">{app.description}</p>
              <p className="mt-3 text-xs text-accent-light">{url}</p>
            </a>
          );
        })}
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-5 shadow-soft">
        <h3 className="text-lg font-semibold text-foreground">Service Shortcuts</h3>
        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {services.map((service) => {
            const url = `http://${host}:${service.port}${service.path}`;
            return (
              <a
                key={service.name}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-border px-3 py-2 text-sm text-foreground transition hover:bg-surface"
              >
                <span className="font-medium">{service.name}</span>
                <span className="ml-2 text-xs text-muted">{url}</span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}
