'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Patient, Vital } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface VitalRow extends Vital {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn'> | null;
}

export default function VitalsPage() {
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [rows, setRows] = useState<VitalRow[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useMemo(() => async () => {
    if (!active) return;
    setLoading(true);
    const supabase = getSupabase();
    const { data } = await supabase
      .from('vitals')
      .select('*, patient:patients(first_name, last_name, mrn)')
      .eq('center_id', active.center.id)
      .order('recorded_at', { ascending: false })
      .limit(200);
    setRows((data ?? []) as VitalRow[]);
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
          <h1 className="page-title">Vitals</h1>
          <div className="page-sub">Recent measurements across all patients</div>
        </div>
        {can('vitals.write') && (
          <button className="btn btn-accent" onClick={() => setCreateOpen(true)}>
            <I.Plus size={14} /> Record vitals
          </button>
        )}
      </div>

      <div className="table-wrap mt-16">
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Recorded</th><th>Patient</th><th>BP</th><th>HR</th><th>SpO₂</th><th>Temp</th><th>RR</th><th>Wt</th><th>Pain</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
              {!loading && rows.length === 0 && <tr className="empty-row"><td colSpan={9}>No vitals recorded yet.</td></tr>}
              {rows.map((v) => (
                <tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/patients/${v.patient_id}`)}>
                  <td className="mono muted">{fmtDateTime(v.recorded_at)}</td>
                  <td><a className="row-link">{v.patient?.first_name} {v.patient?.last_name}</a></td>
                  <td>{v.bp_systolic && v.bp_diastolic ? `${v.bp_systolic}/${v.bp_diastolic}` : '—'}</td>
                  <td>{v.heart_rate ?? '—'}</td>
                  <td>{v.spo2 ?? '—'}</td>
                  <td>{v.temperature ?? '—'}</td>
                  <td>{v.respiratory_rate ?? '—'}</td>
                  <td>{v.weight_kg ?? '—'}</td>
                  <td>{v.pain_score ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <RecordVitalsModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => { push('Vitals recorded'); setCreateOpen(false); load(); }}
      />
    </div>
  );
}

function RecordVitalsModal({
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
  const [patientId, setPatientId] = useState('');
  const [bpS, setBpS] = useState('');
  const [bpD, setBpD] = useState('');
  const [hr, setHr] = useState('');
  const [spo2, setSpo2] = useState('');
  const [temp, setTemp] = useState('');
  const [rr, setRr] = useState('');
  const [wt, setWt] = useState('');
  const [ht, setHt] = useState('');
  const [pain, setPain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !active) return;
    (async () => {
      const supabase = getSupabase();
      const { data } = await supabase.from('patients').select('*').eq('center_id', active.center.id).order('last_name');
      setPatients(data ?? []);
    })();
  }, [open, active]);

  const num = (v: string): number | null => (v.trim() === '' ? null : parseFloat(v));

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data, error } = await supabase.from('vitals').insert({
      center_id: active.center.id,
      patient_id: patientId,
      recorded_by: active.staff.id,
      bp_systolic: num(bpS),
      bp_diastolic: num(bpD),
      heart_rate: num(hr),
      spo2: num(spo2),
      temperature: num(temp),
      respiratory_rate: num(rr),
      weight_kg: num(wt),
      height_cm: num(ht),
      pain_score: num(pain),
    }).select('id').single();
    setBusy(false);
    if (error) {
      setErr(error.message);
      return;
    }
    audit({ action: 'create', entity: 'vital', entityId: data?.id ?? null, metadata: { patient_id: patientId } });
    onCreated();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record vitals"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !patientId}>{busy ? 'Saving…' : 'Save vitals'}</button>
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
      <div className="row3">
        <div className="field">
          <label>BP systolic (mmHg)</label>
          <input type="number" value={bpS} onChange={(e) => setBpS(e.target.value)} />
        </div>
        <div className="field">
          <label>BP diastolic (mmHg)</label>
          <input type="number" value={bpD} onChange={(e) => setBpD(e.target.value)} />
        </div>
        <div className="field">
          <label>Heart rate (bpm)</label>
          <input type="number" value={hr} onChange={(e) => setHr(e.target.value)} />
        </div>
      </div>
      <div className="row3">
        <div className="field">
          <label>SpO₂ (%)</label>
          <input type="number" step="0.1" value={spo2} onChange={(e) => setSpo2(e.target.value)} />
        </div>
        <div className="field">
          <label>Temperature (°C)</label>
          <input type="number" step="0.1" value={temp} onChange={(e) => setTemp(e.target.value)} />
        </div>
        <div className="field">
          <label>Resp rate</label>
          <input type="number" value={rr} onChange={(e) => setRr(e.target.value)} />
        </div>
      </div>
      <div className="row3">
        <div className="field">
          <label>Weight (kg)</label>
          <input type="number" step="0.1" value={wt} onChange={(e) => setWt(e.target.value)} />
        </div>
        <div className="field">
          <label>Height (cm)</label>
          <input type="number" step="0.1" value={ht} onChange={(e) => setHt(e.target.value)} />
        </div>
        <div className="field">
          <label>Pain (0-10)</label>
          <input type="number" min="0" max="10" value={pain} onChange={(e) => setPain(e.target.value)} />
        </div>
      </div>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
