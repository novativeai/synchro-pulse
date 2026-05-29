'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Medication, Patient, Prescription } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface Row extends Prescription {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn'> | null;
  medication?: Pick<Medication, 'name' | 'generic_name' | 'strength' | 'form'> | null;
}

export default function PrescriptionsPage() {
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useMemo(() => async () => {
    if (!active) return;
    setLoading(true);
    const supabase = getSupabase();
    const { data } = await supabase
      .from('prescriptions')
      .select('*, patient:patients(first_name, last_name, mrn), medication:medications(name, generic_name, strength, form)')
      .eq('center_id', active.center.id)
      .order('prescribed_at', { ascending: false })
      .limit(200);
    setRows((data ?? []) as Row[]);
    setLoading(false);
  }, [active]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Prescriptions</h1>
          <div className="page-sub">{rows.length} prescriptions on file</div>
        </div>
        {can('prescriptions.write') && (
          <button className="btn btn-accent" onClick={() => setCreateOpen(true)}>
            <I.Plus size={14} /> New prescription
          </button>
        )}
      </div>

      <div className="table-wrap mt-16">
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Patient</th><th>Medication</th><th>Dose</th><th>Frequency</th><th>Status</th><th>Refills</th><th>Prescribed</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
              {!loading && rows.length === 0 && <tr className="empty-row"><td colSpan={7}>No prescriptions yet.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/patients/${r.patient_id}`)}>
                  <td><a className="row-link">{r.patient?.first_name} {r.patient?.last_name}</a><div className="muted text-sm mono">{r.patient?.mrn}</div></td>
                  <td>{r.medication?.name ?? '—'}<div className="muted text-sm">{r.medication?.generic_name}</div></td>
                  <td>{r.dose}</td>
                  <td>{r.frequency}</td>
                  <td><Pill variant={r.status}>{r.status}</Pill></td>
                  <td>{r.refills_used}/{r.refills_allowed}</td>
                  <td className="muted">{fmtDate(r.prescribed_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <CreatePrescriptionModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => { push('Prescription written'); setCreateOpen(false); load(); }}
      />
    </div>
  );
}

function CreatePrescriptionModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { active } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [meds, setMeds] = useState<Medication[]>([]);
  const [patientId, setPatientId] = useState('');
  const [medicationId, setMedicationId] = useState('');
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState('Once daily');
  const [duration, setDuration] = useState('7');
  const [quantity, setQuantity] = useState('14');
  const [refills, setRefills] = useState('0');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !active) return;
    (async () => {
      const supabase = getSupabase();
      const [{ data: p }, { data: m }] = await Promise.all([
        supabase.from('patients').select('*').eq('center_id', active.center.id).order('last_name'),
        supabase.from('medications').select('*').order('name'),
      ]);
      setPatients(p ?? []);
      setMeds(m ?? []);
    })();
  }, [open, active]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data, error } = await supabase.from('prescriptions').insert({
      center_id: active.center.id,
      patient_id: patientId,
      prescribed_by: active.staff.id,
      medication_id: medicationId,
      dose: dose.trim(),
      frequency: frequency.trim(),
      duration_days: parseInt(duration) || null,
      quantity: parseInt(quantity) || null,
      refills_allowed: parseInt(refills) || 0,
      instructions: instructions.trim() || null,
    }).select('id').single();
    setBusy(false);
    if (error) {
      setErr(error.message);
      return;
    }
    audit({ action: 'create', entity: 'prescription', entityId: data?.id ?? null, metadata: { patient_id: patientId, medication_id: medicationId } });
    onCreated();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New prescription"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !patientId || !medicationId || !dose.trim()}>
            {busy ? 'Saving…' : 'Write prescription'}
          </button>
        </>
      }
    >
      <div className="row2">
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
          <label>Medication *</label>
          <select value={medicationId} onChange={(e) => setMedicationId(e.target.value)} required>
            <option value="">Select…</option>
            {meds.map((m) => (
              <option key={m.id} value={m.id}>{m.name} {m.strength ? `(${m.strength})` : ''}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="row3">
        <div className="field">
          <label>Dose *</label>
          <input value={dose} onChange={(e) => setDose(e.target.value)} placeholder="e.g. 500 mg" required />
        </div>
        <div className="field">
          <label>Frequency *</label>
          <input value={frequency} onChange={(e) => setFrequency(e.target.value)} required />
        </div>
        <div className="field">
          <label>Duration (days)</label>
          <input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} />
        </div>
      </div>
      <div className="row3">
        <div className="field">
          <label>Quantity</label>
          <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </div>
        <div className="field">
          <label>Refills allowed</label>
          <input type="number" value={refills} onChange={(e) => setRefills(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label>Instructions to patient</label>
        <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Take with food. Avoid alcohol." />
      </div>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
