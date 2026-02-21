'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Workflow,
  GitBranch,
  Headset,
  Layers,
  Package,
  Users,
  Shield,
  Cpu,
  Database,
  Globe,
  Wrench,
  Bot,
  BarChart3,
  Lightbulb,
  Play,
  Search,
  FileText,
  Lock,
  UserCheck
} from 'lucide-react';

const sections = [
  {
    title: 'Estúdio',
    items: [
      { label: 'Journeys', route: '/studio/journeys', icon: Workflow },
      { label: 'Orchestration', route: '/studio/orchestration', icon: GitBranch }
    ]
  },
  {
    title: 'Buddy Agent',
    items: [
      { label: 'Call Screen', route: '/agent/call', icon: Headset }
    ]
  },
  {
    title: 'Taxonomy',
    items: [
      { label: 'Clientes', route: '/taxonomy/customers', icon: UserCheck },
      { label: 'Domínios', route: '/taxonomy/domains', icon: Layers },
      { label: 'Produtos', route: '/taxonomy/products', icon: Package },
      { label: 'Usuários', route: '/taxonomy/users', icon: Users },
      { label: 'Perfis', route: '/taxonomy/profiles', icon: Shield }
    ]
  },
  {
    title: 'Tech',
    items: [
      { label: 'Capabilities', route: '/tech/capabilities', icon: Cpu },
      { label: 'Resources', route: '/tech/resources', icon: Database },
      { label: 'API Catalog', route: '/tech/apis', icon: Globe },
      { label: 'MCP Tools', route: '/tech/tools', icon: Wrench },
      { label: 'Assistants', route: '/tech/assistants', icon: Bot }
    ]
  },
  {
    title: 'Governance',
    items: [
      { label: 'Dashboard', route: '/governance/dashboard', icon: BarChart3 },
      { label: 'Insights', route: '/governance/insights', icon: Lightbulb },
      { label: 'Execution Plans', route: '/governance/plans', icon: Play },
      { label: 'Trace Explorer', route: '/governance/traces', icon: Search },
      { label: 'Audit', route: '/governance/audit', icon: FileText },
      { label: 'Policies', route: '/governance/policies', icon: Lock }
    ]
  }
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="min-h-screen w-72 border-r border-border bg-surface-raised p-5">
      <div className="mb-6 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 p-4 text-white shadow-glow">
        <Image src="/eng-logo.png" alt="eng" width={80} height={32} className="mb-3 brightness-0 invert" />
        <p className="text-xs uppercase tracking-[0.2em] text-indigo-200">Buddy Platform</p>
        <h1 className="mt-1 text-xl font-bold">Eng Multi Agent MCP</h1>
      </div>
      <div className="space-y-4 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 200px)' }}>
        {sections.map((section) => (
          <div key={section.title}>
            <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-[0.2em] text-muted">{section.title}</p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.route || pathname.startsWith(`${item.route}/`);
                return (
                  <Link
                    key={item.route}
                    href={item.route}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition ${active ? 'bg-accent text-white shadow-glow' : 'text-muted hover:bg-surface-hover hover:text-white'}`}
                  >
                    <Icon size={16} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}
