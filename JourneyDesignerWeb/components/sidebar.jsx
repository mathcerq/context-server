'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

const items = [
  { href: '/journeys', label: 'Journeys', short: 'J' },
  { href: '/products', label: 'Products', short: 'P' },
  { href: '/audit', label: 'Audit', short: 'A' }
];

export default function Sidebar() {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);

  return (
    <aside
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      className={`min-h-screen border-r border-slate-200 bg-white/80 p-4 backdrop-blur transition-all duration-300 ${
        expanded ? 'w-64' : 'w-20'
      }`}
    >
      <div className={`mb-6 rounded-2xl bg-gradient-to-br from-ink via-sky-900 to-spark text-white shadow-panel ${expanded ? 'p-4' : 'p-3'}`}>
        {expanded ? (
          <>
            <p className="text-xs uppercase tracking-[0.2em] text-sky-100">Buddy Platform</p>
            <h1 className="mt-2 text-2xl font-semibold">Journey Designer</h1>
          </>
        ) : (
          <div className="flex h-14 items-center justify-center text-lg font-semibold">BD</div>
        )}
      </div>
      <nav className="space-y-2">
        {items.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={`block rounded-xl px-4 py-3 text-sm font-medium transition ${
                active
                  ? 'bg-ink text-white shadow-md'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {expanded ? item.label : item.short}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
