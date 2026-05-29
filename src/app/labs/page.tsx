'use client';

import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { LabOrder, LabStatus, LabTest, Patient } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { abnormalFlag, fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface Row extends LabOrder {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn'> | null;
  test?: Pick<LabTest, 'name' | 'unit' | 'ref_low' | 'ref_high' | 'category'> | null;
}

type TabKey = 'pending' | 'resulted' | 'all';

export default function LabsPage() {
  const { active, can } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<TabKey>('pending');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [orderOpen, setOrderOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState<Row | null>(null);

  const load = useMemo(() => async () => {
    if (!active) return;
    setLoading(true);
    const supabase = getSupabase();
    let query = supabase
      .from('lab_orders')
      .select('*, patient:patients(first_name, last_name, mrn), test:lab_tests(name, unit, ref_low, ref_high, category)')
      .eq('center_id', active.center.id)
      .order('ordered_at', { ascending: false })
      .limit(300);
    if (tab === 'pending') query = query.in('status', ['ordered', 'collected', 'in_progress']);
    if (tab === 'resulted') query = query.eq('status', 'resulted');
    const { data } = await query;
    setRows((data ?? []) as Row[]);
    setLoading(false);
  }, [active, tab]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Laboratory</h1>
          <div className="page-sub">Test orders, results, abnormal flags</div>
        </div>
        {can('labs.order') && (
          <button className="btn btn-accent" onClick={() => setOrderOpen(true)}>
            <I.Plus size={14} /> Order test
          </button>
        )}
      </div>

      <div className="pill-tabs mt-16 mb-16">
        <button className={`pill-tab ${tab === 'pending' ? 'active' : ''}`} onClick={() => setTab('pending')}>Pending</button>
        <button className={`pill-tab ${tab === 'resulted' ? 'active' : ''}`} onClick={() => setTab('resulted')}>Resulted</button>
        <button className={`pill-tab ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')}>All</button>
      </div>

      <div className="table-wrap">
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Test</th><th>Patient</th><th>Ordered</th><th>Status</th><th>Value</th><th>Ref</th><th>Flag</th><th></th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
              {!loading && rows.length === 0 && <tr className="empty-row"><td colSpan={8}>No lab orders in this view.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><div style={{ fontWeight: 500 }}>{r.test?.name ?? r.test_code}</div><div className="muted text-sm mono">{r.test_code}</div></td>
                  <td>{r.patient?.first_name} {r.patient?.last_name} <span className="muted text-sm mono">{r.patient?.mrn}</span></td>
                  <td className="muted">{fmtDateTime(r.ordered_at)}</td>
                  <td><Pill variant={r.status}>{r.status}</Pill></td>
                  <td>{r.value != null ? `${r.value} ${r.unit ?? r.test?.unit ?? ''}` : (r.value_text ?? '—')}</td>
                  <td className="muted text-sm">{r.test?.ref_low != null || r.test?.ref_high != null ? `${r.test?.ref_low ?? ''}–${r.test?.ref_high ?? ''}` : '—'}</td>
                  <td>{r.abnormal_flag ? <Pill variant={flagPillVariant(r.abnormal_flag)}>{r.abnormal_flag}</Pill> : (r.status === 'resulted' ? <Pill variant="normal">N</Pill> : '')}</td>
                  <td>
                    {r.status !== 'resulted' && can('labs.result') && (
                      <button className="btn btn-outline btn-sm" onClick={() => setResultOpen(r)}>Enter result</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <OrderLabModal
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        onOrdered={() => { push('Lab ordered'); setOrderOpen(false); load(); }}
      />
      <ResultModal
        order={resultOpen}
        onClose={() => setResultOpen(null)}
        onSaved={() => { push('Result recorded'); setResultOpen(null); load(); }}
      />
    </div>
  );
}

function flagPillVariant(flag: string) {
  if (flag === 'L') return 'low';
  if (flag === 'H') return 'high';
  if (flag === 'LL' || flag === 'HH') return 'llhh';
  return 'normal';
}

function OrderLabModal({
  open,
  onClose,
  onOrdered,
}: {
  open: boolean;
  onClose: () => void;
  onOrdered: () => void;
}) {
  const { active } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [tests, setTests] = useState<LabTest[]>([]);
  const [patientId, setPatientId] = useState('');
  const [testCode, setTestCode] = useState('');
  const [priority, setPriority] = useState('routine');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !active) return;
    (async () => {
      const supabase = getSupabase();
      const [{ data: p }, { data: t }] = await Promise.all([
        supabase.from('patients').select('*').eq('center_id', active.center.id).order('last_name'),
        supabase.from('lab_tests').select('*').order('category, name'),
      ]);
      setPatients(p ?? []);
      setTests(t ?? []);
    })();
  }, [open, active]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data, error } = await supabase.from('lab_orders').insert({
      center_id: active.center.id,
      patient_id: patientId,
      ordered_by: active.staff.id,
      test_code: testCode,
      priority,
      notes: notes.trim() || null,
    }).select('id').single();
    setBusy(false);
    if (error) {
      setErr(error.message);
      return;
    }
    audit({ action: 'create', entity: 'lab_order', entityId: data?.id ?? null, metadata: { test_code: testCode, patient_id: patientId } });
    onOrdered();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Order lab test"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !patientId || !testCode}>{busy ? 'Saving…' : 'Order'}</button>
        </>
      }
    >
      <div className="field">
        <label>Patient *</label>
        <select value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
          <option value="">Select…</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>{p.last_name}, {p.first_name} · {p.mrn}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Test *</label>
        <select value={testCode} onChange={(e) => setTestCode(e.target.value)} required>
          <option value="">Select…</option>
          {tests.map((t) => (
            <option key={t.code} value={t.code}>{t.category} — {t.name} ({t.code})</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Priority</label>
        <select value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="routine">Routine</option>
          <option value="urgent">Urgent</option>
          <option value="stat">STAT</option>
        </select>
      </div>
      <div className="field">
        <label>Notes</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}

function ResultModal({
  order,
  onClose,
  onSaved,
}: {
  order: Row | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { active } = useAuth();
  const [value, setValue] = useState('');
  const [valueText, setValueText] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<LabStatus>('resulted');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (order) {
      setValue('');
      setValueText('');
      setNotes('');
      setStatus('resulted');
    }
  }, [order]);

  if (!order || !active) return null;

  const submit = async () => {
    setBusy(true);
    const supabase = getSupabase();
    const numericValue = value.trim() === '' ? null : parseFloat(value);
    const flag = numericValue != null ? abnormalFlag(numericValue, order.test?.ref_low ?? null, order.test?.ref_high ?? null) : null;
    await supabase
      .from('lab_orders')
      .update({
        value: numericValue,
        value_text: valueText.trim() || null,
        unit: order.test?.unit ?? null,
        abnormal_flag: flag,
        notes: notes.trim() || null,
        status,
        resulted_at: new Date().toISOString(),
        resulted_by: active.staff.id,
      })
      .eq('id', order.id);
    setBusy(false);
    audit({ action: 'update', entity: 'lab_order', entityId: order.id, metadata: { flag, status } });
    onSaved();
  };

  return (
    <Modal
      open={!!order}
      onClose={onClose}
      title={`Enter result · ${order.test?.name ?? order.test_code}`}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save result'}</button>
        </>
      }
    >
      <div className="muted text-sm mb-8">
        Patient: {order.patient?.first_name} {order.patient?.last_name} · {order.patient?.mrn}
      </div>
      <div className="row2">
        <div className="field">
          <label>Numeric value ({order.test?.unit ?? '—'})</label>
          <input type="number" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} />
          {order.test?.ref_low != null && order.test?.ref_high != null && (
            <span className="hint">Ref: {order.test.ref_low}–{order.test.ref_high} {order.test.unit}</span>
          )}
        </div>
        <div className="field">
          <label>Text value</label>
          <input value={valueText} onChange={(e) => setValueText(e.target.value)} placeholder="e.g. Positive, Negative" />
        </div>
      </div>
      <div className="field">
        <label>Status</label>
        <select value={status} onChange={(e) => setStatus(e.target.value as LabStatus)}>
          <option value="resulted">Resulted</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
      <div className="field">
        <label>Notes</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </Modal>
  );
}
