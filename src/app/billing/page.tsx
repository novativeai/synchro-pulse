'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Invoice, InvoiceStatus, Patient } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate, fmtMoney, generateInvoiceNumber } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface Row extends Invoice {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn'> | null;
}

export default function BillingPage() {
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [filter, setFilter] = useState<InvoiceStatus | ''>('');

  const load = useMemo(() => async () => {
    if (!active) return;
    setLoading(true);
    const supabase = getSupabase();
    let q = supabase
      .from('invoices')
      .select('*, patient:patients(first_name, last_name, mrn)')
      .eq('center_id', active.center.id)
      .order('issued_at', { ascending: false })
      .limit(300);
    if (filter) q = q.eq('status', filter);
    const { data } = await q;
    setRows((data ?? []) as Row[]);
    setLoading(false);
  }, [active, filter]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  const outstanding = rows.filter((r) => ['sent', 'overdue', 'partial'].includes(r.status)).reduce((sum, r) => sum + (r.total - r.amount_paid), 0);
  const paidThisMonth = rows.filter((r) => r.status === 'paid' && new Date(r.issued_at).getMonth() === new Date().getMonth()).reduce((s, r) => s + r.total, 0);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Billing</h1>
          <div className="page-sub">{rows.length} invoices · {fmtMoney(outstanding)} outstanding</div>
        </div>
        {can('billing.write') && (
          <button className="btn btn-accent" onClick={() => setCreateOpen(true)}>
            <I.Plus size={14} /> New invoice
          </button>
        )}
      </div>

      <div className="grid-3 mt-16">
        <div className="kpi">
          <div className="k-label">Outstanding</div>
          <div className="k-value">{fmtMoney(outstanding)}</div>
        </div>
        <div className="kpi">
          <div className="k-label">Paid this month</div>
          <div className="k-value">{fmtMoney(paidThisMonth)}</div>
        </div>
        <div className="kpi">
          <div className="k-label">Invoices</div>
          <div className="k-value">{rows.length}</div>
        </div>
      </div>

      <div className="flex-row gap-6 flex-wrap mt-16 mb-16">
        <button className={`chip ${filter === '' ? 'active' : ''}`} onClick={() => setFilter('')}>All</button>
        {(['draft', 'sent', 'paid', 'partial', 'overdue', 'void'] as InvoiceStatus[]).map((s) => (
          <button key={s} className={`chip ${filter === s ? 'active' : ''}`} onClick={() => setFilter(s)}>{s}</button>
        ))}
      </div>

      <div className="table-wrap">
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Invoice</th><th>Patient</th><th>Status</th><th>Total</th><th>Paid</th><th>Due</th><th>Issued</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
              {!loading && rows.length === 0 && <tr className="empty-row"><td colSpan={7}>No invoices yet.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/billing/${r.id}`)}>
                  <td className="mono"><a className="row-link">{r.invoice_number}</a></td>
                  <td>{r.patient?.first_name} {r.patient?.last_name}</td>
                  <td><Pill variant={r.status}>{r.status}</Pill></td>
                  <td className="mono">{fmtMoney(r.total)}</td>
                  <td className="mono muted">{fmtMoney(r.amount_paid)}</td>
                  <td className="muted">{fmtDate(r.due_date)}</td>
                  <td className="muted">{fmtDate(r.issued_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <CreateInvoiceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          push('Invoice drafted');
          setCreateOpen(false);
          router.push(`/billing/${id}`);
        }}
      />
    </div>
  );
}

function CreateInvoiceModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { active } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientId, setPatientId] = useState('');
  const [num, setNum] = useState(generateInvoiceNumber());
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !active) return;
    setNum(generateInvoiceNumber());
    (async () => {
      const supabase = getSupabase();
      const { data } = await supabase.from('patients').select('*').eq('center_id', active.center.id).order('last_name');
      setPatients(data ?? []);
    })();
  }, [open, active]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('invoices')
      .insert({
        center_id: active.center.id,
        patient_id: patientId || null,
        invoice_number: num,
        due_date: dueDate || null,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error || !data) return;
    audit({ action: 'create', entity: 'invoice', entityId: data.id, metadata: { number: num } });
    onCreated(data.id);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New invoice"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !patientId}>{busy ? 'Saving…' : 'Create'}</button>
        </>
      }
    >
      <div className="row2">
        <div className="field">
          <label>Invoice number</label>
          <input className="mono" value={num} onChange={(e) => setNum(e.target.value)} />
        </div>
        <div className="field">
          <label>Due date</label>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Patient *</label>
        <select value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
          <option value="">Select…</option>
          {patients.map((p) => (<option key={p.id} value={p.id}>{p.last_name}, {p.first_name} · {p.mrn}</option>))}
        </select>
      </div>
    </Modal>
  );
}
