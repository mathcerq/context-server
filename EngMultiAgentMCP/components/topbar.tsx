'use client';

import { useAppContext } from '@/components/app-context';

export default function Topbar() {
  const { user, role, tenant, environment, setTenant, setEnvironment, logout, branding } = useAppContext();

  const headerColor = branding?.headerColor;
  const headerBorderColor = branding?.headerBorderColor;

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // logout fetch failed — still redirect
    }
    window.location.replace('/login');
  };

  return (
    <div
      className={`mb-6 flex flex-wrap items-center gap-3 rounded-2xl p-4 shadow-soft ${headerColor ? 'text-white' : 'border border-border bg-surface-raised'}`}
      style={headerColor ? { background: headerColor, borderBottom: `2px solid ${headerBorderColor || headerColor}` } : undefined}
    >
      <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${headerColor ? 'bg-white/20' : 'bg-surface-hover text-slate-300'}`}>ENV {environment}</span>
      <select
        value={environment}
        onChange={(e) => setEnvironment(e.target.value as 'DEV' | 'PRD')}
        className={`rounded-lg border px-2 py-1 text-sm ${headerColor ? 'border-white/30 bg-white/10 text-white' : 'border-border bg-surface text-slate-200'}`}
      >
        <option value="DEV" className="text-slate-800">DEV</option>
        <option value="PRD" className="text-slate-800">PRD</option>
      </select>
      <input
        value={tenant}
        onChange={(e) => setTenant(e.target.value)}
        placeholder="Tenant"
        className={`rounded-lg border px-3 py-1 text-sm ${headerColor ? 'border-white/30 bg-white/10 text-white placeholder:text-white/50' : 'border-border bg-surface text-slate-200 placeholder:text-muted'}`}
      />

      <span className={`rounded-lg px-3 py-1 text-sm font-medium ${headerColor ? 'bg-white/20' : 'bg-accent/20 text-accent-light'}`}>Role: {role}</span>
      <input
        placeholder="Global search"
        className={`ml-auto w-56 rounded-lg border px-3 py-1 text-sm ${headerColor ? 'border-white/30 bg-white/10 text-white placeholder:text-white/50' : 'border-border bg-surface text-slate-200 placeholder:text-muted'}`}
      />

      <div className={`rounded-lg px-3 py-1 text-sm ${headerColor ? 'bg-white/20' : 'bg-surface-hover text-slate-200'}`}>
        <strong>{user?.name || 'Guest'}</strong>
      </div>

      <button
        type="button"
        className={`rounded-lg px-3 py-1 text-sm transition ${headerColor ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-accent text-white hover:bg-accent-light'}`}
        onClick={handleLogout}
      >
        Logout
      </button>
    </div>
  );
}
