'use client';

import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Immunization, Patient, Vaccine, VaccineLot } from '@/lib/database.types';
import { computeDoseStatus } from '@/lib/immunization-schedule';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface LotRow extends VaccineLot {
  vaccine?: Pick<Vaccine, 'short_name'> | null;
}

interface HistoryRow extends Immunization {
  vaccine?: Pick<Vaccine, 'name' | 'short_name' | 'cvx_code'> | null;
}

export function PatientImmunizations({ patient }: { patient: Patient }) {
  const { active, can } = useAuth();
  const { push } = useToast();
  const [vaccines, setVaccines] = useState<Vaccine[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [administerVaccine, setAdministerVaccine] = useState<Vaccine | null>(null);

  const reload = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: vac }, { data: hist }] = await Promise.all([
      supabase.from('vaccines').select('*').order('vaccine_group, short_name'),
      supabase
        .from('immunizations')
        .select('*, vaccine:vaccines(name, short_name, cvx_code)')
        .eq('patient_id', patient.id)
        .order('administered_at', { ascending: false }),
    ]);
    setVaccines(vac ?? []);
    setHistory((hist ?? []) as HistoryRow[]);
  }, [active, patient.id]);

  useEffect(() => {
    reload();
  }, [reload]);

  const schedule = computeDoseStatus(patient.date_of_birth, vaccines, history);
  const due = schedule.filter((s) => s.status === 'due' || s.status === 'overdue');
  const complete = schedule.filter((s) => s.status === 'complete');
  const blocked = patient.deceased;

  return (
    <div className="mt-16">
      {due.length > 0 && !blocked && (
        <div className="card" style={{ borderColor: 'var(--accent-soft)' }}>
          <div className="card-h">
            <h3><I.AlertCircle size={14} /> Due now · {due.length} vaccine(s)</h3>
          </div>
          <div className="card-b">
            <div className="flex-col gap-8">
              {due.map((d) => (
                <div
                  key={d.vaccine.id}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 12, border: '1px solid var(--line)', borderRadius: 8 }}
                >
                  <div>
                    <div style={{ fontWeight: 500 }}>{d.vaccine.short_name ?? d.vaccine.name}</div>
                    <div className="muted text-sm">
                      {d.vaccine.vaccine_group} · dose {d.next_dose_number} of {d.doses_total} · CVX {d.vaccine.cvx_code}
                    </div>
                  </div>
                  <div className="flex-row gap-8">
                    {d.status === 'overdue' ? <Pill variant="urgent">overdue</Pill> : <Pill variant="amended">due</Pill>}
                    {can('immunizations.administer') && (
                      <button className="btn btn-accent btn-sm" onClick={() => setAdministerVaccine(d.vaccine)}>
                        <I.Plus size={13} /> Administer
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="card mt-16">
        <div className="card-h">
          <h3>Schedule status · {complete.length} of {schedule.length} complete</h3>
        </div>
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Vaccine</th><th>Group</th><th>Doses given</th><th>Status</th></tr></thead>
            <tbody>
              {schedule.map((s) => (
                <tr key={s.vaccine.id}>
                  <td>{s.vaccine.short_name ?? s.vaccine.name}</td>
                  <td className="muted">{s.vaccine.vaccine_group ?? '—'}</td>
                  <td>{s.doses_given} / {s.doses_total}</td>
                  <td>
                    {s.status === 'complete' && <Pill variant="completed">complete</Pill>}
                    {s.status === 'due' && <Pill variant="amended">due</Pill>}
                    {s.status === 'overdue' && <Pill variant="urgent">overdue</Pill>}
                    {s.status === 'up_to_date' && <Pill variant="normal">up to date</Pill>}
                    {s.status === 'not_age_eligible' && <Pill variant="cancelled">not yet</Pill>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card mt-16">
        <div className="card-h"><h3>Dose history · {history.length}</h3></div>
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Administered</th><th>Vaccine</th><th>Dose #</th><th>Route</th><th>Site</th></tr></thead>
            <tbody>
              {history.length === 0 && <tr className="empty-row"><td colSpan={5}>No doses recorded.</td></tr>}
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="mono muted">{fmtDateTime(h.administered_at)}</td>
                  <td>{h.vaccine?.short_name ?? h.vaccine?.name}</td>
                  <td>{h.dose_number}</td>
                  <td className="muted">{h.route}</td>
                  <td className="muted">{h.site ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <AdministerModal
        vaccine={administerVaccine}
        patient={patient}
        currentDoses={
          administerVaccine ? history.filter((h) => h.vaccine_id === administerVaccine.id).length : 0
        }
        onClose={() => setAdministerVaccine(null)}
        onAdministered={() => {
          push('Dose recorded');
          setAdministerVaccine(null);
          reload();
        }}
      />
    </div>
  );
}

function AdministerModal({
  vaccine,
  patient,
  currentDoses,
  onClose,
  onAdministered,
}: {
  vaccine: Vaccine | null;
  patient: Patient;
  currentDoses: number;
  onClose: () => void;
  onAdministered: () => void;
}) {
  const { active } = useAuth();
  const [lots, setLots] = useState<LotRow[]>([]);
  const [lotId, setLotId] = useState('');
  const [route, setRoute] = useState('IM');
  const [site, setSite] = useState('left deltoid');
  const [adverse, setAdverse] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!vaccine || !active) return;
    (async () => {
      const supabase = getSupabase();
      const { data } = await supabase
        .from('vaccine_lots')
        .select('*, vaccine:vaccines(short_name)')
        .eq('center_id', active.center.id)
        .eq('vaccine_id', vaccine.id)
        .gt('doses_remaining', 0)
        .order('expires_at', { ascending: true, nullsFirst: false });
      setLots((data ?? []) as LotRow[]);
      // Default to the lot expiring soonest (FEFO)
      setLotId(data && data.length > 0 ? data[0].id : '');
      setRoute(vaccine.routes?.[0] ?? 'IM');
      setAdverse('');
      setErr(null);
    })();
  }, [vaccine, active]);

  if (!vaccine) return null;
  const expired = lots.length === 0;
  const nextDoseNumber = currentDoses + 1;

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data: imm, error } = await supabase
      .from('immunizations')
      .insert({
        center_id: active.center.id,
        patient_id: patient.id,
        vaccine_id: vaccine.id,
        lot_id: lotId || null,
        administered_by: active.staff.id,
        dose_number: nextDoseNumber,
        route,
        site: site.trim() || null,
        adverse_reaction: adverse.trim() || null,
      })
      .select('id')
      .single();
    if (error || !imm) {
      setErr(error?.message ?? 'Could not record dose');
      setBusy(false);
      return;
    }
    // Decrement lot inventory.
    if (lotId) {
      const lot = lots.find((l) => l.id === lotId);
      if (lot) {
        await supabase
          .from('vaccine_lots')
          .update({ doses_remaining: Math.max(0, lot.doses_remaining - 1) })
          .eq('id', lot.id);
      }
    }
    audit({ action: 'create', entity: 'immunization', entityId: imm.id, metadata: { vaccine_id: vaccine.id, dose_number: nextDoseNumber } });
    setBusy(false);
    onAdministered();
  };

  return (
    <Modal
      open={!!vaccine}
      onClose={onClose}
      title={`Administer ${vaccine.short_name ?? vaccine.name}`}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || expired}>
            {busy ? 'Saving…' : `Administer dose ${nextDoseNumber}`}
          </button>
        </>
      }
    >
      <div className="muted text-sm mb-12">
        Patient: {patient.first_name} {patient.last_name} ({patient.mrn})
      </div>
      {expired && (
        <div className="card-b" style={{ background: 'var(--danger-soft)', padding: 12, borderRadius: 8, color: 'var(--danger)' }}>
          No available lots with doses remaining. Add a lot from the Immunizations page first.
        </div>
      )}
      {!expired && (
        <>
          <div className="field">
            <label>Lot (FEFO order shown)</label>
            <select value={lotId} onChange={(e) => setLotId(e.target.value)}>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lot_number} · exp {l.expires_at ? fmtDate(l.expires_at) : '—'} · {l.doses_remaining} left
                </option>
              ))}
            </select>
          </div>
          <div className="row2">
            <div className="field">
              <label>Route</label>
              <select value={route} onChange={(e) => setRoute(e.target.value)}>
                {(vaccine.routes ?? ['IM']).map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Site</label>
              <input value={site} onChange={(e) => setSite(e.target.value)} placeholder="e.g. left deltoid" />
            </div>
          </div>
          <div className="field">
            <label>Adverse reaction (if any)</label>
            <input value={adverse} onChange={(e) => setAdverse(e.target.value)} placeholder="None observed" />
          </div>
        </>
      )}
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
