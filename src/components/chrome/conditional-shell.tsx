'use client';

import { usePathname } from 'next/navigation';
import { AppShell } from './app-shell';

export function ConditionalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuth = pathname?.startsWith('/auth');
  if (isAuth) return <>{children}</>;
  return <AppShell>{children}</AppShell>;
}
