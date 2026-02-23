'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { HowItWorksDashboard } from '@/components/how-it-works-content';
import { useQuery } from '@/hooks/use-query';
import { fetchAssistants, fetchTools, fetchCapabilities, fetchJourneys, fetchMcpApps, fetchUIComponents } from '@/lib/api';
import { SERVICES } from '@/lib/api-catalog';

/* ─── KPI card config ─────────────────────────────────────────────────────── */

interface KpiDef {
  key: string;
  label: string;
  icon: string;
  color: string;
  href: string;
}

const KPI_CARDS: KpiDef[] = [
  { key: 'assistants', label: 'Assistants', icon: '🤖', color: 'from-violet-500/20 to-violet-500/5', href: '/tech/assistants' },
  { key: 'journeys', label: 'Journeys', icon: '🗺️', color: 'from-blue-500/20 to-blue-500/5', href: '/studio/journeys' },
  { key: 'tools', label: 'MCP Tools', icon: '🔧', color: 'from-amber-500/20 to-amber-500/5', href: '/tech/tools' },
  { key: 'apps', label: 'MCP Apps', icon: '📱', color: 'from-green-500/20 to-green-500/5', href: '/studio/mcp-apps' },
  { key: 'uicomponents', label: 'UI Components', icon: '🧩', color: 'from-pink-500/20 to-pink-500/5', href: '/studio/ui-components' },
  { key: 'capabilities', label: 'Capabilities', icon: '⚡', color: 'from-cyan-500/20 to-cyan-500/5', href: '/tech/capabilities' },
  { key: 'apis', label: 'API Catalog', icon: '🌐', color: 'from-orange-500/20 to-orange-500/5', href: '/tech/apis' },
];

/* ─── helpers ─────────────────────────────────────────────────────────────── */

function extractCount(data: unknown): number {
  if (!data) return 0;
  if (Array.isArray(data)) return data.length;
  if (typeof data === 'object' && data !== null) {
    const d = data as Record<string, unknown>;
    if (Array.isArray(d.items)) return d.items.length;
    if (Array.isArray(d.rows)) return d.rows.length;
    if (typeof d.total === 'number') return d.total;
  }
  return 0;
}

function extractActive(data: unknown): number | null {
  if (!data) return null;
  let items: unknown[] = [];
  if (Array.isArray(data)) items = data;
  else if (typeof data === 'object' && data !== null) {
    const d = data as Record<string, unknown>;
    if (Array.isArray(d.items)) items = d.items;
    else if (Array.isArray(d.rows)) items = d.rows;
  }
  if (items.length === 0) return null;
  const active = items.filter((i: any) => i.status === 'ACTIVE' || i.status === 'active').length;
  return active;
}

/* ─── Connectivity Diagram ────────────────────────────────────────────────── */

interface DiagramNode {
  label: string;
  icon: string;
  href: string;
  count: number;
}

function ConnectivityDiagram({ counts }: { counts: Record<string, number> }) {
  const nodes: Record<string, DiagramNode> = {
    apis: { label: 'API Catalog', icon: '🌐', href: '/tech/apis', count: counts.apis },
    tools: { label: 'MCP Tools', icon: '🔧', href: '/tech/tools', count: counts.tools },
    capabilities: { label: 'Capabilities', icon: '⚡', href: '/tech/capabilities', count: counts.capabilities },
    uicomponents: { label: 'UI Components', icon: '🧩', href: '/studio/ui-components', count: counts.uicomponents },
    journeys: { label: 'Journeys', icon: '🗺️', href: '/studio/journeys', count: counts.journeys },
    apps: { label: 'MCP Apps', icon: '📱', href: '/studio/mcp-apps', count: counts.apps },
    assistants: { label: 'Assistants', icon: '🤖', href: '/tech/assistants', count: counts.assistants },
  };

  const Node = ({ node }: { node: DiagramNode }) => (
    <Link
      href={node.href}
      className="group flex flex-col items-center gap-1 rounded-xl border border-border bg-surface-raised px-4 py-3 shadow-soft transition-all hover:border-accent hover:shadow-md"
    >
      <span className="text-2xl">{node.icon}</span>
      <span className="text-xs font-medium text-foreground group-hover:text-accent">{node.label}</span>
      <span className="text-lg font-bold text-foreground">{node.count}</span>
    </Link>
  );

  const Arrow = ({ direction = 'right' }: { direction?: 'right' | 'down' }) => (
    <div className={`flex items-center justify-center ${direction === 'down' ? 'py-1' : 'px-1'}`}>
      {direction === 'right' ? (
        <svg width="32" height="16" viewBox="0 0 32 16" className="text-muted">
          <line x1="0" y1="8" x2="24" y2="8" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
          <polygon points="24,3 32,8 24,13" fill="currentColor" />
        </svg>
      ) : (
        <svg width="16" height="28" viewBox="0 0 16 28" className="text-muted">
          <line x1="8" y1="0" x2="8" y2="20" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
          <polygon points="3,20 8,28 13,20" fill="currentColor" />
        </svg>
      )}
    </div>
  );

  return (
    <div className="rounded-2xl border border-border bg-surface-raised p-6 shadow-soft">
      <h3 className="mb-5 text-lg font-semibold text-foreground">Conectividade da Plataforma</h3>

      {/* Desktop layout */}
      <div className="hidden lg:block">
        {/* Row 1: APIs → Tools → Capabilities */}
        <div className="flex items-center justify-center gap-0">
          <Node node={nodes.apis} />
          <Arrow />
          <Node node={nodes.tools} />
          <Arrow />
          <Node node={nodes.capabilities} />
        </div>

        {/* Down arrow from Capabilities */}
        <div className="flex justify-center" style={{ marginLeft: '256px' }}>
          <Arrow direction="down" />
        </div>

        {/* Row 2: UI Components → Journeys → MCP Apps → Assistants */}
        <div className="flex items-center justify-center gap-0">
          <Node node={nodes.uicomponents} />
          <Arrow />
          <Node node={nodes.journeys} />
          <Arrow />
          <Node node={nodes.apps} />
          <Arrow />
          <Node node={nodes.assistants} />
        </div>
      </div>

      {/* Mobile layout — vertical flow */}
      <div className="flex flex-col items-center gap-1 lg:hidden">
        <Node node={nodes.apis} />
        <Arrow direction="down" />
        <Node node={nodes.tools} />
        <Arrow direction="down" />
        <Node node={nodes.capabilities} />
        <Arrow direction="down" />
        <Node node={nodes.journeys} />
        <Arrow direction="down" />
        <Node node={nodes.apps} />
        <Arrow direction="down" />
        <Node node={nodes.assistants} />
        <div className="mt-2">
          <Node node={nodes.uicomponents} />
        </div>
      </div>
    </div>
  );
}

/* ─── Dashboard Page ──────────────────────────────────────────────────────── */

export default function DashboardPage() {
  const { data: assistants } = useQuery({ queryKey: ['dashboard-assistants'], queryFn: () => fetchAssistants() });
  const { data: journeys } = useQuery({ queryKey: ['dashboard-journeys'], queryFn: () => fetchJourneys() });
  const { data: tools } = useQuery({ queryKey: ['dashboard-tools'], queryFn: () => fetchTools() });
  const { data: apps } = useQuery({ queryKey: ['dashboard-apps'], queryFn: () => fetchMcpApps() });
  const { data: uicomponents } = useQuery({ queryKey: ['dashboard-uicomponents'], queryFn: () => fetchUIComponents() });
  const { data: capabilities } = useQuery({ queryKey: ['dashboard-capabilities'], queryFn: () => fetchCapabilities() });

  const counts: Record<string, number> = {
    assistants: extractCount(assistants),
    journeys: extractCount(journeys),
    tools: extractCount(tools),
    apps: extractCount(apps),
    uicomponents: extractCount(uicomponents),
    capabilities: extractCount(capabilities),
    apis: SERVICES.length,
  };

  const actives: Record<string, number | null> = {
    tools: extractActive(tools),
    capabilities: extractActive(capabilities),
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Visao geral da plataforma" actions={<HowItWorksDashboard />} />

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {KPI_CARDS.map((card) => (
          <Link
            key={card.key}
            href={card.href}
            className="group relative overflow-hidden rounded-2xl border border-border bg-surface-raised p-5 shadow-soft transition-all hover:border-accent hover:shadow-md"
          >
            {/* gradient bg */}
            <div className={`absolute inset-0 bg-gradient-to-br ${card.color} pointer-events-none`} />

            <div className="relative flex items-start justify-between">
              <div>
                <span className="text-3xl">{card.icon}</span>
                <p className="mt-2 text-sm font-medium text-muted">{card.label}</p>
                <p className="mt-1 text-3xl font-bold text-foreground">{counts[card.key]}</p>
                {actives[card.key] != null && (
                  <p className="mt-0.5 text-xs text-muted">
                    {actives[card.key]} ativos
                  </p>
                )}
              </div>
              <svg
                className="h-5 w-5 text-muted transition-transform group-hover:translate-x-1 group-hover:text-accent"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </Link>
        ))}
      </div>

      {/* Connectivity Diagram */}
      <ConnectivityDiagram counts={counts} />
    </div>
  );
}
