'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface Toast {
  id: number;
  message: string;
  variant?: 'default' | 'danger';
}

interface ToastCtx {
  push: (message: string, opts?: { variant?: 'default' | 'danger' }) => void;
}

const Ctx = createContext<ToastCtx | null>(null);

export function ToastHost({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);

  const push = useCallback<ToastCtx['push']>((message, opts) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, message, variant: opts?.variant ?? 'default' }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 3200);
  }, []);

  useEffect(() => {
    // no-op
  }, []);

  const value = useMemo<ToastCtx>(() => ({ push }), [push]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toast-wrap">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.variant === 'danger' ? 'danger' : ''}`}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(Ctx);
  if (!ctx) return { push: (m: string) => { if (typeof window !== 'undefined') console.log('[toast]', m); } };
  return ctx;
}
