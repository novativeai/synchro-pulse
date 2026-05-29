'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { I } from '@/components/ui/icons';
import { KV, KVRow } from '@/components/ui/kv';
import { Pill, RolePill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { RoleKey, Staff } from '@/lib/database.types';
import { ALL_PERMISSIONS, ALL_ROLES, ROLE_DESC, ROLE_LABEL, rolesToPermissions } from '@/lib/rbac';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate } from '@/lib/utils';
import { useAuth } from '@/store/auth';

export default function StaffDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active, can, refresh } = useAuth();
  const { push } = useToast();
  const [staff, setStaff] = useState<Staff | null>(null);
  const [roles, setRoles] = useState<Set<RoleKey>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    (async () => {
      const supabase = getSupabase();
      const [{ data: s }, { data: ra }] = await Promise.all([
        supabase.from('staff').select('*').eq('id', id).maybeSingle(),
        supabase.from('role_assignments').select('role').eq('staff_id', id),
      ]);
      if (cancelled) return;
      setStaff(s ?? null);
      setRoles(new Set((ra ?? []).map((r) => r.role)));
    })();
    return () => {
      cancelled = true;
    };
  }, [id, active]);

  const toggle = (r: RoleKey) => {
    setRoles((s) => {
      const next = new Set(s);
      if (next.has(r)) next.delete(r);
      else next.add(r);
      return next;
    });
  };

  const save = async () => {
    if (!staff) return;
    setSaving(true);
    const supabase = getSupabase();
    // Replace assignments
    await supabase.from('role_assignments').delete().eq('staff_id', staff.id);
    if (roles.size) {
      const inserts = Array.from(roles).map((r) => ({ staff_id: staff.id, role: r }));
      await supabase.from('role_assignments').insert(inserts);
    }
    audit({ action: 'role_change', entity: 'role_assignment', entityId: staff.id, metadata: { roles: Array.from(roles) } });
    push('Roles updated');
    setSaving(false);
    await refresh();
  };

  const toggleActive = async () => {
    if (!staff) return;
    const supabase = getSupabase();
    await supabase.from('staff').update({ active: !staff.active }).eq('id', staff.id);
    setStaff({ ...staff, active: !staff.active });
    audit({ action: 'update', entity: 'staff', entityId: staff.id, metadata: { active: !staff.active } });
    push(staff.active ? 'Staff disabled' : 'Staff enabled');
  };

  if (!active) return null;
  if (!staff) {
    return <div className="page"><div className="muted">Loading…</div></div>;
  }

  const perms = rolesToPermissions(Array.from(roles));
  const isAdmin = can('staff.manage');

  return (
    <div className="page">
      <div className="flex-row gap-8 mb-12">
        <button className="btn btn-ghost btn-sm" onClick={() => router.push('/staff')}>
          <I.ChevronL size={12} /> Back
        </button>
      </div>
      <div className="flex-row gap-16 mb-24">
        <Avatar name={staff.full_name} initials={staff.initials} size="lg" color={staff.color} />
        <div>
          <h1 className="page-title">{staff.full_name}</h1>
          <div className="muted text-sm mt-4">
            {staff.title ?? 'No title'} {staff.specialty ? `· ${staff.specialty}` : ''} · {staff.email}
            {staff.license_number && <> · License {staff.license_number}</>}
          </div>
          <div className="flex-row gap-6 mt-8">
            {Array.from(roles).map((r) => <RolePill key={r} role={r} />)}
            {!staff.active && <Pill variant="cancelled">Disabled</Pill>}
          </div>
        </div>
      </div>

      <div className="grid-detail">
        <div className="card">
          <div className="card-h"><h3>Profile</h3></div>
          <div className="card-b">
            <KV>
              <KVRow k="Joined" v={fmtDate(staff.created_at)} />
              <KVRow k="Phone" v={staff.phone ?? '—'} />
              <KVRow k="License" v={staff.license_number ?? '—'} />
              <KVRow k="Status" v={staff.active ? 'Active' : 'Disabled'} />
            </KV>
            {isAdmin && (
              <button className="btn btn-outline btn-sm mt-12" onClick={toggleActive}>
                {staff.active ? <><I.Lock size={13} /> Disable</> : <><I.Check size={13} /> Enable</>}
              </button>
            )}
          </div>
        </div>

        <div className="flex-col gap-16">
          <div className="card">
            <div className="card-h">
              <h3>Roles</h3>
              {isAdmin && <button className="btn btn-accent btn-sm" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save roles'}</button>}
            </div>
            <div className="card-b">
              <div className="grid-2">
                {ALL_ROLES.map((r) => (
                  <label key={r} className={`chip ${roles.has(r) ? 'active' : ''}`} style={{ height: 'auto', padding: '10px 12px', justifyContent: 'flex-start', cursor: isAdmin ? 'pointer' : 'not-allowed', opacity: isAdmin ? 1 : 0.7 }}>
                    <input
                      type="checkbox"
                      checked={roles.has(r)}
                      onChange={() => isAdmin && toggle(r)}
                      style={{ marginRight: 8 }}
                      disabled={!isAdmin}
                    />
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontWeight: 500 }}>{ROLE_LABEL[r]}</div>
                      <div className="muted text-sm">{ROLE_DESC[r]}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-h"><h3>Effective permissions</h3><span className="muted text-sm">{perms.size} granted</span></div>
            <div className="card-b">
              <div className="grid-3">
                {ALL_PERMISSIONS.map((p) => {
                  const has = perms.has(p);
                  return (
                    <div
                      key={p}
                      style={{
                        fontSize: 12.5,
                        padding: '6px 8px',
                        borderRadius: 6,
                        background: has ? 'var(--accent-soft)' : 'var(--surface-2)',
                        color: has ? 'var(--accent-ink)' : 'var(--ink-4)',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {has ? '✓ ' : '· '}{p}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
