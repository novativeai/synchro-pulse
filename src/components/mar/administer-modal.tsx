'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { audit } from '@/lib/audit';
import type {
  AdministrationStatus,
  Medication,
  Patient,
  Prescription,
  Staff,
} from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

export interface AdministerRx extends Prescription {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn' | 'deceased'> | null;
  medication?: Pick<Medication, 'name' | 'strength' | 'form' | 'controlled'> | null;
}

const STATUS_OPTIONS: AdministrationStatus[] = ['given', 'held', 'refused', 'missed'];

export function AdministerModal({
  rx,
  onClose,
  onAdministered,
}: {
  rx: AdministerRx | null;
  onClose: () => void;
  onAdministered: () => void;
}) {
  const { active } = useAuth();
  const [status, setStatus] = useState<AdministrationStatus>('given');
  const [doseGiven, setDoseGiven] = useState('');
  const [route, setRoute] = useState('oral');
  const [site, setSite] = useState('');
  const [reasonHeld, setReasonHeld] = useState('');
  const [notes, setNotes] = useState('');
  const [witnessId, setWitnessId] = useState('');
  const [witnessOptions, setWitnessOptions] = useState<Staff[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!rx || !active) return;
    setStatus('given');
    setDoseGiven(rx.dose);
    setRoute(rx.medication?.form === 'inhaler' ? 'inhaled' : rx.medication?.form === 'injection' ? 'IV' : 'oral');
    setSite('');
    setReasonHeld('');
    setNotes('');
    setWitnessId('');
    setErr(null);
    if (rx.medication?.controlled) {
      (async () => {
        const supabase = getSupabase();
        const { data } = await supabase
          .from('staff')
          .select('*')
          .eq('center_id', active.center.id)
          .eq('active', true)
          .neq('id', active.staff.id)
          .order('full_name');
        setWitnessOptions(data ?? []);
      })();
    }
  }, [rx, active]);

  if (!rx) return null;
  const controlled = Boolean(rx.medication?.controlled);

  const submit = async () => {
    if (!active) return;
    if (controlled && status === 'given' && !witnessId) {
      setErr('A second-staff witness is required for controlled-substance administration.');
      return;
    }
    if (status !== 'given' && !reasonHeld.trim()) {
      setErr(`Please document the reason the dose was ${status}.`);
      return;
    }
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('medication_administrations')
      .insert({
        center_id: active.center.id,
        patient_id: rx.patient_id,
        prescription_id: rx.id,
        administered_by: active.staff.id,
        witnessed_by: controlled && status === 'given' ? witnessId : null,
        scheduled_at: new Date().toISOString(),
        administered_at: status === 'given' ? new Date().toISOString() : null,
        status,
        dose_given: status === 'given' ? doseGiven.trim() : null,
        route: status === 'given' ? route : null,
        site: status === 'given' && site.trim() ? site.trim() : null,
        reason_held: status !== 'given' ? reasonHeld.trim() : null,
        notes: notes.trim() || null,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error || !data) {
      setErr(error?.message ?? 'Could not record administration');
      return;
    }
    audit({
      action: 'create',
      entity: 'medication_administration',
      entityId: data.id,
      metadata: { rx_id: rx.id, status, controlled, witness: witnessId || null },
    });
    onAdministered();
  };

  return (
    <Modal
      open={!!rx}
      onClose={onClose}
      title={`Administer · ${rx.medication?.name}`}
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy}>
            {busy ? 'Saving…' : 'Record administration'}
          </button>
        </>
      }
    >
      <div className="muted text-sm mb-12">
        Patient: {rx.patient?.first_name} {rx.patient?.last_name} ({rx.patient?.mrn}) · Order: {rx.dose} · {rx.frequency}
        {controlled && <> · <Pill variant="urgent">Controlled — witness required</Pill></>}
      </div>
      <div className="field">
        <label>Status</label>
        <div className="flex-row gap-6 flex-wrap">
          {STATUS_OPTIONS.map((s) => (
            <button key={s} type="button" className={`chip ${status === s ? 'active' : ''}`} onClick={() => setStatus(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {status === 'given' && (
        <>
          <div className="row3">
            <div className="field">
              <label>Dose given</label>
              <input value={doseGiven} onChange={(e) => setDoseGiven(e.target.value)} />
            </div>
            <div className="field">
              <label>Route</label>
              <input value={route} onChange={(e) => setRoute(e.target.value)} placeholder="oral / IV / IM / SC / inhaled" />
            </div>
            <div className="field">
              <label>Site (optional)</label>
              <input value={site} onChange={(e) => setSite(e.target.value)} placeholder="e.g. left antecubital" />
            </div>
          </div>
          {controlled && (
            <div className="field">
              <label>Witnessing staff *</label>
              <select value={witnessId} onChange={(e) => setWitnessId(e.target.value)} required>
                <option value="">Select a second-staff witness…</option>
                {witnessOptions.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name} {s.title ? `· ${s.title}` : ''}</option>
                ))}
              </select>
              <span className="hint">DEA-style requirement: a second-person witness is recorded for every controlled-substance dose.</span>
            </div>
          )}
        </>
      )}

      {status !== 'given' && (
        <div className="field">
          <label>Reason {status === 'held' ? 'held' : status === 'refused' ? 'refused' : 'missed'} *</label>
          <textarea value={reasonHeld} onChange={(e) => setReasonHeld(e.target.value)} placeholder="e.g. Patient asleep, NPO for surgery, patient declined" />
        </div>
      )}

      <div className="field">
        <label>Notes</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
      <div className="text-sm muted">
        Time-stamp: {fmtTime(new Date())} · Administered by: {active?.staff.full_name}
      </div>
    </Modal>
  );
}
