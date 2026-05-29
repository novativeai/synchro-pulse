'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { I } from '@/components/ui/icons';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[app-error]', error);
  }, [error]);

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="card">
        <div className="card-h">
          <h3><I.AlertTriangle size={15} /> Something went wrong</h3>
        </div>
        <div className="card-b">
          <p className="muted">{error.message || 'An unexpected error occurred.'}</p>
          {error.digest && <p className="muted text-sm mono">Trace: {error.digest}</p>}
          <div className="flex-row gap-8 mt-16">
            <button className="btn btn-accent" onClick={reset}>Try again</button>
            <Link className="btn btn-outline" href="/">Go to dashboard</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
