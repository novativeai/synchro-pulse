'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Dropdown } from '@/components/ui/dropdown';
import { I } from '@/components/ui/icons';
import { useToast } from '@/components/ui/toast';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/store/auth';

interface SearchResult {
  kind: 'patient' | 'staff' | 'appointment';
  id: string;
  title: string;
  sub?: string;
}

export function Topbar() {
  const router = useRouter();
  const { active, centers, switchCenter, signOut, user } = useAuth();
  const { push } = useToast();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        searchRef.current?.querySelector('input')?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!q.trim() || !active) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const term = q.trim();
    (async () => {
      const supabase = getSupabase();
      const [patients, staffList] = await Promise.all([
        supabase
          .from('patients')
          .select('id, first_name, last_name, mrn')
          .eq('center_id', active.center.id)
          .or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%,mrn.ilike.%${term}%`)
          .limit(5),
        supabase
          .from('staff')
          .select('id, full_name, title')
          .eq('center_id', active.center.id)
          .ilike('full_name', `%${term}%`)
          .limit(3),
      ]);
      if (cancelled) return;
      const next: SearchResult[] = [];
      for (const p of patients.data ?? []) {
        next.push({ kind: 'patient', id: p.id, title: `${p.first_name} ${p.last_name}`, sub: p.mrn });
      }
      for (const s of staffList.data ?? []) {
        next.push({ kind: 'staff', id: s.id, title: s.full_name, sub: s.title ?? undefined });
      }
      setResults(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [q, active]);

  const go = (path: string) => {
    setSearchOpen(false);
    setQ('');
    router.push(path);
  };

  const resultPath = (r: SearchResult): string => {
    switch (r.kind) {
      case 'patient':
        return `/patients/${r.id}`;
      case 'staff':
        return `/staff/${r.id}`;
      default:
        return '/';
    }
  };

  return (
    <div className="topbar">
      <Link href="/" className="flex-row gap-8" style={{ textDecoration: 'none', color: 'inherit' }}>
        <span className="brand-mark">
          <I.Pulse size={18} />
        </span>
        <span className="brand-name">
          Synchro<em>Pulse</em>
        </span>
      </Link>

      <div className="search-bar" ref={searchRef}>
        <I.Search size={15} />
        <input
          placeholder={active ? `Search ${active.center.name}` : 'Search'}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSearchOpen(true);
          }}
          onFocus={() => setSearchOpen(true)}
        />
        <kbd>⌘K</kbd>
        {searchOpen && q && (
          <div
            className="menu"
            style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 6, maxHeight: 360, overflow: 'auto' }}
          >
            {results.length === 0 && <div className="mi muted">No results for &quot;{q}&quot;</div>}
            {results.map((r, i) => (
              <button key={`${r.kind}-${r.id}-${i}`} className="mi" onClick={() => go(resultPath(r))}>
                <span className="qa-circle" style={{ width: 26, height: 26, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--surface-2)' }}>
                  {r.kind === 'patient' ? <I.User size={13} /> : <I.Users size={13} />}
                </span>
                <div>
                  <div>{r.title}</div>
                  {r.sub && <div className="muted text-sm">{r.sub}</div>}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="topbar-spacer" />

      <Dropdown
        align="right"
        trigger={
          <button className="icon-btn" data-tip="Help">
            <I.Help size={16} />
          </button>
        }
        menuStyle={{ minWidth: 260 }}
      >
        {(close) => (
          <>
            <div className="kicker" style={{ padding: '6px 10px 4px' }}>Shortcuts</div>
            <ShortcutRow keys="⌘ K" label="Global search" />
            <div className="kicker" style={{ padding: '8px 10px 4px' }}>Resources</div>
            <button className="mi" onClick={close}>
              <I.Note size={14} /> Clinical documentation
            </button>
            <button className="mi" onClick={() => { push('Contact us at support@synchropulse.health'); close(); }}>
              <I.Mail size={14} /> Contact support
            </button>
          </>
        )}
      </Dropdown>

      <Dropdown
        align="right"
        trigger={
          <button className="workspace-pill">
            {active ? (
              <span className="avatar" style={{ background: 'var(--accent)' }}>
                {active.center.name.slice(0, 1).toUpperCase()}
              </span>
            ) : (
              <span className="avatar" style={{ background: 'var(--ink)' }}>?</span>
            )}
            {active?.center.name ?? 'No center'} <I.Chevron size={12} />
          </button>
        }
        menuStyle={{ minWidth: 260 }}
      >
        {(close) => (
          <>
            {user && (
              <div style={{ padding: '8px 10px 6px' }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{user.email}</div>
                {active && <div className="muted text-sm">{active.staff.title ?? active.staff.full_name}</div>}
              </div>
            )}
            <div style={{ height: 1, background: 'var(--line)', margin: '4px 0' }} />
            <div className="kicker" style={{ padding: '4px 10px' }}>Centers</div>
            {centers.map((m) => (
              <button
                key={m.center.id}
                className="mi"
                onClick={() => {
                  switchCenter(m.center.id);
                  close();
                }}
              >
                <Avatar name={m.center.name} initials={m.center.name.slice(0, 1).toUpperCase()} color="var(--accent)" />
                <span style={{ flex: 1 }}>{m.center.name}</span>
                {active?.center.id === m.center.id && <I.Check size={13} />}
              </button>
            ))}
            <div style={{ height: 1, background: 'var(--line)', margin: '4px 0' }} />
            <button className="mi" onClick={() => { router.push('/settings'); close(); }}>
              <I.Gear size={14} /> Settings
            </button>
            <button
              className="mi"
              onClick={async () => {
                await signOut();
                push('Signed out');
                close();
                router.replace('/auth/sign-in');
              }}
            >
              <I.External size={14} /> Sign out
            </button>
          </>
        )}
      </Dropdown>
    </div>
  );
}

function ShortcutRow({ keys, label }: { keys: string; label: string }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '6px 10px',
        fontSize: 13,
        color: 'var(--ink-2)',
      }}
    >
      <span>{label}</span>
      <kbd
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          color: 'var(--ink-4)',
          padding: '2px 6px',
          border: '1px solid var(--line)',
          borderRadius: 4,
          background: 'var(--surface)',
        }}
      >
        {keys}
      </kbd>
    </div>
  );
}
