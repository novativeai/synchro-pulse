'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { I } from '@/components/ui/icons';
import { KV, KVRow } from '@/components/ui/kv';
import { Pill } from '@/components/ui/pill';
import type {
  Appointment,
  Diagnosis,
  Encounter,
  ImagingStudy,
  LabOrder,
  Patient,
  Prescription,
  Staff,
  Vital,
} from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { bmiCategory, fmtAge, fmtDate, fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';
import { PatientImaging } from '@/components/patients/imaging-tab';

type TabKey = 'overview' | 'vitals' | 'encounters' | 'labs' | 'imaging' | 'prescriptions';

export default function PatientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active } = useAuth();
  const [tab, setTab] = useState<TabKey>('overview');
  const [patient, setPatient] = useState<Patient | null>(null);
  const [doctor, setDoctor] = useState<Staff | null>(null);
  const [vitals, setVitals] = useState<Vital[]>([]);
  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [diagnoses, setDiagnoses] = useState<Diagnosis[]>([]);
  const [labs, setLabs] = useState<LabOrder[]>([]);
  const [imaging, setImaging] = useState<ImagingStudy[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [upcomingAppts, setUpcomingAppts] = useState<Appointment[]>([]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    (async () => {
      const supabase = getSupabase();
      const [
        { data: p },
        { data: vit },
        { data: enc },
        { data: dx },
        { data: l },
        { data: img },
        { data: rx },
        { data: appt },
      ] = await Promise.all([
        supabase.from('patients').select('*').eq('id', id).maybeSingle(),
        supabase
          .from('vitals')
          .select('*')
          .eq('patient_id', id)
          .order('recorded_at', { ascending: false })
          .limit(50),
        supabase
          .from('encounters')
          .select('*')
          .eq('patient_id', id)
          .order('encounter_date', { ascending: false })
          .limit(50),
        supabase
          .from('diagnoses')
          .select('*')
          .eq('patient_id', id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('lab_orders')
          .select('*')
          .eq('patient_id', id)
          .order('ordered_at', { ascending: false })
          .limit(50),
        supabase
          .from('imaging_studies')
          .select('*')
          .eq('patient_id', id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('prescriptions')
          .select('*')
          .eq('patient_id', id)
          .order('prescribed_at', { ascending: false })
          .limit(50),
        supabase
          .from('appointments')
          .select('*')
          .eq('patient_id', id)
          .gte('scheduled_at', new Date().toISOString())
          .order('scheduled_at')
          .limit(5),
      ]);
      if (cancelled) return;
      setPatient(p ?? null);
      setVitals(vit ?? []);
      setEncounters(enc ?? []);
      setDiagnoses(dx ?? []);
      setLabs(l ?? []);
      setImaging(img ?? []);
      setPrescriptions(rx ?? []);
      setUpcomingAppts(appt ?? []);
      if (p?.primary_doctor_id) {
        const { data: dr } = await supabase.from('staff').select('*').eq('id', p.primary_doctor_id).maybeSingle();
        if (!cancelled) setDoctor(dr ?? null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, active]);

  if (!active) return null;
  if (!patient) {
    return <div className="page"><div className="muted">Loading patient…</div></div>;
  }

  const latestVitals = vitals[0];

  return (
    <div className="page">
      <div className="flex-row gap-8 mb-12">
        <button className="btn btn-ghost btn-sm" onClick={() => router.push('/patients')}>
          <I.ChevronL size={12} /> All patients
        </button>
        <span className="kicker">{patient.mrn}</span>
        {patient.ai_consent ? (
          <Pill variant="completed">AI consent · granted</Pill>
        ) : (
          <Pill variant="cancelled">AI consent · withheld</Pill>
        )}
      </div>

      <div className="flex-row gap-16 mb-24">
        <Avatar name={`${patient.first_name} ${patient.last_name}`} initials={patient.initials} size="lg" color="var(--accent)" />
        <div>
          <h1 className="page-title">{patient.first_name} {patient.last_name}</h1>
          <div className="muted text-sm mt-4">
            {fmtAge(patient.date_of_birth)} · {patient.gender} · Blood {patient.blood_type}
            {patient.phone && <> · {patient.phone}</>}
            {patient.email && <> · {patient.email}</>}
          </div>
        </div>
      </div>

      <div className="tabs">
        {(['overview', 'vitals', 'encounters', 'labs', 'imaging', 'prescriptions'] as TabKey[]).map((t) => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid-detail mt-16">
          <div className="flex-col gap-16">
            <div className="card">
              <div className="card-h"><h3>Profile</h3></div>
              <div className="card-b">
                <KV>
                  <KVRow k="Date of birth" v={fmtDate(patient.date_of_birth)} />
                  <KVRow k="Primary doctor" v={doctor?.full_name ?? '—'} />
                  <KVRow k="Insurance" v={patient.insurance_provider ?? '—'} />
                  <KVRow k="Insurance ID" v={patient.insurance_id ?? '—'} />
                  <KVRow k="Address" v={[patient.address_line, patient.city, patient.country].filter(Boolean).join(', ') || '—'} />
                  <KVRow k="Emergency contact" v={patient.emergency_contact_name ? `${patient.emergency_contact_name} (${patient.emergency_contact_phone ?? ''})` : '—'} />
                </KV>
              </div>
            </div>

            <div className="card">
              <div className="card-h"><h3>Allergies & conditions</h3></div>
              <div className="card-b">
                <div className="kicker mb-8">Allergies</div>
                {patient.allergies.length === 0 && <div className="muted text-sm">None on file.</div>}
                <div className="flex-row gap-6 flex-wrap">
                  {patient.allergies.map((a) => <Pill key={a} variant="urgent">{a}</Pill>)}
                </div>
                <div className="kicker mt-16 mb-8">Chronic conditions</div>
                {patient.chronic_conditions.length === 0 && <div className="muted text-sm">None on file.</div>}
                <div className="flex-row gap-6 flex-wrap">
                  {patient.chronic_conditions.map((c) => <Pill key={c} variant="amended">{c}</Pill>)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex-col gap-16">
            {latestVitals && (
              <div className="card">
                <div className="card-h"><h3>Latest vitals</h3><span className="muted text-sm">{fmtDateTime(latestVitals.recorded_at)}</span></div>
                <div className="card-b">
                  <div className="row4">
                    <VitalTile label="BP" value={latestVitals.bp_systolic && latestVitals.bp_diastolic ? `${latestVitals.bp_systolic}/${latestVitals.bp_diastolic}` : '—'} unit="mmHg" />
                    <VitalTile label="HR" value={latestVitals.heart_rate ?? '—'} unit="bpm" />
                    <VitalTile label="SpO₂" value={latestVitals.spo2 ?? '—'} unit="%" />
                    <VitalTile label="Temp" value={latestVitals.temperature ?? '—'} unit="°C" />
                  </div>
                  <div className="row4 mt-12">
                    <VitalTile label="Weight" value={latestVitals.weight_kg ?? '—'} unit="kg" />
                    <VitalTile label="Height" value={latestVitals.height_cm ?? '—'} unit="cm" />
                    <VitalTile label="BMI" value={latestVitals.weight_kg && latestVitals.height_cm ? (latestVitals.weight_kg / Math.pow(latestVitals.height_cm / 100, 2)).toFixed(1) : '—'} unit={latestVitals.weight_kg && latestVitals.height_cm ? bmiCategory(latestVitals.weight_kg / Math.pow(latestVitals.height_cm / 100, 2)).label : ''} />
                    <VitalTile label="Pain" value={latestVitals.pain_score ?? '—'} unit="/10" />
                  </div>
                </div>
              </div>
            )}

            <div className="card">
              <div className="card-h"><h3>Active diagnoses</h3></div>
              <div className="card-b">
                {diagnoses.length === 0 && <div className="muted text-sm">No diagnoses recorded.</div>}
                {diagnoses.slice(0, 6).map((d) => (
                  <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>{d.description}</div>
                      <div className="muted text-sm mono">{d.icd10_code}</div>
                    </div>
                    {d.is_primary && <Pill variant="active">Primary</Pill>}
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="card-h"><h3>Upcoming appointments</h3></div>
              <div className="card-b">
                {upcomingAppts.length === 0 && <div className="muted text-sm">None scheduled.</div>}
                {upcomingAppts.map((a) => (
                  <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>{a.reason ?? 'Appointment'}</div>
                      <div className="muted text-sm">{fmtDateTime(a.scheduled_at)}</div>
                    </div>
                    <Pill variant={a.status}>{a.status.replace('_', ' ')}</Pill>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'vitals' && (
        <div className="table-wrap mt-16">
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr>
                  <th>Recorded</th><th>BP</th><th>HR</th><th>SpO₂</th><th>Temp</th><th>RR</th><th>Wt</th><th>Ht</th><th>Pain</th>
                </tr>
              </thead>
              <tbody>
                {vitals.length === 0 && <tr className="empty-row"><td colSpan={9}>No vitals recorded for this patient.</td></tr>}
                {vitals.map((v) => (
                  <tr key={v.id}>
                    <td className="mono muted">{fmtDateTime(v.recorded_at)}</td>
                    <td>{v.bp_systolic && v.bp_diastolic ? `${v.bp_systolic}/${v.bp_diastolic}` : '—'}</td>
                    <td>{v.heart_rate ?? '—'}</td>
                    <td>{v.spo2 ?? '—'}</td>
                    <td>{v.temperature ?? '—'}</td>
                    <td>{v.respiratory_rate ?? '—'}</td>
                    <td>{v.weight_kg ?? '—'}</td>
                    <td>{v.height_cm ?? '—'}</td>
                    <td>{v.pain_score ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'encounters' && (
        <div className="table-wrap mt-16">
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr><th>Date</th><th>Chief complaint</th><th>Status</th><th>Provider</th></tr>
              </thead>
              <tbody>
                {encounters.length === 0 && <tr className="empty-row"><td colSpan={4}>No encounters yet.</td></tr>}
                {encounters.map((e) => (
                  <tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/encounters/${e.id}`)}>
                    <td className="mono muted">{fmtDateTime(e.encounter_date)}</td>
                    <td><a className="row-link">{e.chief_complaint ?? '(no complaint recorded)'}</a></td>
                    <td><Pill variant={e.status}>{e.status}</Pill></td>
                    <td className="muted">{e.provider_id ? e.provider_id.slice(0, 8) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'labs' && (
        <div className="table-wrap mt-16">
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr><th>Test</th><th>Ordered</th><th>Status</th><th>Value</th><th>Flag</th></tr>
              </thead>
              <tbody>
                {labs.length === 0 && <tr className="empty-row"><td colSpan={5}>No lab orders.</td></tr>}
                {labs.map((l) => (
                  <tr key={l.id}>
                    <td className="mono">{l.test_code}</td>
                    <td className="muted">{fmtDateTime(l.ordered_at)}</td>
                    <td><Pill variant={l.status}>{l.status}</Pill></td>
                    <td>{l.value != null ? `${l.value} ${l.unit ?? ''}` : (l.value_text ?? '—')}</td>
                    <td>{l.abnormal_flag ? <Pill variant={flagPillVariant(l.abnormal_flag)}>{l.abnormal_flag}</Pill> : <Pill variant="normal">N</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'imaging' && <PatientImaging studies={imaging} patient={patient} onChange={() => router.refresh()} />}

      {tab === 'prescriptions' && (
        <div className="table-wrap mt-16">
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr><th>Medication</th><th>Dose</th><th>Frequency</th><th>Refills</th><th>Status</th><th>Prescribed</th></tr>
              </thead>
              <tbody>
                {prescriptions.length === 0 && <tr className="empty-row"><td colSpan={6}>No prescriptions yet.</td></tr>}
                {prescriptions.map((p) => (
                  <tr key={p.id}>
                    <td>{p.medication_id?.slice(0, 8) ?? '—'}</td>
                    <td>{p.dose}</td>
                    <td>{p.frequency}</td>
                    <td>{p.refills_used}/{p.refills_allowed}</td>
                    <td><Pill variant={p.status}>{p.status}</Pill></td>
                    <td className="muted">{fmtDate(p.prescribed_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function VitalTile({ label, value, unit }: { label: string; value: string | number; unit: string }) {
  return (
    <div className="kpi" style={{ padding: '12px 14px' }}>
      <div className="k-label">{label}</div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 22 }}>
        {value} <span className="muted text-sm">{unit}</span>
      </div>
    </div>
  );
}

function flagPillVariant(flag: string): string {
  if (flag === 'L') return 'low';
  if (flag === 'H') return 'high';
  if (flag === 'LL' || flag === 'HH') return 'llhh';
  return 'normal';
}
