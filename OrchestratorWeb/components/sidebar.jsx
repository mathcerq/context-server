'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/plans', label: 'Execution Plans' },
  { href: '/run', label: 'New Orchestration' }
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="min-h-screen w-72 border-r border-border bg-surface-raised/80 p-6 backdrop-blur">
      <div className="mb-8 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 p-5 text-white shadow-glow">
        <Image src="/eng-logo.png" alt="eng" width={80} height={32} className="mb-3 brightness-0 invert" />
        <p className="text-xs uppercase tracking-[0.2em] text-indigo-200">Buddy Platform</p>
        <h1 className="mt-2 text-3xl font-semibold">Orchestrator</h1>
      </div>
      <nav className="space-y-2">
        {items.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`block rounded-xl px-4 py-3 text-sm font-medium transition ${
                active ? 'bg-accent text-white shadow-glow' : 'text-muted hover:bg-surface-hover hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
