'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { AppRole } from '@/lib/types';
import type { BrandingConfig } from '@/lib/branding-store';

type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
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

function clearSessionCookie() {
  document.cookie = 'gi_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

export function AppContextProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState('default');
  const [environment, setEnvironment] = useState<'DEV' | 'PRD'>('DEV');
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [branding, setBranding] = useState<BrandingConfig | null>(null);

  const refreshUser = async () => {
    setLoadingAuth(true);
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch('/api/auth/me', { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) {
        setUser(null);
        clearSessionCookie();
        if (window.location.pathname !== '/login') {
          window.location.replace('/login');
        }
        return;
      }
      const body = await res.json();
      setUser(body.user || null);
      if (body.user?.tenant) setTenant(body.user.tenant);
    } catch {
      setUser(null);
      clearSessionCookie();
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
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
    setUser(null);
    clearSessionCookie();
  };

  useEffect(() => {
    const storedTenant = localStorage.getItem('gi:tenant');
    const storedEnv = localStorage.getItem('gi:env') as 'DEV' | 'PRD' | null;
    if (storedTenant) setTenant(storedTenant);
    if (storedEnv) setEnvironment(storedEnv);
    refreshUser();
    fetch('/api/branding').then(r => r.json()).then(setBranding).catch(() => {});
  }, []);

  useEffect(() => localStorage.setItem('gi:tenant', tenant), [tenant]);
  useEffect(() => localStorage.setItem('gi:env', environment), [environment]);

  const value = useMemo(
    () => ({
      user,
      role: user?.role || 'operator',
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
