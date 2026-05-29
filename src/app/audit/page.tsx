'use client';

import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import type { AuditEntry, Staff } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

export default function AuditPage() {
  const { active } = useAuth();
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [staff, setStaff] = useState<Map<string, Staff>>(new Map());
  const [filter, setFilter] = useState('');

  const load = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const { data } = await supabase
      .from('audit_log')
      .select('*')
      .eq('center_id', active.center.id)
      .order('occurred_at', { ascending: false })
      .limit(500);
    setRows(data ?? []);
    const ids = Array.from(new Set((data ?? []).map((r) => r.staff_id).filter((x): x is string => !!x)));
    if (ids.length) {
      const { data: s } = await supabase.from('staff').select('*').in('id', ids);
      setStaff(new Map((s ?? []).map((x) => [x.id, x])));
    }
  }, [active]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  const filtered = rows.filter((r) => {
    if (!filter.trim()) return true;
    const t = filter.toLowerCase();
    return r.action.includes(t) || r.entity.includes(t);
  });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Audit Log</h1>
          <div className="page-sub">{rows.length} entries · admin-only · HIPAA-style record of access and changes</div>
        </div>
      </div>

      <div className="search-bar mt-16 mb-16" style={{ maxWidth: 360 }}>
        <I.Search size={14} />
        <input placeholder="Filter by action or entity…" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      <div className="table-wrap">
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th><th>Entity ID</th></tr></thead>
            <tbody>
              {filtered.length === 0 && <tr className="empty-row"><td colSpan={5}>No audit entries yet.</td></tr>}
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="mono muted">{fmtDateTime(r.occurred_at)}</td>
                  <td>{r.staff_id ? staff.get(r.staff_id)?.full_name ?? r.staff_id.slice(0, 8) : '—'}</td>
                  <td><Pill variant="active">{r.action}</Pill></td>
                  <td>{r.entity}</td>
                  <td className="mono muted">{r.entity_id?.slice(0, 8) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
