'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import type { Appointment, ImagingStudy, LabOrder, Patient } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtTime, relativeTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface DashboardData {
  patients: number;
  todayAppointments: Array<Appointment & { patient: Pick<Patient, 'first_name' | 'last_name' | 'mrn'> | null }>;
  pendingLabs: Array<LabOrder & { patient: Pick<Patient, 'first_name' | 'last_name'> | null }>;
  pendingImaging: Array<ImagingStudy & { patient: Pick<Patient, 'first_name' | 'last_name'> | null }>;
  abnormalLabs: number;
  imagingCount: number;
  appointmentsThisWeek: number;
  encountersThisMonth: number;
}

export default function Dashboard() {
  const router = useRouter();
  const { active } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    (async () => {
      const supabase = getSupabase();
      const centerId = active.center.id;

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      const weekStart = new Date(todayStart);
      weekStart.setDate(todayStart.getDate() - todayStart.getDay());
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 7);
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const [
        patientsCount,
        todayAppts,
        pendingLabsRes,
        pendingImagingRes,
        abnLabsRes,
        imagingCountRes,
        weekApptsRes,
        encountersRes,
      ] = await Promise.all([
        supabase.from('patients').select('id', { count: 'exact', head: true }).eq('center_id', centerId),
        supabase
          .from('appointments')
          .select('*, patient:patients(first_name, last_name, mrn)')
          .eq('center_id', centerId)
          .gte('scheduled_at', todayStart.toISOString())
          .lte('scheduled_at', todayEnd.toISOString())
          .order('scheduled_at'),
        supabase
          .from('lab_orders')
          .select('*, patient:patients(first_name, last_name)')
          .eq('center_id', centerId)
          .in('status', ['ordered', 'collected', 'in_progress'])
          .order('ordered_at', { ascending: false })
          .limit(5),
        supabase
          .from('imaging_studies')
          .select('*, patient:patients(first_name, last_name)')
          .eq('center_id', centerId)
          .in('status', ['ordered', 'acquired'])
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('lab_orders')
          .select('id', { count: 'exact', head: true })
          .eq('center_id', centerId)
          .eq('status', 'resulted')
          .not('abnormal_flag', 'is', null),
        supabase
          .from('imaging_studies')
          .select('id', { count: 'exact', head: true })
          .eq('center_id', centerId),
        supabase
          .from('appointments')
          .select('id', { count: 'exact', head: true })
          .eq('center_id', centerId)
          .gte('scheduled_at', weekStart.toISOString())
          .lt('scheduled_at', weekEnd.toISOString()),
        supabase
          .from('encounters')
          .select('id', { count: 'exact', head: true })
          .eq('center_id', centerId)
          .gte('encounter_date', monthStart.toISOString()),
      ]);

      if (cancelled) return;
      setData({
        patients: patientsCount.count ?? 0,
        todayAppointments: (todayAppts.data ?? []) as DashboardData['todayAppointments'],
        pendingLabs: (pendingLabsRes.data ?? []) as DashboardData['pendingLabs'],
        pendingImaging: (pendingImagingRes.data ?? []) as DashboardData['pendingImaging'],
        abnormalLabs: abnLabsRes.count ?? 0,
        imagingCount: imagingCountRes.count ?? 0,
        appointmentsThisWeek: weekApptsRes.count ?? 0,
        encountersThisMonth: encountersRes.count ?? 0,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [active]);

  if (!active) return null;

  const hour = new Date().getHours();
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const dateStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const firstName = active.staff.full_name.split(/\s+/)[0];

  return (
    <div className="page">
      <div className="flex-row justify-between" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="kicker">{dateStr} · {active.center.name}</div>
          <h1 className="hgreet mt-8">
            Good {part}, <em>{firstName}</em>
          </h1>
          <div className="page-sub">Your healthcare ecosystem snapshot.</div>
        </div>
        <button
          className="btn btn-accent"
          onClick={() => router.push('/patients?new=1')}
        >
          <I.Plus size={14} /> New patient
        </button>
      </div>

      <div className="grid-4 mt-32">
        <KpiTile label="Patients" value={data?.patients ?? 0} icon={<I.User size={14} />} />
        <KpiTile label="Appointments this week" value={data?.appointmentsThisWeek ?? 0} icon={<I.Calendar size={14} />} />
        <KpiTile label="Encounters this month" value={data?.encountersThisMonth ?? 0} icon={<I.Clipboard size={14} />} />
        <KpiTile label="Imaging studies" value={data?.imagingCount ?? 0} icon={<I.Xray size={14} />} />
      </div>

      <div className="grid-detail mt-32">
        <div className="flex-col gap-16">
          <div className="card">
            <div className="card-h">
              <h3><I.AlertTriangle size={15} /> Pending diagnostics</h3>
            </div>
            <div className="card-b" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div className="kicker mb-8">Pending labs · {data?.pendingLabs.length ?? 0}</div>
                {data && data.pendingLabs.length === 0 && (
                  <div className="muted text-sm">No outstanding lab orders.</div>
                )}
                {data?.pendingLabs.map((l) => (
                  <div
                    key={l.id}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--line)' }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>{l.test_code ?? 'Test'}</div>
                      <div className="muted text-sm">
                        {l.patient ? `${l.patient.first_name} ${l.patient.last_name}` : '—'} · {relativeTime(l.ordered_at)}
                      </div>
                    </div>
                    <Pill variant={l.status}>{l.status.replace('_', ' ')}</Pill>
                  </div>
                ))}
              </div>
              <div>
                <div className="kicker mb-8">Pending imaging · {data?.pendingImaging.length ?? 0}</div>
                {data && data.pendingImaging.length === 0 && (
                  <div className="muted text-sm">No imaging studies waiting.</div>
                )}
                {data?.pendingImaging.map((s) => (
                  <div
                    key={s.id}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--line)' }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>
                        {s.modality.toUpperCase()} · {s.body_part ?? '—'}
                      </div>
                      <div className="muted text-sm">
                        {s.patient ? `${s.patient.first_name} ${s.patient.last_name}` : '—'} · {relativeTime(s.created_at)}
                      </div>
                    </div>
                    <Pill variant={s.status}>{s.status}</Pill>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="ai-panel">
            <h4><I.Sparkle size={14} /> AI ecosystem</h4>
            <div className="text-sm muted" style={{ lineHeight: 1.5 }}>
              Every imaging study and clinical encounter, with patient consent,
              feeds the federated training pool used to advance illness
              detection (X-ray, mammography) and epidemic anticipation models.
            </div>
            <div className="flex-row gap-8 mt-12">
              <button className="btn btn-outline btn-sm" onClick={() => router.push('/ai-data')}>
                <I.Database size={13} /> Data Lake
              </button>
              <button className="btn btn-outline btn-sm" onClick={() => router.push('/surveillance')}>
                <I.Activity size={13} /> Surveillance
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-h">
            <h3><I.Calendar size={15} /> Today&apos;s schedule</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => router.push('/appointments')}>
              See all <I.ChevronR size={12} />
            </button>
          </div>
          <div>
            {data && data.todayAppointments.length === 0 && (
              <div className="empty" style={{ padding: 36 }}>
                <I.Calendar size={28} />
                <div>No appointments scheduled today.</div>
              </div>
            )}
            {data?.todayAppointments.map((a) => (
              <button
                key={a.id}
                onClick={() => router.push(`/patients/${a.patient_id}`)}
                style={{
                  width: '100%',
                  display: 'grid',
                  gridTemplateColumns: '90px 1fr auto',
                  gap: 12,
                  padding: '12px 16px',
                  borderBottom: '1px solid var(--line)',
                  textAlign: 'left',
                  alignItems: 'center',
                }}
              >
                <div className="mono text-sm" style={{ color: 'var(--ink-3)' }}>{fmtTime(a.scheduled_at)}</div>
                <div>
                  <div style={{ fontWeight: 500 }}>
                    {a.patient ? `${a.patient.first_name} ${a.patient.last_name}` : 'Unknown patient'}
                  </div>
                  <div className="muted text-sm">
                    {a.reason ?? 'No reason specified'} · {a.duration_min}m{a.room ? ` · Room ${a.room}` : ''}
                  </div>
                </div>
                <Pill variant={a.status}>{a.status.replace('_', ' ')}</Pill>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiTile({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="kpi">
      <div className="k-label flex-row gap-6">{icon} {label}</div>
      <div className="k-value">{value.toLocaleString()}</div>
    </div>
  );
}
