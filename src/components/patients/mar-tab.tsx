'use client';

import { useEffect, useMemo, useState } from 'react';
import { AdministerModal, type AdministerRx } from '@/components/mar/administer-modal';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import type {
  Medication,
  MedicationAdministration,
  Patient,
  Prescription,
} from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface RxRow extends Prescription {
  medication?: Pick<Medication, 'name' | 'strength' | 'form' | 'controlled'> | null;
}

export function PatientMar({ patient }: { patient: Patient }) {
  const { active, can } = useAuth();
  const [rxs, setRxs] = useState<RxRow[]>([]);
  const [admins, setAdmins] = useState<MedicationAdministration[]>([]);
  const [pickRx, setPickRx] = useState<RxRow | null>(null);

  const reload = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: rx }, { data: ad }] = await Promise.all([
      supabase
        .from('prescriptions')
        .select('*, medication:medications(name, strength, form, controlled)')
        .eq('patient_id', patient.id)
        .order('prescribed_at', { ascending: false }),
      supabase
        .from('medication_administrations')
        .select('*')
        .eq('patient_id', patient.id)
        .order('scheduled_at', { ascending: false, nullsFirst: false })
        .limit(200),
    ]);
    setRxs((rx ?? []) as RxRow[]);
    setAdmins(ad ?? []);
  }, [active, patient.id]);

  useEffect(() => {
    reload();
  }, [reload]);

  const active_rxs = rxs.filter((r) => r.status === 'active');
  const blocked = patient.deceased;

  return (
    <div className="mt-16">
      {active_rxs.length > 0 && (
        <div className="card">
          <div className="card-h"><h3>Active prescriptions</h3></div>
          <table className="data">
            <thead><tr><th>Medication</th><th>Order</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {active_rxs.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div style={{ fontWeight: 500 }}>{r.medication?.name}</div>
                    {r.medication?.controlled && <Pill variant="urgent">Controlled</Pill>}
                  </td>
                  <td>{r.dose} · {r.frequency}</td>
                  <td><Pill variant={r.status}>{r.status}</Pill></td>
                  <td>
                    {can('mar.administer') && !blocked && (
                      <button className="btn btn-accent btn-sm" onClick={() => setPickRx(r)}>
                        <I.Check size={13} /> Administer
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card mt-16">
        <div className="card-h"><h3>Administration log · {admins.length}</h3></div>
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>When</th><th>Status</th><th>Dose given</th><th>Route</th><th>Notes</th></tr></thead>
            <tbody>
              {admins.length === 0 && <tr className="empty-row"><td colSpan={5}>No doses administered yet.</td></tr>}
              {admins.map((a) => (
                <tr key={a.id}>
                  <td className="mono muted">
                    {a.administered_at ? fmtDateTime(a.administered_at) : a.scheduled_at ? `${fmtDateTime(a.scheduled_at)} (sched)` : '—'}
                  </td>
                  <td>
                    {a.status === 'given' && <Pill variant="completed">given</Pill>}
                    {a.status === 'held' && <Pill variant="amended">held</Pill>}
                    {a.status === 'refused' && <Pill variant="urgent">refused</Pill>}
                    {a.status === 'missed' && <Pill variant="cancelled">missed</Pill>}
                  </td>
                  <td>{a.dose_given ?? '—'}</td>
                  <td className="muted">{a.route ?? '—'}</td>
                  <td className="muted text-sm">{a.notes ?? a.reason_held ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <AdministerModal
        rx={pickRx ? ({ ...pickRx, patient: { first_name: patient.first_name, last_name: patient.last_name, mrn: patient.mrn, deceased: patient.deceased } }) as AdministerRx : null}
        onClose={() => setPickRx(null)}
        onAdministered={() => { setPickRx(null); reload(); }}
      />
    </div>
  );
}
