import type { Metadata } from 'next';
import { Geist, Geist_Mono, Instrument_Serif } from 'next/font/google';
import { AuthGuard } from '@/components/chrome/auth-guard';
import { ConditionalShell } from '@/components/chrome/conditional-shell';
import { ToastHost } from '@/components/ui/toast';
import { AuthProvider } from '@/store/auth';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });
const instrumentSerif = Instrument_Serif({
  variable: '--font-instrument-serif',
  weight: '400',
  style: ['normal', 'italic'],
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Synchro Pulse — Healthcare management, AI-ready',
  description: 'Unified clinical workflows + a federated data ecosystem for healthcare AI.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable}`}
    >
      <body>
        <AuthProvider>
          <ToastHost>
            <AuthGuard>
              <ConditionalShell>{children}</ConditionalShell>
            </AuthGuard>
          </ToastHost>
        </AuthProvider>
      </body>
    </html>
  );
}
