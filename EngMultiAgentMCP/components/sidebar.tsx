'use client';

import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppContext } from '@/components/app-context';
import {
  Workflow,
  Layers,
  Package,
  Users,
  Shield,
  Cpu,
  Database,
  Globe,
  Wrench,
  Bot,
  FileText,
  Lock,
  UserCheck,
  MessageSquare,
  LayoutTemplate,
  Palette,
  ShieldCheck,
  Server,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  Home,
  Settings,
  Paintbrush,
  BookOpen,
  type LucideIcon
} from 'lucide-react';

interface SectionDef {
  title: string;
  icon: LucideIcon;
  items: { label: string; route: string; icon: LucideIcon }[];
  roles?: string[];
}

const sections: SectionDef[] = [
  {
    title: 'Estúdio',
    icon: Palette,
    items: [
      { label: 'Capabilities', route: '/tech/capabilities', icon: Cpu },
      { label: 'MCP Tools', route: '/tech/tools', icon: Wrench },
      { label: 'UI Components', route: '/studio/ui-components', icon: LayoutTemplate },
      { label: 'Journeys', route: '/studio/journeys', icon: Workflow },
      { label: 'Assistants', route: '/tech/assistants', icon: Bot },
      { label: 'MCP Apps', route: '/studio/mcp-apps', icon: MessageSquare },
      { label: 'Knowledge Bases', route: '/studio/knowledge-bases', icon: BookOpen }
    ]
  },
  {
    title: 'Taxonomy',
    icon: Layers,
    roles: ['admin', 'ops_lead', 'tech_lead'],
    items: [
      { label: 'Clientes', route: '/taxonomy/customers', icon: UserCheck },
      { label: 'Domínios', route: '/taxonomy/domains', icon: Layers },
      { label: 'Produtos', route: '/taxonomy/products', icon: Package }
    ]
  },
  {
    title: 'Tech',
    icon: Server,
    roles: ['admin', 'tech_lead'],
    items: [
      { label: 'Resources', route: '/tech/resources', icon: Database },
      { label: 'API Catalog', route: '/tech/apis', icon: Globe }
    ]
  },
  {
    title: 'Governance',
    icon: ShieldCheck,
    roles: ['admin', 'auditor', 'tech_lead'],
    items: [
      { label: 'Usuários', route: '/taxonomy/users', icon: Users },
      { label: 'Perfis', route: '/taxonomy/profiles', icon: Shield },
      { label: 'Audit', route: '/governance/audit', icon: FileText },
      { label: 'Log de Auditoria', route: '/governance/audit-log', icon: FileText },
      { label: 'Policies', route: '/governance/policies', icon: Lock }
    ]
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { branding, role } = useAppContext();
  const [collapsed, setCollapsed] = useState(false);

  // Filter sections by user role
  const visibleSections = useMemo(() =>
    sections.filter(s => !s.roles || s.roles.includes(role)),
    [role]
  );

  // Auto-expand the section containing the active route
  const activeSection = useMemo(() => {
    for (const section of visibleSections) {
      if (section.items.some(item => pathname === item.route || pathname.startsWith(`${item.route}/`))) {
        return section.title;
      }
    }
    return visibleSections[0]?.title || '';
  }, [pathname, visibleSections]);

  const [openSections, setOpenSections] = useState<Set<string>>(new Set([activeSection]));

  // Keep active section open when route or role changes
  useEffect(() => {
    setOpenSections(new Set([activeSection]));
  }, [activeSection]);

  const toggleSection = (title: string) => {
    setOpenSections(prev => {
      const next = new Set(prev);
      if (next.has(title)) {
        next.delete(title);
      } else {
        next.add(title);
      }
      return next;
    });
  };

  return (
    <aside
      className={`h-screen sticky top-0 border-r border-border bg-surface-raised transition-all duration-300 flex flex-col ${collapsed ? 'w-16' : 'w-72'}`}
    >
      {/* Header */}
      <div className={`shrink-0 ${collapsed ? 'px-2 py-4' : 'p-5'}`}>
        <Link href="/dashboard" className="block">
          <div
            className={`rounded-2xl text-white shadow-glow transition-opacity hover:opacity-90 ${!branding?.headerColor ? 'bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500' : ''} ${collapsed ? 'p-2 flex items-center justify-center' : 'p-4'}`}
            style={branding?.headerColor ? { background: branding.headerColor } : undefined}
          >
            {collapsed ? (
              <Image src={branding?.governanceLogoUrl || '/eng-logo.png'} alt="logo" width={28} height={28} className="brightness-0 invert" unoptimized />
            ) : (
              <>
                <Image src={branding?.governanceLogoUrl || '/eng-logo.png'} alt="logo" width={80} height={32} className="mb-3 brightness-0 invert" unoptimized />
                <p className="text-xs uppercase tracking-[0.2em] text-white/60">Platform</p>
                <h1 className="mt-1 text-xl font-bold">{branding?.governanceTitle || 'Eng Context Server'}</h1>
              </>
            )}
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <div className={`flex-1 overflow-y-auto space-y-1 ${collapsed ? 'px-1.5 py-2' : 'px-5 pb-5'}`}>
        {/* Home link */}
        <Link
          href="/dashboard"
          title={collapsed ? 'Início' : undefined}
          className={`flex items-center gap-2 rounded-xl text-sm transition mb-2 ${
            collapsed ? 'justify-center px-2 py-2' : 'px-3 py-2'
          } ${pathname === '/dashboard' ? 'bg-accent text-white shadow-glow' : 'text-muted hover:bg-surface-hover hover:text-white'}`}
        >
          <Home size={16} />
          {!collapsed && 'Início'}
        </Link>

        {visibleSections.map((section) => {
          const SectionIcon = section.icon;
          const isOpen = openSections.has(section.title);
          const hasActive = section.items.some(item => pathname === item.route || pathname.startsWith(`${item.route}/`));

          return (
            <div key={section.title}>
              {collapsed ? (
                <div className="flex items-center justify-center py-2">
                  <SectionIcon size={14} className="text-muted" />
                </div>
              ) : (
                <button
                  onClick={() => toggleSection(section.title)}
                  className={`w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold uppercase tracking-[0.15em] transition-colors ${
                    hasActive ? 'text-slate-200' : 'text-muted hover:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <SectionIcon size={12} />
                    {section.title}
                  </span>
                  <ChevronDown
                    size={14}
                    className={`transition-transform duration-200 ${isOpen ? 'rotate-0' : '-rotate-90'}`}
                  />
                </button>
              )}

              {/* Collapsible items */}
              <div
                className={`overflow-hidden transition-all duration-200 ease-in-out ${
                  collapsed || isOpen ? '' : 'max-h-0 opacity-0'
                }`}
                style={!collapsed && isOpen ? { maxHeight: `${section.items.length * 44}px`, opacity: 1 } : (!collapsed ? {} : undefined)}
              >
                <div className="space-y-1 pb-2">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.route || pathname.startsWith(`${item.route}/`);
                    return (
                      <Link
                        key={item.route}
                        href={item.route}
                        title={collapsed ? item.label : undefined}
                        className={`flex items-center gap-2 rounded-xl text-sm transition ${
                          collapsed ? 'justify-center px-2 py-2' : 'px-3 py-2'
                        } ${active ? 'bg-accent text-white shadow-glow' : 'text-muted hover:bg-surface-hover hover:text-white'}`}
                      >
                        <Icon size={16} />
                        {!collapsed && item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className={`shrink-0 border-t border-border ${collapsed ? 'px-1.5 py-3' : 'px-5 py-3'} space-y-1`}>
        <Link
          href="/settings/branding"
          title={collapsed ? 'Branding' : undefined}
          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition ${
            collapsed ? 'justify-center' : ''
          } ${pathname.startsWith('/settings') ? 'bg-accent text-white shadow-glow' : 'text-muted hover:bg-surface-hover hover:text-white'}`}
        >
          <Settings size={16} />
          {!collapsed && 'Settings'}
        </Link>
        <button
          onClick={() => setCollapsed(c => !c)}
          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-white transition w-full ${collapsed ? 'justify-center' : ''}`}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <><PanelLeftClose size={16} /> Recolher</>}
        </button>
      </div>
    </aside>
  );
}
