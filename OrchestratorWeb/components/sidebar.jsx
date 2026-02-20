'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  { href: '/plans', label: 'Execution Plans' },
  { href: '/run', label: 'New Orchestration' }
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="min-h-screen w-72 border-r border-slate-200 bg-white/80 p-6 backdrop-blur">
      <div className="mb-8 rounded-2xl bg-gradient-to-br from-slate-950 via-blue-900 to-cyan-500 p-5 text-white">
        <p className="text-xs uppercase tracking-[0.2em] text-cyan-100">Buddy Platform</p>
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
                active ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
