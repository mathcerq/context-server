'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAppContext } from '@/components/app-context';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loadingAuth } = useAppContext();

  useEffect(() => {
    if (loadingAuth) return;

    if (!user && pathname !== '/login') {
      router.replace('/login');
      return;
    }

    if (user && pathname === '/login') {
      router.replace('/dashboard');
    }
  }, [user, loadingAuth, pathname, router]);

  if (loadingAuth && pathname !== '/login') {
    return <div className="flex min-h-screen items-center justify-center text-muted">Checking session...</div>;
  }

  if (!loadingAuth && !user && pathname !== '/login') {
    return <div className="flex min-h-screen items-center justify-center text-muted">Redirecting...</div>;
  }

  return <>{children}</>;
}
