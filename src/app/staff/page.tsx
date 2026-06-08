'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { RolePill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import type { RoleKey, Staff } from '@/lib/database.types';
import { ALL_ROLES, ROLE_LABEL } from '@/lib/rbac';
import { authHeaders, getSupabase } from '@/lib/supabase/client';
import { fmtDate } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface StaffRow extends Staff {
  roles: RoleKey[];
}

export default function StaffPage() {
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);

  const load = useMemo(() => async () => {
    if (!active) return;
    setLoading(true);
    const supabase = getSupabase();
    const { data: rows } = await supabase
      .from('staff')
      .select('*')
      .eq('center_id', active.center.id)
      .order('full_name');
    const ids = (rows ?? []).map((r) => r.id);
    let assignments: Array<{ staff_id: string; role: RoleKey }> = [];
    if (ids.length) {
      const { data } = await supabase
        .from('role_assignments')
        .select('staff_id, role')
        .in('staff_id', ids);
      assignments = (data ?? []) as typeof assignments;
    }
    const byStaff = new Map<string, RoleKey[]>();
    for (const a of assignments) {
      const list = byStaff.get(a.staff_id) ?? [];
      list.push(a.role);
      byStaff.set(a.staff_id, list);
    }
    setStaff((rows ?? []).map((r) => ({ ...r, roles: byStaff.get(r.id) ?? [] })));
    setLoading(false);
  }, [active]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  const filtered = staff.filter((s) => {
    if (!q.trim()) return true;
    const t = q.toLowerCase();
    return (
      s.full_name.toLowerCase().includes(t) ||
      s.email.toLowerCase().includes(t) ||
      (s.title ?? '').toLowerCase().includes(t) ||
      s.roles.some((r) => r.includes(t))
    );
  });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Staff & Roles</h1>
          <div className="page-sub">{staff.length} members at {active.center.name}</div>
        </div>
        {can('staff.manage') && (
          <button className="btn btn-accent" onClick={() => setInviteOpen(true)}>
            <I.Plus size={14} /> Add staff
          </button>
        )}
      </div>

      <div className="search-bar mt-16 mb-16" style={{ maxWidth: 360 }}>
        <I.Search size={14} />
        <input placeholder="Search staff…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="table-wrap">
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr><th>Name</th><th>Title</th><th>Specialty</th><th>Roles</th><th>Email</th><th>Joined</th><th></th></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
              {!loading && filtered.length === 0 && <tr className="empty-row"><td colSpan={7}>No staff found.</td></tr>}
              {filtered.map((s) => (
                <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/staff/${s.id}`)}>
                  <td>
                    <div className="name-cell">
                      <Avatar name={s.full_name} initials={s.initials} color={s.color} />
                      <a className="row-link">{s.full_name}</a>
                    </div>
                  </td>
                  <td>{s.title ?? '—'}</td>
                  <td className="muted">{s.specialty ?? '—'}</td>
                  <td>
                    <div className="flex-row gap-6 flex-wrap">
                      {s.roles.map((r) => <RolePill key={r} role={r} />)}
                      {s.roles.length === 0 && <span className="muted text-sm">No roles</span>}
                    </div>
                  </td>
                  <td className="muted">{s.email}</td>
                  <td className="muted">{fmtDate(s.created_at)}</td>
                  <td>{!s.active && <span className="muted">disabled</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <InviteStaffModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onInvited={(msg) => {
          push(msg);
          setInviteOpen(false);
          load();
        }}
      />
    </div>
  );
}

function InviteStaffModal({
  open,
  onClose,
  onInvited,
}: {
  open: boolean;
  onClose: () => void;
  onInvited: (msg: string) => void;
}) {
  const { active } = useAuth();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [phone, setPhone] = useState('');
  const [roles, setRoles] = useState<Set<RoleKey>>(new Set(['viewer']));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggleRole = (r: RoleKey) => {
    setRoles((s) => {
      const next = new Set(s);
      if (next.has(r)) next.delete(r);
      else next.add(r);
      return next;
    });
  };

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/staff/invite?center=${active.center.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({
          email: email.trim(),
          full_name: name.trim(),
          title: title.trim() || undefined,
          specialty: specialty.trim() || undefined,
          phone: phone.trim() || undefined,
          roles: Array.from(roles),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? 'Invite failed');
        setBusy(false);
        return;
      }
      setBusy(false);
      onInvited(json.existed ? 'Staff added (user already had an account)' : 'Invite email sent');
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Network error');
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add staff member"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-accent"
            onClick={submit}
            disabled={busy || !email.trim() || !name.trim() || roles.size === 0}
          >
            {busy ? 'Sending…' : 'Send invite'}
          </button>
        </>
      }
    >
      <div className="row2">
        <div className="field">
          <label>Email *</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label>Full name *</label>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Attending Physician" />
        </div>
        <div className="field">
          <label>Specialty</label>
          <input value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="e.g. Cardiology" />
        </div>
      </div>
      <div className="field">
        <label>Phone</label>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="field">
        <label>Roles *</label>
        <div className="flex-row gap-6 flex-wrap">
          {ALL_ROLES.map((r) => (
            <button
              key={r}
              type="button"
              className={`chip ${roles.has(r) ? 'active' : ''}`}
              onClick={() => toggleRole(r)}
            >
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
        <span className="hint">Multiple roles compose; effective permissions are the union.</span>
      </div>
      {err && <div className="hint" style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
