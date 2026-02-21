'use client';

import { useRouter } from 'next/navigation';
import { useAppContext } from '@/components/app-context';

export default function Topbar() {
  const router = useRouter();
  const { user, role, tenant, environment, setTenant, setEnvironment, logout } = useAppContext();

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // logout fetch failed — still redirect
    }
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface-raised p-4 shadow-soft">
      <span className="rounded-lg bg-surface-hover px-2 py-1 text-xs font-semibold text-slate-300">ENV {environment}</span>
      <select value={environment} onChange={(e) => setEnvironment(e.target.value as 'DEV' | 'PRD')} className="rounded-lg border border-border bg-surface px-2 py-1 text-sm text-slate-200">
        <option value="DEV">DEV</option>
        <option value="PRD">PRD</option>
      </select>
      <input value={tenant} onChange={(e) => setTenant(e.target.value)} placeholder="Tenant" className="rounded-lg border border-border bg-surface px-3 py-1 text-sm text-slate-200 placeholder:text-muted" />

      <span className="rounded-lg bg-accent/20 px-3 py-1 text-sm font-medium text-accent-light">Role: {role}</span>
      <input placeholder="Global search" className="ml-auto w-56 rounded-lg border border-border bg-surface px-3 py-1 text-sm text-slate-200 placeholder:text-muted" />

      <div className="rounded-lg bg-surface-hover px-3 py-1 text-sm text-slate-200">
        <strong>{user?.name || 'Guest'}</strong>
      </div>

      <button
        type="button"
        className="rounded-lg bg-accent px-3 py-1 text-sm text-white hover:bg-accent-light transition"
        onClick={handleLogout}
      >
        Logout
      </button>
    </div>
  );
}
