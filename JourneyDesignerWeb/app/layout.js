import './globals.css';
import { Space_Grotesk, Fraunces } from 'next/font/google';
import Sidebar from '@/components/sidebar';

const bodyFont = Space_Grotesk({ subsets: ['latin'] });
const headingFont = Fraunces({ subsets: ['latin'] });

export const metadata = {
  title: 'Buddy Journey Designer',
  description: 'Solution 4 - Journey Definition Engine'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${bodyFont.className} bg-cloud text-ink`}>
        <div className="flex min-h-screen bg-[radial-gradient(circle_at_top_right,#bae6fd_0%,transparent_48%),radial-gradient(circle_at_bottom_left,#fcd34d_0%,transparent_40%)]">
          <Sidebar />
          <main className="min-h-screen flex-1 p-8">
            <div className={`${headingFont.className} mb-6 text-4xl font-semibold tracking-tight`}>Journey Control Plane</div>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
