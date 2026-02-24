'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppRole } from '@/lib/types';
import type { BrandingConfig } from '@/lib/branding-store';

type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  studio_role: string | null;
  eoiw_role: string | null;
  tenant: string;
  appProfiles: Record<string, string[]>;
};

interface AppContextShape {
  user: AuthUser | null;
  role: AppRole;
  tenant: string;
  environment: 'DEV' | 'PRD';
  loadingAuth: boolean;
  branding: BrandingConfig | null;
  setTenant: (value: string) => void;
  setEnvironment: (value: 'DEV' | 'PRD') => void;
  refreshUser: () => Promise<void>;
  refreshBranding: () => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextShape | null>(null);

function clearAuthCookies() {
  document.cookie = 'gi_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  document.cookie = 'gi_refresh=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

export function AppContextProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState('default');
  const [environment, setEnvironment] = useState<'DEV' | 'PRD'>('DEV');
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
          if (body.user?.tenant) setTenant(body.user.tenant);
          scheduleRefresh();
          return;
        }
        setUser(null);
        clearAuthCookies();
        if (window.location.pathname !== '/login') {
          window.location.replace('/login');
        }
        return;
      }
      const body = await res.json();
      setUser(body.user || null);
      if (body.user?.tenant) setTenant(body.user.tenant);
      scheduleRefresh();
    } catch {
      setUser(null);
      clearAuthCookies();
      if (window.location.pathname !== '/login') {
        window.location.replace('/login');
      }
    } finally {
      setLoadingAuth(false);
    }
  };

  const refreshBranding = async () => {
    try {
      const res = await fetch('/api/branding', { cache: 'no-store' });
      if (res.ok) setBranding(await res.json());
    } catch {}
  };

  const logout = async () => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
    setUser(null);
    clearAuthCookies();
  };

  useEffect(() => {
    const storedTenant = localStorage.getItem('gi:tenant');
    const storedEnv = localStorage.getItem('gi:env') as 'DEV' | 'PRD' | null;
    if (storedTenant) setTenant(storedTenant);
    if (storedEnv) setEnvironment(storedEnv);
    refreshUser();
    fetch('/api/branding').then(r => r.json()).then(setBranding).catch(() => {});
    return () => { if (refreshTimer.current) clearTimeout(refreshTimer.current); };
  }, []);

  useEffect(() => localStorage.setItem('gi:tenant', tenant), [tenant]);
  useEffect(() => localStorage.setItem('gi:env', environment), [environment]);

  const value = useMemo(
    () => ({
      user,
      role: (user?.role || 'operator') as AppRole,
      tenant,
      environment,
      loadingAuth,
      branding,
      setTenant,
      setEnvironment,
      refreshUser,
      refreshBranding,
      logout
    }),
    [user, tenant, environment, loadingAuth, branding]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used within AppContextProvider');
  return ctx;
}
