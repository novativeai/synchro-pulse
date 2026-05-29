'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { AdministerModal, type AdministerRx } from '@/components/mar/administer-modal';
import type {
  Medication,
  MedicationAdministration,
  Patient,
  Prescription,
} from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface ActiveRx extends Prescription {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn' | 'deceased'> | null;
  medication?: Pick<Medication, 'name' | 'strength' | 'form' | 'controlled'> | null;
}

interface AdminRow extends MedicationAdministration {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn'> | null;
  prescription?: Pick<Prescription, 'dose' | 'frequency' | 'medication_id'> | null;
}

type TabKey = 'active' | 'history';

export default function MarPage() {
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<TabKey>('active');
  const [activeRxs, setActiveRxs] = useState<ActiveRx[]>([]);
  const [history, setHistory] = useState<AdminRow[]>([]);
  const [medsById, setMedsById] = useState<Map<string, Pick<Medication, 'name' | 'strength' | 'controlled'>>>(new Map());
  const [administerRx, setAdministerRx] = useState<ActiveRx | null>(null);

  const load = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: rxs }, { data: hist }, { data: meds }] = await Promise.all([
      supabase
        .from('prescriptions')
        .select('*, patient:patients(first_name, last_name, mrn, deceased), medication:medications(name, strength, form, controlled)')
        .eq('center_id', active.center.id)
        .eq('status', 'active')
        .order('prescribed_at', { ascending: false })
        .limit(200),
      supabase
        .from('medication_administrations')
        .select('*, patient:patients(first_name, last_name, mrn), prescription:prescriptions(dose, frequency, medication_id)')
        .eq('center_id', active.center.id)
        .order('scheduled_at', { ascending: false, nullsFirst: false })
        .limit(100),
      supabase.from('medications').select('id, name, strength, controlled'),
    ]);
    setActiveRxs((rxs ?? []) as ActiveRx[]);
    setHistory((hist ?? []) as AdminRow[]);
    setMedsById(new Map((meds ?? []).map((m) => [m.id, m])));
  }, [active]);

  useEffect(() => {
    load();
  }, [load]);

  if (!active) return null;

  const liveRxs = activeRxs.filter((r) => !r.patient?.deceased);
  const controlledCount = liveRxs.filter((r) => r.medication?.controlled).length;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Medication Administration</h1>
          <div className="page-sub">{liveRxs.length} active prescriptions · {controlledCount} controlled · per-dose accountability with two-witness for Schedule II</div>
        </div>
      </div>

      <div className="pill-tabs mt-16 mb-16">
        <button className={`pill-tab ${tab === 'active' ? 'active' : ''}`} onClick={() => setTab('active')}>Active prescriptions</button>
        <button className={`pill-tab ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>Administration log</button>
      </div>

      {tab === 'active' && (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>Patient</th><th>Medication</th><th>Dose</th><th>Frequency</th><th>Refills</th><th></th></tr></thead>
              <tbody>
                {liveRxs.length === 0 && <tr className="empty-row"><td colSpan={6}>No active prescriptions.</td></tr>}
                {liveRxs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <a
                        className="row-link name-cell"
                        onClick={(e) => { e.preventDefault(); router.push(`/patients/${r.patient_id}`); }}
                      >
                        <Avatar name={r.patient ? `${r.patient.first_name} ${r.patient.last_name}` : '?'} color="var(--accent)" />
                        {r.patient?.first_name} {r.patient?.last_name}
                      </a>
                      <div className="muted text-sm mono">{r.patient?.mrn}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{r.medication?.name}</div>
                      {r.medication?.controlled && <Pill variant="urgent">Controlled</Pill>}
                    </td>
                    <td>{r.dose}</td>
                    <td>{r.frequency}</td>
                    <td className="muted">{r.refills_used}/{r.refills_allowed}</td>
                    <td>
                      {can('mar.administer') && (
                        <button className="btn btn-accent btn-sm" onClick={() => setAdministerRx(r)}>
                          <I.Check size={13} /> Administer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>When</th><th>Patient</th><th>Medication</th><th>Status</th><th>Dose</th><th>Notes</th></tr></thead>
              <tbody>
                {history.length === 0 && <tr className="empty-row"><td colSpan={6}>No administrations recorded yet.</td></tr>}
                {history.map((h) => {
                  const med = h.prescription?.medication_id ? medsById.get(h.prescription.medication_id) : null;
                  return (
                    <tr key={h.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/patients/${h.patient_id}`)}>
                      <td className="mono muted">
                        {h.administered_at ? fmtDateTime(h.administered_at) : h.scheduled_at ? `${fmtDateTime(h.scheduled_at)} (sched)` : '—'}
                      </td>
                      <td>{h.patient?.first_name} {h.patient?.last_name}</td>
                      <td>{med?.name ?? '—'} {med?.controlled && <Pill variant="urgent">C</Pill>}</td>
                      <td>
                        {h.status === 'given' && <Pill variant="completed">given</Pill>}
                        {h.status === 'held' && <Pill variant="amended">held</Pill>}
                        {h.status === 'refused' && <Pill variant="urgent">refused</Pill>}
                        {h.status === 'missed' && <Pill variant="cancelled">missed</Pill>}
                      </td>
                      <td>{h.dose_given ?? '—'}</td>
                      <td className="muted text-sm">{h.notes ?? h.reason_held ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AdministerModal
        rx={administerRx as AdministerRx | null}
        onClose={() => setAdministerRx(null)}
        onAdministered={() => { push('Dose recorded'); setAdministerRx(null); load(); }}
      />
    </div>
  );
}
