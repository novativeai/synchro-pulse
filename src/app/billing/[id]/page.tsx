'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Invoice, InvoiceItem, InvoiceStatus, Patient, Payment } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/utils';
import { useAuth } from '@/store/auth';

export default function InvoiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [newDesc, setNewDesc] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newPrice, setNewPrice] = useState('');
  const [newCpt, setNewCpt] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('card');

  const reload = async () => {
    const supabase = getSupabase();
    const [{ data: inv }, { data: it }, { data: pmts }] = await Promise.all([
      supabase.from('invoices').select('*').eq('id', id).maybeSingle(),
      supabase.from('invoice_items').select('*').eq('invoice_id', id).order('id'),
      supabase.from('payments').select('*').eq('invoice_id', id).order('received_at', { ascending: false }),
    ]);
    setInvoice(inv ?? null);
    setItems(it ?? []);
    setPayments(pmts ?? []);
    if (inv?.patient_id) {
      const { data: p } = await supabase.from('patients').select('*').eq('id', inv.patient_id).maybeSingle();
      setPatient(p ?? null);
    }
  };

  useEffect(() => {
    if (!active) return;
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, active]);

  const recomputeTotals = async () => {
    if (!invoice) return;
    const subtotal = items.reduce((s, i) => s + Number(i.total), 0);
    const total = subtotal + Number(invoice.tax);
    const amount_paid = payments.reduce((s, p) => s + Number(p.amount), 0);
    let status: InvoiceStatus = invoice.status;
    if (status !== 'void' && status !== 'draft') {
      if (amount_paid >= total) status = 'paid';
      else if (amount_paid > 0) status = 'partial';
      else if (invoice.due_date && new Date(invoice.due_date) < new Date()) status = 'overdue';
    }
    const supabase = getSupabase();
    await supabase.from('invoices').update({ subtotal, total, amount_paid, status }).eq('id', invoice.id);
    setInvoice({ ...invoice, subtotal, total, amount_paid, status });
  };

  const addItem = async () => {
    if (!invoice || !newDesc.trim() || !newPrice) return;
    const supabase = getSupabase();
    const qty = parseInt(newQty) || 1;
    const price = parseFloat(newPrice);
    const total = qty * price;
    const { data } = await supabase
      .from('invoice_items')
      .insert({
        invoice_id: invoice.id,
        description: newDesc.trim(),
        quantity: qty,
        unit_price: price,
        total,
        cpt_code: newCpt.trim() || null,
      })
      .select()
      .single();
    if (data) {
      setItems((s) => [...s, data]);
      setNewDesc('');
      setNewQty('1');
      setNewPrice('');
      setNewCpt('');
      audit({ action: 'update', entity: 'invoice', entityId: invoice.id, metadata: { added_item: data.id } });
      setTimeout(recomputeTotals, 50);
    }
  };

  const removeItem = async (itemId: string) => {
    const supabase = getSupabase();
    await supabase.from('invoice_items').delete().eq('id', itemId);
    setItems((s) => s.filter((i) => i.id !== itemId));
    if (invoice) audit({ action: 'update', entity: 'invoice', entityId: invoice.id, metadata: { removed_item: itemId } });
    setTimeout(recomputeTotals, 50);
  };

  const recordPayment = async () => {
    if (!invoice || !payAmount) return;
    const supabase = getSupabase();
    const amt = parseFloat(payAmount);
    const { data } = await supabase
      .from('payments')
      .insert({ invoice_id: invoice.id, center_id: invoice.center_id, amount: amt, method: payMethod })
      .select()
      .single();
    if (data) {
      setPayments((s) => [data, ...s]);
      setPayAmount('');
      audit({ action: 'create', entity: 'payment', entityId: data.id, metadata: { invoice_id: invoice.id, amount: amt } });
      setTimeout(recomputeTotals, 50);
      push('Payment recorded');
    }
  };

  const sendInvoice = async () => {
    if (!invoice) return;
    const supabase = getSupabase();
    await supabase.from('invoices').update({ status: 'sent' }).eq('id', invoice.id);
    setInvoice({ ...invoice, status: 'sent' });
    audit({ action: 'update', entity: 'invoice', entityId: invoice.id, metadata: { status: 'sent' } });
    push('Marked as sent');
  };

  const voidInvoice = async () => {
    if (!invoice) return;
    const supabase = getSupabase();
    await supabase.from('invoices').update({ status: 'void' }).eq('id', invoice.id);
    setInvoice({ ...invoice, status: 'void' });
    audit({ action: 'update', entity: 'invoice', entityId: invoice.id, metadata: { status: 'void' } });
    push('Invoice voided');
  };

  if (!active) return null;
  if (!invoice) return <div className="page"><div className="muted">Loading…</div></div>;

  const balance = Number(invoice.total) - Number(invoice.amount_paid);

  return (
    <div className="page">
      <div className="flex-row gap-8 mb-12">
        <button className="btn btn-ghost btn-sm" onClick={() => router.push('/billing')}>
          <I.ChevronL size={12} /> Billing
        </button>
        <Pill variant={invoice.status}>{invoice.status}</Pill>
      </div>

      <div className="flex-row justify-between items-start mb-24">
        <div>
          <h1 className="page-title">{invoice.invoice_number}</h1>
          <div className="muted text-sm">
            Issued {fmtDate(invoice.issued_at)}{invoice.due_date ? ` · Due ${fmtDate(invoice.due_date)}` : ''}
            {patient && ` · ${patient.first_name} ${patient.last_name}`}
          </div>
        </div>
        <div className="flex-row gap-8">
          {invoice.status === 'draft' && can('billing.write') && (
            <button className="btn btn-accent" onClick={sendInvoice}><I.Send size={13} /> Send</button>
          )}
          {invoice.status !== 'void' && can('billing.write') && (
            <button className="btn btn-outline" onClick={voidInvoice}>Void</button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-h"><h3>Line items · {items.length}</h3></div>
        <table className="data">
          <thead><tr><th>Description</th><th>CPT</th><th>Qty</th><th>Unit price</th><th>Total</th><th></th></tr></thead>
          <tbody>
            {items.length === 0 && <tr className="empty-row"><td colSpan={6}>No line items yet.</td></tr>}
            {items.map((i) => (
              <tr key={i.id}>
                <td>{i.description}</td>
                <td className="mono muted">{i.cpt_code ?? '—'}</td>
                <td>{i.quantity}</td>
                <td className="mono">{fmtMoney(Number(i.unit_price))}</td>
                <td className="mono">{fmtMoney(Number(i.total))}</td>
                <td>
                  {can('billing.write') && invoice.status === 'draft' && (
                    <button className="icon-btn" onClick={() => removeItem(i.id)} data-tip="Remove"><I.X size={13} /></button>
                  )}
                </td>
              </tr>
            ))}
            {can('billing.write') && invoice.status === 'draft' && (
              <tr>
                <td><input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="e.g. Office visit, level 3" style={{ width: '100%', border: '1px solid var(--line-2)', borderRadius: 6, padding: '6px 8px' }} /></td>
                <td><input className="mono" value={newCpt} onChange={(e) => setNewCpt(e.target.value)} placeholder="99213" style={{ width: 90, border: '1px solid var(--line-2)', borderRadius: 6, padding: '6px 8px' }} /></td>
                <td><input type="number" value={newQty} onChange={(e) => setNewQty(e.target.value)} style={{ width: 60, border: '1px solid var(--line-2)', borderRadius: 6, padding: '6px 8px' }} /></td>
                <td><input type="number" step="0.01" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} style={{ width: 100, border: '1px solid var(--line-2)', borderRadius: 6, padding: '6px 8px' }} /></td>
                <td></td>
                <td><button className="btn btn-outline btn-sm" onClick={addItem}><I.Plus size={12} /> Add</button></td>
              </tr>
            )}
          </tbody>
        </table>
        <div style={{ padding: '14px 20px', borderTop: '1px solid var(--line)', textAlign: 'right' }}>
          <div style={{ fontSize: 13 }}><span className="muted">Subtotal: </span>{fmtMoney(Number(invoice.subtotal))}</div>
          <div style={{ fontSize: 13 }}><span className="muted">Tax: </span>{fmtMoney(Number(invoice.tax))}</div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 4 }}>{fmtMoney(Number(invoice.total))}</div>
          {invoice.amount_paid > 0 && <div className="muted text-sm">Paid: {fmtMoney(Number(invoice.amount_paid))} · Balance: {fmtMoney(balance)}</div>}
        </div>
      </div>

      {invoice.status !== 'void' && can('billing.write') && (
        <div className="card mt-16">
          <div className="card-h"><h3>Payments · {payments.length}</h3></div>
          <div className="card-b">
            <div className="row3">
              <div className="field"><label>Amount</label><input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>
              <div className="field">
                <label>Method</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  <option value="card">Card</option>
                  <option value="cash">Cash</option>
                  <option value="insurance">Insurance</option>
                  <option value="bank_transfer">Bank transfer</option>
                </select>
              </div>
              <div className="field">
                <label>&nbsp;</label>
                <button className="btn btn-accent" onClick={recordPayment} disabled={!payAmount}>Record</button>
              </div>
            </div>
          </div>
          <table className="data">
            <thead><tr><th>When</th><th>Method</th><th>Amount</th></tr></thead>
            <tbody>
              {payments.length === 0 && <tr className="empty-row"><td colSpan={3}>No payments yet.</td></tr>}
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="mono muted">{fmtDateTime(p.received_at)}</td>
                  <td>{p.method}</td>
                  <td className="mono">{fmtMoney(Number(p.amount))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
