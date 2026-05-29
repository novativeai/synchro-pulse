'use client';

import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type {
  Medication,
  PharmacyDispense,
  PharmacyInventoryItem,
  Prescription,
  Staff,
} from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface InvRow extends PharmacyInventoryItem {
  medication?: Pick<Medication, 'name' | 'strength' | 'form' | 'controlled'> | null;
}

interface DispRow extends PharmacyDispense {
  medication?: Pick<Medication, 'name' | 'strength'> | null;
}

type TabKey = 'inventory' | 'dispenses';

export default function PharmacyPage() {
  const { active, can } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<TabKey>('inventory');
  const [inventory, setInventory] = useState<InvRow[]>([]);
  const [dispenses, setDispenses] = useState<DispRow[]>([]);
  const [editItem, setEditItem] = useState<InvRow | null>(null);
  const [dispenseOpen, setDispenseOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const load = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: inv }, { data: disp }] = await Promise.all([
      supabase
        .from('pharmacy_inventory')
        .select('*, medication:medications(name, strength, form, controlled)')
        .eq('center_id', active.center.id)
        .order('updated_at', { ascending: false }),
      supabase
        .from('pharmacy_dispenses')
        .select('*, medication:medications(name, strength)')
        .eq('center_id', active.center.id)
        .order('dispensed_at', { ascending: false })
        .limit(100),
    ]);
    setInventory((inv ?? []) as InvRow[]);
    setDispenses((disp ?? []) as DispRow[]);
  }, [active]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  const lowStock = inventory.filter((i) => i.stock_count <= i.reorder_level);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Pharmacy</h1>
          <div className="page-sub">{inventory.length} SKUs · {lowStock.length} low stock · {dispenses.length} recent dispenses</div>
        </div>
        <div className="flex-row gap-8">
          {can('pharmacy.dispense') && (
            <button className="btn btn-outline" onClick={() => setDispenseOpen(true)}>
              <I.Send size={13} /> Dispense
            </button>
          )}
          {can('pharmacy.manage') && (
            <button className="btn btn-accent" onClick={() => setAddOpen(true)}>
              <I.Plus size={14} /> Add stock
            </button>
          )}
        </div>
      </div>

      <div className="pill-tabs mt-16 mb-16">
        <button className={`pill-tab ${tab === 'inventory' ? 'active' : ''}`} onClick={() => setTab('inventory')}>Inventory</button>
        <button className={`pill-tab ${tab === 'dispenses' ? 'active' : ''}`} onClick={() => setTab('dispenses')}>Dispenses</button>
      </div>

      {tab === 'inventory' && (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>Medication</th><th>Stock</th><th>Reorder ≤</th><th>Cost</th><th>Price</th><th>Expires</th><th>Updated</th><th></th></tr></thead>
              <tbody>
                {inventory.length === 0 && <tr className="empty-row"><td colSpan={8}>No inventory yet — add stock to get started.</td></tr>}
                {inventory.map((r) => {
                  const low = r.stock_count <= r.reorder_level;
                  return (
                    <tr key={r.id}>
                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {r.medication?.name} {r.medication?.controlled && <Pill variant="urgent">Controlled</Pill>}
                        </div>
                        <div className="muted text-sm">{r.medication?.form} · {r.medication?.strength}</div>
                      </td>
                      <td><span style={{ color: low ? 'var(--danger)' : 'inherit', fontWeight: low ? 600 : 400 }}>{r.stock_count}</span></td>
                      <td className="muted">{r.reorder_level}</td>
                      <td>{fmtMoney(r.unit_cost)}</td>
                      <td>{fmtMoney(r.unit_price)}</td>
                      <td className="muted">{fmtDate(r.expires_at)}</td>
                      <td className="muted">{fmtDate(r.updated_at)}</td>
                      <td>
                        {can('pharmacy.manage') && (
                          <button className="btn btn-outline btn-sm" onClick={() => setEditItem(r)}>Edit</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'dispenses' && (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>When</th><th>Medication</th><th>Quantity</th></tr></thead>
              <tbody>
                {dispenses.length === 0 && <tr className="empty-row"><td colSpan={3}>No dispenses recorded yet.</td></tr>}
                {dispenses.map((d) => (
                  <tr key={d.id}>
                    <td className="mono muted">{fmtDateTime(d.dispensed_at)}</td>
                    <td>{d.medication?.name} {d.medication?.strength}</td>
                    <td>{d.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <EditInventoryModal item={editItem} onClose={() => setEditItem(null)} onSaved={() => { push('Saved'); setEditItem(null); load(); }} />
      <AddStockModal open={addOpen} onClose={() => setAddOpen(false)} onSaved={() => { push('Stock added'); setAddOpen(false); load(); }} />
      <DispenseModal
        open={dispenseOpen}
        onClose={() => setDispenseOpen(false)}
        onDone={() => { push('Dispense recorded'); setDispenseOpen(false); load(); }}
      />
    </div>
  );
}

function EditInventoryModal({
  item,
  onClose,
  onSaved,
}: {
  item: InvRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [stock, setStock] = useState('');
  const [reorder, setReorder] = useState('');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [expires, setExpires] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (item) {
      setStock(String(item.stock_count));
      setReorder(String(item.reorder_level));
      setCost(item.unit_cost?.toString() ?? '');
      setPrice(item.unit_price?.toString() ?? '');
      setExpires(item.expires_at ?? '');
    }
  }, [item]);

  if (!item) return null;
  const submit = async () => {
    setBusy(true);
    const supabase = getSupabase();
    await supabase.from('pharmacy_inventory').update({
      stock_count: parseInt(stock) || 0,
      reorder_level: parseInt(reorder) || 0,
      unit_cost: cost ? parseFloat(cost) : null,
      unit_price: price ? parseFloat(price) : null,
      expires_at: expires || null,
      updated_at: new Date().toISOString(),
    }).eq('id', item.id);
    setBusy(false);
    audit({ action: 'update', entity: 'pharmacy_inventory', entityId: item.id });
    onSaved();
  };

  return (
    <Modal
      open={!!item}
      onClose={onClose}
      title={`Edit ${item.medication?.name}`}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <div className="row2">
        <div className="field"><label>Stock count</label><input type="number" value={stock} onChange={(e) => setStock(e.target.value)} /></div>
        <div className="field"><label>Reorder level</label><input type="number" value={reorder} onChange={(e) => setReorder(e.target.value)} /></div>
      </div>
      <div className="row2">
        <div className="field"><label>Unit cost</label><input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
        <div className="field"><label>Unit price</label><input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
      </div>
      <div className="field"><label>Expires</label><input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></div>
    </Modal>
  );
}

function AddStockModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { active } = useAuth();
  const [meds, setMeds] = useState<Medication[]>([]);
  const [medId, setMedId] = useState('');
  const [stock, setStock] = useState('100');
  const [reorder, setReorder] = useState('20');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const { data } = await getSupabase().from('medications').select('*').order('name');
      setMeds(data ?? []);
    })();
  }, [open]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    const supabase = getSupabase();
    await supabase
      .from('pharmacy_inventory')
      .upsert({
        center_id: active.center.id,
        medication_id: medId,
        stock_count: parseInt(stock) || 0,
        reorder_level: parseInt(reorder) || 0,
        unit_cost: cost ? parseFloat(cost) : null,
        unit_price: price ? parseFloat(price) : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'center_id,medication_id' });
    setBusy(false);
    audit({ action: 'create', entity: 'pharmacy_inventory', metadata: { medication_id: medId, stock: parseInt(stock) || 0 } });
    onSaved();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add to inventory"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !medId}>{busy ? 'Saving…' : 'Add'}</button>
        </>
      }
    >
      <div className="field">
        <label>Medication *</label>
        <select value={medId} onChange={(e) => setMedId(e.target.value)} required>
          <option value="">Select…</option>
          {meds.map((m) => (<option key={m.id} value={m.id}>{m.name} ({m.strength ?? '—'})</option>))}
        </select>
      </div>
      <div className="row2">
        <div className="field"><label>Stock</label><input type="number" value={stock} onChange={(e) => setStock(e.target.value)} /></div>
        <div className="field"><label>Reorder level</label><input type="number" value={reorder} onChange={(e) => setReorder(e.target.value)} /></div>
      </div>
      <div className="row2">
        <div className="field"><label>Unit cost</label><input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
        <div className="field"><label>Unit price</label><input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
      </div>
    </Modal>
  );
}

interface DispenseRx extends Prescription {
  medication?: Pick<Medication, 'name' | 'strength' | 'controlled'> | null;
  patient?: { first_name: string; last_name: string; mrn: string; deceased: boolean } | null;
}

function DispenseModal({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { active } = useAuth();
  const [rxs, setRxs] = useState<DispenseRx[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [rxId, setRxId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [witnessId, setWitnessId] = useState('');
  const [deaLog, setDeaLog] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !active) return;
    (async () => {
      const supabase = getSupabase();
      const [{ data: rx }, { data: st }] = await Promise.all([
        supabase
          .from('prescriptions')
          .select('*, medication:medications(name, strength, controlled), patient:patients(first_name, last_name, mrn, deceased)')
          .eq('center_id', active.center.id)
          .eq('status', 'active')
          .order('prescribed_at', { ascending: false }),
        supabase
          .from('staff')
          .select('*')
          .eq('center_id', active.center.id)
          .eq('active', true)
          .neq('id', active.staff.id)
          .order('full_name'),
      ]);
      setRxs(((rx ?? []) as DispenseRx[]).filter((r) => !r.patient?.deceased));
      setStaff(st ?? []);
      setRxId('');
      setQuantity('1');
      setWitnessId('');
      setDeaLog('');
      setErr(null);
    })();
  }, [open, active]);

  const selectedRx = rxs.find((r) => r.id === rxId);
  const controlled = Boolean(selectedRx?.medication?.controlled);

  const submit = async () => {
    if (!active || !selectedRx) return;
    if (controlled && !witnessId) {
      setErr('Schedule II / controlled substances require a second-staff witness.');
      return;
    }
    if (controlled && !deaLog.trim()) {
      setErr('DEA log number is required for controlled-substance dispensing.');
      return;
    }
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const qty = parseInt(quantity) || 1;
    const { data: dispense, error } = await supabase.from('pharmacy_dispenses').insert({
      center_id: active.center.id,
      prescription_id: selectedRx.id,
      patient_id: selectedRx.patient_id,
      medication_id: selectedRx.medication_id,
      dispensed_by: active.staff.id,
      witnessed_by: controlled ? witnessId : null,
      dea_log_number: controlled ? deaLog.trim() : null,
      quantity: qty,
    }).select('id').single();
    if (error || !dispense) {
      setErr(error?.message ?? 'Could not record dispense');
      setBusy(false);
      return;
    }
    audit({
      action: 'dispense',
      entity: 'pharmacy_dispense',
      entityId: dispense.id,
      metadata: { prescription_id: selectedRx.id, quantity: qty, controlled, witness: witnessId || null, dea_log: deaLog || null },
    });
    // Decrement inventory.
    if (selectedRx.medication_id) {
      const { data: inv } = await supabase
        .from('pharmacy_inventory')
        .select('id, stock_count')
        .eq('center_id', active.center.id)
        .eq('medication_id', selectedRx.medication_id)
        .maybeSingle();
      if (inv) {
        await supabase
          .from('pharmacy_inventory')
          .update({ stock_count: Math.max(0, inv.stock_count - qty), updated_at: new Date().toISOString() })
          .eq('id', inv.id);
      }
    }
    setBusy(false);
    onDone();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dispense prescription"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !rxId}>{busy ? 'Saving…' : controlled ? 'Dispense (with witness)' : 'Dispense'}</button>
        </>
      }
    >
      <div className="field">
        <label>Prescription *</label>
        <select value={rxId} onChange={(e) => setRxId(e.target.value)} required>
          <option value="">Select active prescription…</option>
          {rxs.map((r) => (
            <option key={r.id} value={r.id}>
              {r.patient?.last_name}, {r.patient?.first_name} · {r.medication?.name ?? '—'} {r.medication?.strength ? `(${r.medication.strength})` : ''} · {r.dose} {r.frequency}
              {r.medication?.controlled && ' · CONTROLLED'}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Quantity dispensed</label>
        <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </div>
      {controlled && (
        <>
          <div className="card-b" style={{ background: 'var(--pulse-soft)', padding: 12, borderRadius: 8, color: 'var(--pulse-ink)' }}>
            <strong>Controlled substance:</strong> Schedule II requires a witness staff member and DEA log entry.
            Both staff IDs and a timestamp are immutably recorded for audit.
          </div>
          <div className="row2">
            <div className="field">
              <label>Witness *</label>
              <select value={witnessId} onChange={(e) => setWitnessId(e.target.value)} required>
                <option value="">Select witness…</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name} {s.title ? `· ${s.title}` : ''}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>DEA log # *</label>
              <input className="mono" value={deaLog} onChange={(e) => setDeaLog(e.target.value)} placeholder="Per-day controlled log entry" />
            </div>
          </div>
        </>
      )}
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
