'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/store/auth';

export default function SignInPage() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (res.error) {
      setErr(res.error);
      return;
    }
    router.replace('/');
  };

  return (
    <div className="auth-card">
      <h1>
        Welcome to <em>Synchro Pulse</em>
      </h1>
      <p>Sign in to your healthcare center workspace.</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label>Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoFocus
          />
        </div>
        <div className="field">
          <label>Password</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>
        {err && <div className="err">{err}</div>}
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="alt">
        Don&apos;t have an account? <Link href="/auth/sign-up">Create one</Link>
      </div>
    </div>
  );
}
