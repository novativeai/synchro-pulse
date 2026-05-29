import type { ReactNode } from 'react';

interface EmptyProps {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function Empty({ title = 'Nothing here yet', description, icon, action }: EmptyProps) {
  return (
    <div className="empty" style={{ padding: 36 }}>
      {icon && <div style={{ opacity: 0.5 }}>{icon}</div>}
      <div style={{ fontSize: 14, color: 'var(--ink-2)', fontWeight: 500 }}>{title}</div>
      {description && <div className="text-sm">{description}</div>}
      {action && <div className="mt-12">{action}</div>}
    </div>
  );
}
