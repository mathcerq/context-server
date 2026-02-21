'use client';

import Image from 'next/image';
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
      className={`min-h-screen border-r border-border bg-surface-raised/80 p-4 backdrop-blur transition-all duration-300 ${
        expanded ? 'w-64' : 'w-20'
      }`}
    >
      <div className={`mb-6 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 text-white shadow-glow ${expanded ? 'p-4' : 'p-3'}`}>
        {expanded ? (
          <>
            <Image src="/eng-logo.png" alt="eng" width={80} height={32} className="mb-3 brightness-0 invert" />
            <p className="text-xs uppercase tracking-[0.2em] text-indigo-200">Buddy Platform</p>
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
                  ? 'bg-accent text-white shadow-glow'
                  : 'text-muted hover:bg-surface-hover hover:text-white'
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
