'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useAppContext } from '@/components/app-context';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loadingAuth } = useAppContext();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Safety net: if still loading after 5s, force redirect to login
  useEffect(() => {
    if (pathname === '/login') return;
    if (!loadingAuth) {
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }
    timerRef.current = setTimeout(() => {
      window.location.replace('/login');
    }, 5000);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [loadingAuth, pathname]);

  useEffect(() => {
    if (loadingAuth) return;
    if (!user && pathname !== '/login') {
      window.location.replace('/login');
      return;
    }
    if (user && pathname === '/login') {
      window.location.replace('/dashboard');
    }
  }, [user, loadingAuth, pathname]);

  if (pathname === '/login') {
    return <>{children}</>;
  }

  if (loadingAuth || !user) {
    return <div className="flex min-h-screen items-center justify-center text-muted">Checking session...</div>;
  }

  return <>{children}</>;
}
