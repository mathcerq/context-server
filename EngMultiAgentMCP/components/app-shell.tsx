'use client';

import { usePathname } from 'next/navigation';
import Sidebar from '@/components/sidebar';
import Topbar from '@/components/topbar';
import AuthGate from '@/components/auth-gate';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (pathname === '/login') {
    return <>{children}</>;
  }

  return (
    <AuthGate>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 min-w-0 p-6">
          <Topbar />
          {children}
        </main>
      </div>
    </AuthGate>
  );
}
