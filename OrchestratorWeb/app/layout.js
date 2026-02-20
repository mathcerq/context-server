import './globals.css';
import { Space_Grotesk, Fraunces } from 'next/font/google';
import Sidebar from '@/components/sidebar';

const bodyFont = Space_Grotesk({ subsets: ['latin'] });
const headingFont = Fraunces({ subsets: ['latin'] });

export const metadata = {
  title: 'Buddy Orchestrator Console',
  description: 'Execution plans and orchestration control'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${bodyFont.className} bg-slate-50 text-slate-900`}>
        <div className="flex min-h-screen bg-[radial-gradient(circle_at_top_right,#a5f3fc_0%,transparent_40%),radial-gradient(circle_at_bottom_left,#bfdbfe_0%,transparent_38%)]">
          <Sidebar />
          <main className="min-h-screen flex-1 p-8">
            <div className={`${headingFont.className} mb-6 text-4xl font-semibold tracking-tight`}>Execution Control Plane</div>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
