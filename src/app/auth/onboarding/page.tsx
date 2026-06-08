'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { CenterType } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/store/auth';

const CENTER_TYPES: { value: CenterType; label: string }[] = [
  { value: 'hospital', label: 'Hospital' },
  { value: 'clinic', label: 'Clinic' },
  { value: 'lab', label: 'Laboratory' },
  { value: 'imaging_center', label: 'Imaging Center' },
  { value: 'pharmacy', label: 'Pharmacy' },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [name, setName] = useState('');
  const [type, setType] = useState<CenterType>('clinic');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [staffName, setStaffName] = useState('');
  const [title, setTitle] = useState('Administrator');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    setErr(null);

    const supabase = getSupabase();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const res = await fetch('/api/auth/onboard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({
        center: {
          name: name.trim(),
          type,
          city: city.trim() || undefined,
          country: country.trim() || undefined,
        },
        staff: {
          full_name: staffName.trim() || undefined,
          title: title.trim() || undefined,
        },
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: 'Network error' }));
      setErr(data.error ?? 'Could not finish onboarding.');
      setBusy(false);
      return;
    }

    const { center } = (await res.json()) as { center: { id: string } };
    if (typeof window !== 'undefined') localStorage.setItem('sp.activeCenterId', center.id);
    await refresh();
    setBusy(false);
    router.replace('/');
  };

  if (!user) return null;

  return (
    <div className="auth-card" style={{ width: 'min(560px, 100%)' }}>
      <h1>
        Set up your <em>center</em>
      </h1>
      <p>You&apos;ll be the administrator. Add other staff later from Settings.</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label>Center name</label>
          <input
            type="text"
            required
            placeholder="e.g. Riverside General Hospital"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>
        <div className="row2">
          <div className="field">
            <label>Type</label>
            <select value={type} onChange={(e) => setType(e.target.value as CenterType)}>
              {CENTER_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>City</label>
            <input type="text" value={city} onChange={(e) => setCity(e.target.value)} />
          </div>
        </div>
        <div className="row2">
          <div className="field">
            <label>Country</label>
            <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} />
          </div>
          <div className="field">
            <label>Your title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Director"
            />
          </div>
        </div>
        <div className="field">
          <label>Your full name (on staff record)</label>
          <input
            type="text"
            value={staffName}
            onChange={(e) => setStaffName(e.target.value)}
            placeholder="Defaults to your email if left blank"
          />
        </div>
        {err && <div className="err">{err}</div>}
        <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
          {busy ? 'Creating…' : 'Create center'}
        </button>
      </form>
    </div>
  );
}
