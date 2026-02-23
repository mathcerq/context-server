'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppRole, AgentStatus } from '@/lib/types';

type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
};

interface BrandingConfig {
  eoiwTitle: string;
  eoiwLogoUrl: string;
  governanceTitle: string;
  governanceLogoUrl: string;
  headerColor: string;
  headerBorderColor: string;
}

interface AppContextShape {
  user: AuthUser | null;
  role: AppRole;
  tenant: string;
  environment: 'DEV' | 'PRD';
  agentStatus: AgentStatus;
  loadingAuth: boolean;
  branding: BrandingConfig | null;
  setTenant: (value: string) => void;
  setEnvironment: (value: 'DEV' | 'PRD') => void;
  setAgentStatus: (value: AgentStatus) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextShape | null>(null);

function clearAuthCookies() {
  document.cookie = 'eoiw_access=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  document.cookie = 'eoiw_refresh=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

export function AppContextProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState('default');
  const [environment, setEnvironment] = useState<'DEV' | 'PRD'>('DEV');
  const [agentStatus, setAgentStatus] = useState<AgentStatus>('available');
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [branding, setBranding] = useState<BrandingConfig | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleRefresh = () => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    // Refresh access token 5 minutes before expiry (55 min)
    refreshTimer.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/auth/refresh', { method: 'POST' });
        if (res.ok) {
          const body = await res.json();
          if (body.user) setUser(body.user);
          scheduleRefresh();
        } else {
          setUser(null);
          clearAuthCookies();
          if (window.location.pathname !== '/login') window.location.replace('/login');
        }
      } catch {
        // Silently fail — next page action will catch it
      }
    }, 55 * 60 * 1000);
  };

  const refreshUser = async () => {
    setLoadingAuth(true);
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch('/api/auth/me', { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) {
        // Try refresh if access token expired
        const refreshRes = await fetch('/api/auth/refresh', { method: 'POST' });
        if (refreshRes.ok) {
          const body = await refreshRes.json();
          setUser(body.user || null);
          scheduleRefresh();
          return;
        }
        setUser(null);
        clearAuthCookies();
        if (window.location.pathname !== '/login') window.location.replace('/login');
        return;
      }
      const body = await res.json();
      setUser(body.user || null);
      scheduleRefresh();
    } catch {
      setUser(null);
      clearAuthCookies();
      if (window.location.pathname !== '/login') window.location.replace('/login');
    } finally {
      setLoadingAuth(false);
    }
  };

  const logout = async () => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
    setUser(null);
    clearAuthCookies();
  };

  useEffect(() => {
    const storedTenant = localStorage.getItem('eoiw:tenant');
    const storedEnv = localStorage.getItem('eoiw:env') as 'DEV' | 'PRD' | null;
    const storedStatus = localStorage.getItem('eoiw:agentStatus') as AgentStatus | null;
    if (storedTenant) setTenant(storedTenant);
    if (storedEnv) setEnvironment(storedEnv);
    if (storedStatus) setAgentStatus(storedStatus);
    refreshUser();
    fetch('/api/proxy/governance/api/branding')
      .then(r => r.json())
      .then(data => {
        // Logo URLs are relative to Governance server — proxy them
        if (data.eoiwLogoUrl?.startsWith('/api/')) {
          data.eoiwLogoUrl = `/api/proxy/governance${data.eoiwLogoUrl}`;
        }
        setBranding(data);
      })
      .catch(() => {});
    return () => { if (refreshTimer.current) clearTimeout(refreshTimer.current); };
  }, []);

  useEffect(() => localStorage.setItem('eoiw:tenant', tenant), [tenant]);
  useEffect(() => localStorage.setItem('eoiw:env', environment), [environment]);
  useEffect(() => localStorage.setItem('eoiw:agentStatus', agentStatus), [agentStatus]);

  const value = useMemo(
    () => ({
      user,
      role: (user?.role || 'CALL_CENTER_AGENT') as AppRole,
      tenant,
      environment,
      agentStatus,
      loadingAuth,
      branding,
      setTenant,
      setEnvironment,
      setAgentStatus,
      refreshUser,
      logout
    }),
    [user, tenant, environment, agentStatus, loadingAuth, branding]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used within AppContextProvider');
  return ctx;
}
