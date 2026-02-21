'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AppWindow,
  LayoutDashboard,
  Sparkles,
  Workflow,
  Search,
  Blocks,
  PlayCircle,
  Route,
  BarChart3,
  ShieldCheck,
  Gavel,
  Building2,
  KeyRound,
  Users,
  Settings,
  Database,
  Link2
} from 'lucide-react';

const sections = [
  {
    title: 'Plataforma',
    items: [{ label: 'Apps Hub', route: '/apps', icon: AppWindow }]
  },
  {
    title: 'Visao Geral',
    items: [
      { label: 'Dashboard', route: '/dashboard', icon: LayoutDashboard },
      { label: 'Insights', route: '/insights', icon: Sparkles }
    ]
  },
  {
    title: 'Execucao',
    items: [
      { label: 'Execution Plans', route: '/execution/plans', icon: Workflow },
      { label: 'Trace Explorer', route: '/execution/traces', icon: Search }
    ]
  },
  {
    title: 'Capabilities',
    items: [
      { label: 'Catalog', route: '/capabilities/catalog', icon: Blocks },
      { label: 'Executions', route: '/capabilities/executions', icon: PlayCircle }
    ]
  },
  {
    title: 'Journeys',
    items: [
      { label: 'Journeys', route: '/journeys', icon: Route },
      { label: 'Stage Analytics', route: '/journeys/analytics', icon: BarChart3 }
    ]
  },
  {
    title: 'Governanca',
    items: [
      { label: 'Audit Explorer', route: '/governance/audit', icon: ShieldCheck },
      { label: 'Policies', route: '/governance/policies', icon: Gavel }
    ]
  },
  {
    title: 'Admin',
    items: [
      { label: 'Tenants', route: '/admin/tenants', icon: Building2 },
      { label: 'Roles & Permissions', route: '/admin/rbac', icon: KeyRound },
      { label: 'Users', route: '/admin/users', icon: Users },
      { label: 'Resources', route: '/admin/resources', icon: Database },
      { label: 'Bindings', route: '/admin/bindings', icon: Link2 },
      { label: 'Settings', route: '/admin/settings', icon: Settings }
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
        <h1 className="mt-2 text-2xl font-bold">Governance Console</h1>
      </div>
      <div className="space-y-4">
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
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${active ? 'bg-accent text-white shadow-glow' : 'text-muted hover:bg-surface-hover hover:text-white'}`}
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
