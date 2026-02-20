import './globals.css';
import type { Metadata } from 'next';
import Providers from './providers';
import AppShell from '@/components/app-shell';

export const metadata: Metadata = {
  title: 'Buddy Governance Console',
  description: 'Governance & Insight Console'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
