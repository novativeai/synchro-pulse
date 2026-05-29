import type { ReactNode } from 'react';

interface KVRowProps {
  k: string;
  v: ReactNode;
  link?: boolean;
}

export function KV({ children }: { children: ReactNode }) {
  return <div className="kv">{children}</div>;
}

export function KVRow({ k, v, link }: KVRowProps) {
  return (
    <div className="kv-row">
      <div className="k">{k}</div>
      <div className={`v${link ? ' link' : ''}`}>{v ?? '—'}</div>
    </div>
  );
}
