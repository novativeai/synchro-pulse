import Link from 'next/link';
import { I } from '@/components/ui/icons';

export default function NotFound() {
  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="card">
        <div className="card-h">
          <h3><I.AlertCircle size={15} /> Page not found</h3>
        </div>
        <div className="card-b">
          <p className="muted">That route doesn&apos;t exist.</p>
          <div className="mt-16">
            <Link className="btn btn-accent" href="/">Go to dashboard</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
