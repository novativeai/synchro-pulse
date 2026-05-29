'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Vaccine, VaccineLot } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate, fmtMoney } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface LotRow extends VaccineLot {
  vaccine?: Pick<Vaccine, 'name' | 'short_name' | 'vaccine_group'> | null;
}

interface RecentAdmin {
  id: string;
  administered_at: string;
  dose_number: number;
  vaccine_id: string;
  patient_id: string;
  vaccine?: Pick<Vaccine, 'short_name' | 'name'> | null;
  patient?: { first_name: string; last_name: string; mrn: string } | null;
}

type TabKey = 'inventory' | 'recent';

export default function ImmunizationsPage() {
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<TabKey>('inventory');
  const [lots, setLots] = useState<LotRow[]>([]);
  const [vaccines, setVaccines] = useState<Vaccine[]>([]);
  const [recent, setRecent] = useState<RecentAdmin[]>([]);
  const [addLotOpen, setAddLotOpen] = useState(false);
  // Capture "now" once per render so expiry derivations are pure.
  const [nowMs] = useState(() => Date.now());

  const load = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: lotData }, { data: vac }, { data: rec }] = await Promise.all([
      supabase
        .from('vaccine_lots')
        .select('*, vaccine:vaccines(name, short_name, vaccine_group)')
        .eq('center_id', active.center.id)
        .order('expires_at', { ascending: true, nullsFirst: false }),
      supabase.from('vaccines').select('*').order('vaccine_group, short_name'),
      supabase
        .from('immunizations')
        .select('id, administered_at, dose_number, vaccine_id, patient_id, vaccine:vaccines(short_name, name), patient:patients(first_name, last_name, mrn)')
        .eq('center_id', active.center.id)
        .order('administered_at', { ascending: false })
        .limit(50),
    ]);
    setLots((lotData ?? []) as LotRow[]);
    setVaccines(vac ?? []);
    setRecent((rec ?? []) as RecentAdmin[]);
  }, [active]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  const now = nowMs;
  const totalDoses = lots.reduce((s, l) => s + l.doses_remaining, 0);
  const expiringSoon = lots.filter((l) => {
    if (!l.expires_at) return false;
    const d = new Date(l.expires_at).getTime() - now;
    return d > 0 && d < 60 * 24 * 3600 * 1000; // 60 days
  });
  const expired = lots.filter((l) => l.expires_at && new Date(l.expires_at).getTime() < now);
  const lowLots = lots.filter((l) => l.doses_initial > 0 && l.doses_remaining > 0 && l.doses_remaining / l.doses_initial < 0.2);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Immunizations</h1>
          <div className="page-sub">{lots.length} lots · {totalDoses} doses on hand · {vaccines.length} vaccines in catalog</div>
        </div>
        {can('immunizations.manage') && (
          <button className="btn btn-accent" onClick={() => setAddLotOpen(true)}>
            <I.Plus size={14} /> Add lot
          </button>
        )}
      </div>

      <div className="grid-4 mt-16">
        <KpiTile label="Doses on hand" value={totalDoses} />
        <KpiTile label="Lots" value={lots.length} />
        <KpiTile label="Expiring < 60d" value={expiringSoon.length} accent={expiringSoon.length > 0 ? 'var(--warn)' : undefined} />
        <KpiTile label="Expired (pull)" value={expired.length} accent={expired.length > 0 ? 'var(--danger)' : undefined} />
      </div>

      {(expired.length > 0 || expiringSoon.length > 0 || lowLots.length > 0) && (
        <div className="card mt-16" style={{ borderColor: 'var(--warn-soft)' }}>
          <div className="card-h">
            <h3 style={{ color: 'var(--warn)' }}><I.AlertTriangle size={14} /> Inventory alerts</h3>
          </div>
          <div className="card-b">
            {expired.length > 0 && (
              <div className="mb-8 text-sm">
                <Pill variant="cancelled">expired</Pill> {expired.length} lot(s) past expiry — quarantine + dispose
              </div>
            )}
            {expiringSoon.length > 0 && (
              <div className="mb-8 text-sm">
                <Pill variant="amended">expiring</Pill> {expiringSoon.length} lot(s) expire within 60 days
              </div>
            )}
            {lowLots.length > 0 && (
              <div className="text-sm">
                <Pill variant="urgent">low</Pill> {lowLots.length} lot(s) under 20% remaining
              </div>
            )}
          </div>
        </div>
      )}

      <div className="pill-tabs mt-16 mb-16">
        <button className={`pill-tab ${tab === 'inventory' ? 'active' : ''}`} onClick={() => setTab('inventory')}>Lots / inventory</button>
        <button className={`pill-tab ${tab === 'recent' ? 'active' : ''}`} onClick={() => setTab('recent')}>Recent administrations</button>
      </div>

      {tab === 'inventory' && (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>Vaccine</th><th>Lot #</th><th>Expires</th><th>Doses</th><th>Initial</th><th>Cost / dose</th><th>Received</th></tr></thead>
              <tbody>
                {lots.length === 0 && <tr className="empty-row"><td colSpan={7}>No lots on hand. Add a lot to begin tracking vaccine inventory.</td></tr>}
                {lots.map((l) => {
                  const expSoon = l.expires_at && new Date(l.expires_at).getTime() - now < 60 * 24 * 3600 * 1000;
                  const exp = l.expires_at && new Date(l.expires_at).getTime() < now;
                  return (
                    <tr key={l.id}>
                      <td>
                        <div style={{ fontWeight: 500 }}>{l.vaccine?.short_name ?? l.vaccine?.name}</div>
                        <div className="muted text-sm">{l.vaccine?.vaccine_group}</div>
                      </td>
                      <td className="mono">{l.lot_number}</td>
                      <td className={exp ? '' : ''}>
                        {l.expires_at ? fmtDate(l.expires_at) : '—'}
                        {exp && <Pill variant="cancelled" className="mt-4">expired</Pill>}
                        {!exp && expSoon && <span className="muted text-sm"> · soon</span>}
                      </td>
                      <td style={{ fontWeight: 500 }}>{l.doses_remaining}</td>
                      <td className="muted">{l.doses_initial}</td>
                      <td className="muted">{fmtMoney(l.unit_cost)}</td>
                      <td className="muted">{fmtDate(l.received_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'recent' && (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>Given</th><th>Patient</th><th>Vaccine</th><th>Dose #</th></tr></thead>
              <tbody>
                {recent.length === 0 && <tr className="empty-row"><td colSpan={4}>No doses administered yet.</td></tr>}
                {recent.map((r) => (
                  <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/patients/${r.patient_id}`)}>
                    <td className="mono muted">{fmtDate(r.administered_at)}</td>
                    <td>
                      <div className="name-cell">
                        <Avatar name={r.patient ? `${r.patient.first_name} ${r.patient.last_name}` : '?'} color="var(--accent)" />
                        <a className="row-link">{r.patient?.first_name} {r.patient?.last_name}</a>
                        <span className="muted text-sm mono">{r.patient?.mrn}</span>
                      </div>
                    </td>
                    <td>{r.vaccine?.short_name ?? r.vaccine?.name}</td>
                    <td>{r.dose_number}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AddLotModal
        open={addLotOpen}
        vaccines={vaccines}
        onClose={() => setAddLotOpen(false)}
        onSaved={() => { push('Lot added'); setAddLotOpen(false); load(); }}
      />
    </div>
  );
}

function KpiTile({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="kpi">
      <div className="k-label">{label}</div>
      <div className="k-value" style={accent ? { color: accent } : undefined}>{value.toLocaleString()}</div>
    </div>
  );
}

function AddLotModal({
  open,
  vaccines,
  onClose,
  onSaved,
}: {
  open: boolean;
  vaccines: Vaccine[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { active } = useAuth();
  const [vaccineId, setVaccineId] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [doses, setDoses] = useState('10');
  const [cost, setCost] = useState('');
  const [expires, setExpires] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setVaccineId('');
      setLotNumber('');
      setDoses('10');
      setCost('');
      setExpires('');
      setErr(null);
    }
  }, [open]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const initial = parseInt(doses) || 0;
    const { data, error } = await supabase
      .from('vaccine_lots')
      .insert({
        center_id: active.center.id,
        vaccine_id: vaccineId,
        lot_number: lotNumber.trim(),
        doses_remaining: initial,
        doses_initial: initial,
        unit_cost: cost ? parseFloat(cost) : null,
        expires_at: expires || null,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error || !data) {
      setErr(error?.message ?? 'Could not add lot');
      return;
    }
    audit({ action: 'create', entity: 'vaccine_lot', entityId: data.id, metadata: { vaccine_id: vaccineId, lot_number: lotNumber, doses: initial } });
    onSaved();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add vaccine lot"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !vaccineId || !lotNumber.trim()}>
            {busy ? 'Saving…' : 'Add lot'}
          </button>
        </>
      }
    >
      <div className="field">
        <label>Vaccine *</label>
        <select value={vaccineId} onChange={(e) => setVaccineId(e.target.value)} required>
          <option value="">Select…</option>
          {vaccines.map((v) => (
            <option key={v.id} value={v.id}>{v.short_name ?? v.name} (CVX {v.cvx_code})</option>
          ))}
        </select>
      </div>
      <div className="row2">
        <div className="field">
          <label>Lot # *</label>
          <input className="mono" value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} required />
        </div>
        <div className="field">
          <label>Doses received</label>
          <input type="number" min={1} value={doses} onChange={(e) => setDoses(e.target.value)} />
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>Unit cost ($)</label>
          <input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
        </div>
        <div className="field">
          <label>Expires</label>
          <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </div>
      </div>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
