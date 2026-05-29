'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/store/auth';

export default function SignUpPage() {
  const router = useRouter();
  const { signUp, signIn } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const res = await signUp(name, email, password);
    if (res.error) {
      setErr(res.error);
      setBusy(false);
      return;
    }
    // Auto sign in after sign up so onboarding can proceed
    const signed = await signIn(email, password);
    setBusy(false);
    if (signed.error) {
      setErr(signed.error);
      return;
    }
    router.replace('/auth/onboarding');
  };

  return (
    <div className="auth-card">
      <h1>
        Create your <em>Synchro Pulse</em> account
      </h1>
      <p>You&apos;ll be able to start a healthcare center or join an existing one.</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label>Full name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            autoFocus
          />
        </div>
        <div className="field">
          <label>Work email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>
        <div className="field">
          <label>Password</label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <span className="hint">At least 6 characters.</span>
        </div>
        {err && <div className="err">{err}</div>}
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <div className="alt">
        Already have an account? <Link href="/auth/sign-in">Sign in</Link>
      </div>
    </div>
  );
}
