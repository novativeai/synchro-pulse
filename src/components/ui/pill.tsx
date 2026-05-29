import type { ReactNode } from 'react';
import { cls } from '@/lib/utils';

interface PillProps {
  variant?: string;
  children: ReactNode;
  className?: string;
}

export function Pill({ variant, children, className }: PillProps) {
  return <span className={cls('pill', variant ? `pill-${variant}` : null, className)}>{children}</span>;
}

export function RolePill({ role }: { role: string }) {
  return <Pill variant={`role-${role}`}>{role.replace('_', ' ')}</Pill>;
}
