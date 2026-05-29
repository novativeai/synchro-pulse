'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/store/auth';

const PUBLIC_PATHS = ['/auth/sign-in', '/auth/sign-up'];
const ONBOARDING = '/auth/onboarding';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { loading, user, active } = useAuth();

  useEffect(() => {
    if (loading) return;
    const isPublic = PUBLIC_PATHS.some((p) => pathname?.startsWith(p));
    const isOnboarding = pathname?.startsWith(ONBOARDING);

    if (!user && !isPublic) {
      router.replace('/auth/sign-in');
      return;
    }
    if (user && isPublic) {
      router.replace(active ? '/' : ONBOARDING);
      return;
    }
    if (user && !active && !isOnboarding) {
      router.replace(ONBOARDING);
      return;
    }
    if (user && active && isOnboarding) {
      router.replace('/');
    }
  }, [loading, user, active, pathname, router]);

  return <>{children}</>;
}
