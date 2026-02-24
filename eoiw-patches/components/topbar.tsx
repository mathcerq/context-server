'use client';

import { useAppContext } from '@/components/app-context';
import { AgentStatusIndicator } from '@/components/agent-status-indicator';

export default function Topbar() {
  const { user, role, environment, setEnvironment, logout, branding } = useAppContext();

  const headerColor = branding?.headerColor || '#10b981';
  const headerBorderColor = branding?.headerBorderColor || '#059669';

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
      className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl p-4 shadow-soft text-white"
      style={{ background: headerColor, borderBottom: `2px solid ${headerBorderColor}` }}
    >
      <AgentStatusIndicator />

      <span className="rounded-lg bg-white/20 px-2 py-1 text-xs font-semibold">ENV {environment}</span>
      <select
        value={environment}
        onChange={(e) => setEnvironment(e.target.value as 'DEV' | 'PRD')}
        className="rounded-lg border border-white/30 bg-white/10 px-2 py-1 text-sm text-white"
      >
        <option value="DEV" className="text-slate-800">DEV</option>
        <option value="PRD" className="text-slate-800">PRD</option>
      </select>

      <span className="rounded-lg bg-white/20 px-3 py-1 text-sm font-medium">{role}</span>

      <div className="ml-auto rounded-lg bg-white/20 px-3 py-1 text-sm">
        <strong>{user?.name || 'Guest'}</strong>
      </div>

      <button
        type="button"
        className="rounded-lg bg-white/20 px-3 py-1 text-sm text-white hover:bg-white/30 transition"
        onClick={handleLogout}
      >
        Logout
      </button>
    </div>
  );
}
