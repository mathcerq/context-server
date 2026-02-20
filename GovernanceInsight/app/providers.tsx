'use client';

import QueryProvider from '@/components/query-provider';
import { AppContextProvider } from '@/components/app-context';

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AppContextProvider>
      <QueryProvider>{children}</QueryProvider>
    </AppContextProvider>
  );
}
