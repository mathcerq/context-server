'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useAppContext } from '@/components/app-context';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loadingAuth } = useAppContext();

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

  if (loadingAuth) {
    return <div className="flex min-h-screen items-center justify-center text-muted">Checking session...</div>;
  }

  if (!user) {
    return <div className="flex min-h-screen items-center justify-center text-muted">Redirecting...</div>;
  }

  return <>{children}</>;
}
