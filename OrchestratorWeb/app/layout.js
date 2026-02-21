import './globals.css';
import { Inter } from 'next/font/google';
import Sidebar from '@/components/sidebar';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata = {
  title: 'Buddy Orchestrator Console',
  description: 'Execution plans and orchestration control'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans bg-surface text-slate-100`}>
        <div className="flex min-h-screen bg-[radial-gradient(ellipse_at_top_right,rgba(99,102,241,0.15)_0%,transparent_50%),radial-gradient(ellipse_at_bottom_left,rgba(124,58,237,0.1)_0%,transparent_50%)]">
          <Sidebar />
          <main className="min-h-screen flex-1 p-8">
            <div className="mb-6 text-4xl font-semibold tracking-tight text-white">Execution Control Plane</div>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
