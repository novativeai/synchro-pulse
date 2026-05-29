'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Encounter, Patient } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface Row extends Encounter {
  patient?: Pick<Patient, 'first_name' | 'last_name'> | null;
}

export default function EncountersPage() {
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
      .from('encounters')
      .select('*, patient:patients(first_name, last_name)')
      .eq('center_id', active.center.id)
      .order('encounter_date', { ascending: false })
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
          <h1 className="page-title">Encounters</h1>
          <div className="page-sub">{rows.length} clinical visits on file</div>
        </div>
        {can('encounters.write') && (
          <button className="btn btn-accent" onClick={() => setCreateOpen(true)}>
            <I.Plus size={14} /> New encounter
          </button>
        )}
      </div>

      <div className="table-wrap mt-16">
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Date</th><th>Patient</th><th>Chief complaint</th><th>Status</th><th>Signed</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
              {!loading && rows.length === 0 && <tr className="empty-row"><td colSpan={5}>No encounters yet.</td></tr>}
              {rows.map((e) => (
                <tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/encounters/${e.id}`)}>
                  <td className="mono muted">{fmtDateTime(e.encounter_date)}</td>
                  <td><a className="row-link">{e.patient?.first_name} {e.patient?.last_name}</a></td>
                  <td>{e.chief_complaint ?? '—'}</td>
                  <td><Pill variant={e.status}>{e.status}</Pill></td>
                  <td className="muted">{e.signed_at ? fmtDateTime(e.signed_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <CreateEncounterModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          push('Encounter started');
          setCreateOpen(false);
          router.push(`/encounters/${id}`);
        }}
      />
    </div>
  );
}

function CreateEncounterModal({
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
  const [chiefComplaint, setChiefComplaint] = useState('');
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

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('encounters')
      .insert({
        center_id: active.center.id,
        patient_id: patientId,
        provider_id: active.staff.id,
        chief_complaint: chiefComplaint.trim() || null,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error || !data) {
      setErr(error?.message ?? 'Could not create encounter.');
      return;
    }
    audit({ action: 'create', entity: 'encounter', entityId: data.id, metadata: { patient_id: patientId } });
    onCreated(data.id);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New encounter"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !patientId}>{busy ? 'Starting…' : 'Start encounter'}</button>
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
        <label>Chief complaint</label>
        <input value={chiefComplaint} onChange={(e) => setChiefComplaint(e.target.value)} placeholder="e.g. Sore throat for 3 days" />
      </div>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
