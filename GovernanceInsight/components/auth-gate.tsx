'use client';

import { usePathname } from 'next/navigation';
import { useAppContext } from '@/components/app-context';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loadingAuth } = useAppContext();

  // Login page always renders immediately
  if (pathname === '/login') {
    return <>{children}</>;
  }

  // While checking auth, render children optimistically (middleware already validated cookie)
  // If auth check later fails, AppContextProvider will clear cookie and redirect
  return <>{children}</>;
}
