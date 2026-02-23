'use client';

import { useState, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppContext } from '@/components/app-context';
import {
  Headphones,
  LayoutDashboard,
  MessageSquare,
  Wrench,
  BookOpen,
  FileText,
  Zap,
  ShieldCheck,
  Users,
  ClipboardCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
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
    title: 'Atendimento',
    icon: Headphones,
    items: [
      { label: 'Workspace', route: '/workspace', icon: LayoutDashboard },
      { label: 'Sessao Ativa', route: '/workspace/session', icon: MessageSquare },
    ]
  },
  {
    title: 'Ferramentas',
    icon: Wrench,
    items: [
      { label: 'Knowledge Base', route: '/tools/knowledge', icon: BookOpen },
      { label: 'Scripts', route: '/tools/scripts', icon: FileText },
      { label: 'Quick Actions', route: '/tools/actions', icon: Zap },
    ]
  },
  {
    title: 'Supervisao',
    icon: ShieldCheck,
    roles: ['SUPERVISOR', 'ADMIN'],
    items: [
      { label: 'Fila', route: '/supervision/queue', icon: Users },
      { label: 'Qualidade', route: '/supervision/quality', icon: ClipboardCheck },
    ]
  }
];

export default function Sidebar() {
  const pathname = usePathname();
  const { role, branding } = useAppContext();
  const [collapsed, setCollapsed] = useState(false);

  const visibleSections = useMemo(() =>
    sections.filter(s => !s.roles || s.roles.includes(role)),
    [role]
  );

  const activeSection = useMemo(() => {
    for (const section of visibleSections) {
      if (section.items.some(item => pathname === item.route || pathname.startsWith(`${item.route}/`))) {
        return section.title;
      }
    }
    return visibleSections[0]?.title || '';
  }, [pathname, visibleSections]);

  const [openSections, setOpenSections] = useState<Set<string>>(new Set([activeSection]));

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
      className={`min-h-screen border-r border-border bg-surface-raised transition-all duration-300 flex flex-col ${collapsed ? 'w-16' : 'w-72'}`}
    >
      {/* Header */}
      <div className={`shrink-0 ${collapsed ? 'px-2 py-4' : 'p-5'}`}>
        <div
          className={`rounded-2xl text-white shadow-glow ${!branding?.headerColor ? 'bg-gradient-to-br from-teal-600 via-cyan-600 to-emerald-500' : ''} ${collapsed ? 'p-2 flex items-center justify-center' : 'p-4'}`}
          style={branding?.headerColor ? { background: branding.headerColor } : undefined}
        >
          {collapsed ? (
            <Image src={branding?.eoiwLogoUrl || '/eng-logo.png'} alt="eoiw" width={28} height={28} className="brightness-0 invert" unoptimized />
          ) : (
            <>
              <Image src={branding?.eoiwLogoUrl || '/eng-logo.png'} alt="eoiw" width={80} height={32} className="mb-3 brightness-0 invert" unoptimized />
              <h1 className="mt-1 text-sm font-bold leading-tight">{branding?.eoiwTitle || 'Eng Operational Intelligence Workspace'}</h1>
            </>
          )}
        </div>
      </div>

      {/* Navigation */}
      <div className={`flex-1 overflow-y-auto space-y-1 ${collapsed ? 'px-1.5 py-2' : 'px-5 pb-5'}`}>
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

      {/* Toggle */}
      <div className={`shrink-0 border-t border-border ${collapsed ? 'px-1.5 py-3' : 'px-5 py-3'}`}>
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
