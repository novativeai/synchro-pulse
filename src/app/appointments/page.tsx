'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { Appointment, AppointmentStatus, Patient, Staff } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

const STATUSES: AppointmentStatus[] = ['scheduled', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show'];

interface ApptWithPatient extends Appointment {
  patient?: Pick<Patient, 'first_name' | 'last_name'> | null;
  provider?: Pick<Staff, 'full_name'> | null;
}

const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

function startOfWeek(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  out.setDate(out.getDate() - out.getDay());
  return out;
}

export default function AppointmentsPage() {
  return (
    <Suspense fallback={<div className="page"><div className="muted">Loading…</div></div>}>
      <AppointmentsInner />
    </Suspense>
  );
}

function AppointmentsInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [appts, setAppts] = useState<ApptWithPatient[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const start = new Date(weekStart);
    const end = new Date(weekStart);
    end.setDate(end.getDate() + 7);
    const { data } = await supabase
      .from('appointments')
      .select('*, patient:patients(first_name, last_name), provider:staff(full_name)')
      .eq('center_id', active.center.id)
      .gte('scheduled_at', start.toISOString())
      .lt('scheduled_at', end.toISOString())
      .order('scheduled_at');
    setAppts((data ?? []) as ApptWithPatient[]);
  }, [active, weekStart]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (params?.get('new')) setCreateOpen(true);
  }, [params]);

  if (!active) return null;

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  const today = new Date(); today.setHours(0, 0, 0, 0);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Appointments</h1>
          <div className="page-sub">Week of {weekStart.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</div>
        </div>
        <div className="flex-row gap-8">
          <button className="btn btn-outline btn-sm" onClick={() => {
            const d = new Date(weekStart); d.setDate(d.getDate() - 7); setWeekStart(d);
          }}><I.ChevronL size={14} /></button>
          <button className="btn btn-outline btn-sm" onClick={() => setWeekStart(startOfWeek(new Date()))}>Today</button>
          <button className="btn btn-outline btn-sm" onClick={() => {
            const d = new Date(weekStart); d.setDate(d.getDate() + 7); setWeekStart(d);
          }}><I.ChevronR size={14} /></button>
          {can('appointments.write') && (
            <button className="btn btn-accent" onClick={() => setCreateOpen(true)}>
              <I.Plus size={14} /> New appointment
            </button>
          )}
        </div>
      </div>

      <div className="mt-16">
        <div className="cal-grid">
          <div className="cal-h"></div>
          {days.map((d) => (
            <div key={d.toISOString()} className={`cal-h ${d.getTime() === today.getTime() ? 'today' : ''}`}>
              {d.toLocaleDateString('en-US', { weekday: 'short' })}<br />
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, color: 'var(--ink-2)' }}>{d.getDate()}</span>
            </div>
          ))}
          {HOURS.map((h) => (
            <div key={h} style={{ display: 'contents' }}>
              <div className="cal-hour">{h <= 12 ? h : h - 12}{h < 12 ? 'a' : 'p'}</div>
              {days.map((d) => {
                const cellStart = new Date(d); cellStart.setHours(h, 0, 0, 0);
                const cellEnd = new Date(d); cellEnd.setHours(h + 1, 0, 0, 0);
                const inCell = appts.filter((a) => {
                  const at = new Date(a.scheduled_at).getTime();
                  return at >= cellStart.getTime() && at < cellEnd.getTime();
                });
                return (
                  <div key={`${d.toISOString()}-${h}`} className="cal-cell">
                    {inCell.map((a) => (
                      <div
                        key={a.id}
                        className={`cal-event ${a.status === 'no_show' || a.status === 'cancelled' ? 'urgent' : ''}`}
                        onClick={() => router.push(`/patients/${a.patient_id}`)}
                        title={a.reason ?? ''}
                      >
                        <div className="ce-time">{fmtTime(a.scheduled_at)} · {a.duration_min}m</div>
                        <div style={{ fontWeight: 500 }}>
                          {a.patient ? `${a.patient.first_name} ${a.patient.last_name}` : 'Patient'}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-24">
        <div className="kicker mb-8">All this week · {appts.length} appointments</div>
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>When</th><th>Patient</th><th>Provider</th><th>Reason</th><th>Status</th><th>Room</th></tr></thead>
              <tbody>
                {appts.length === 0 && <tr className="empty-row"><td colSpan={6}>No appointments this week.</td></tr>}
                {appts.map((a) => (
                  <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/patients/${a.patient_id}`)}>
                    <td className="mono muted">{new Date(a.scheduled_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
                    <td><a className="row-link">{a.patient?.first_name} {a.patient?.last_name}</a></td>
                    <td>{a.provider?.full_name ?? '—'}</td>
                    <td>{a.reason ?? '—'}</td>
                    <td><Pill variant={a.status}>{a.status.replace('_', ' ')}</Pill></td>
                    <td className="muted">{a.room ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <CreateAppointmentModal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          if (params?.get('new')) router.replace('/appointments');
        }}
        onCreated={() => {
          push('Appointment scheduled');
          setCreateOpen(false);
          load();
        }}
      />
    </div>
  );
}

function CreateAppointmentModal({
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
  const [providers, setProviders] = useState<Staff[]>([]);
  const [patientId, setPatientId] = useState('');
  const [providerId, setProviderId] = useState('');
  const [when, setWhen] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return d.toISOString().slice(0, 16);
  });
  const [duration, setDuration] = useState(30);
  const [reason, setReason] = useState('');
  const [room, setRoom] = useState('');
  const [status, setStatus] = useState<AppointmentStatus>('scheduled');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !active) return;
    (async () => {
      const supabase = getSupabase();
      const [{ data: p }, { data: s }] = await Promise.all([
        supabase.from('patients').select('*').eq('center_id', active.center.id).order('last_name'),
        supabase.from('staff').select('*').eq('center_id', active.center.id).eq('active', true).order('full_name'),
      ]);
      setPatients(p ?? []);
      setProviders(s ?? []);
    })();
  }, [open, active]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data, error } = await supabase.from('appointments').insert({
      center_id: active.center.id,
      patient_id: patientId,
      provider_id: providerId || null,
      scheduled_at: new Date(when).toISOString(),
      duration_min: duration,
      reason: reason.trim() || null,
      room: room.trim() || null,
      status,
    }).select('id').single();
    setBusy(false);
    if (error) {
      setErr(error.message);
      return;
    }
    audit({ action: 'create', entity: 'appointment', entityId: data?.id ?? null, metadata: { patient_id: patientId } });
    onCreated();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Schedule appointment"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !patientId || !when}>{busy ? 'Saving…' : 'Schedule'}</button>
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
          <label>Provider</label>
          <select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
            <option value="">Any</option>
            {providers.map((s) => (
              <option key={s.id} value={s.id}>{s.full_name}{s.title ? ` · ${s.title}` : ''}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="row3">
        <div className="field">
          <label>When *</label>
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required />
        </div>
        <div className="field">
          <label>Duration (min)</label>
          <input type="number" min={5} step={5} value={duration} onChange={(e) => setDuration(parseInt(e.target.value) || 30)} />
        </div>
        <div className="field">
          <label>Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as AppointmentStatus)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
          </select>
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>Reason</label>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Follow-up, Annual check-up" />
        </div>
        <div className="field">
          <label>Room</label>
          <input value={room} onChange={(e) => setRoom(e.target.value)} />
        </div>
      </div>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
