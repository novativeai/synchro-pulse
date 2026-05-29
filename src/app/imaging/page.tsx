'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { ImagingModality, ImagingPriority, ImagingStudy, Patient, Staff } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDateTime, relativeTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

const MODALITIES: ImagingModality[] = ['xray', 'ct', 'mri', 'ultrasound', 'mammogram', 'pet', 'fluoroscopy', 'other'];
const PRIORITY_ORDER: Record<ImagingPriority, number> = { stat: 0, urgent: 1, routine: 2 };

interface Row extends ImagingStudy {
  patient?: Pick<Patient, 'first_name' | 'last_name' | 'mrn'> | null;
  assignee?: Pick<Staff, 'full_name' | 'initials' | 'color'> | null;
}

type View = 'all' | 'worklist' | 'mine';

export default function ImagingPage() {
  return (
    <Suspense fallback={<div className="page"><div className="muted">Loading…</div></div>}>
      <ImagingInner />
    </Suspense>
  );
}

function ImagingInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [orderOpen, setOrderOpen] = useState(false);
  const [filterMod, setFilterMod] = useState<ImagingModality | ''>('');
  const [view, setView] = useState<View>('worklist');

  const load = useMemo(() => async () => {
    if (!active) return;
    setLoading(true);
    const supabase = getSupabase();
    let q = supabase
      .from('imaging_studies')
      .select('*, patient:patients(first_name, last_name, mrn), assignee:staff!imaging_studies_assigned_to_fkey(full_name, initials, color)')
      .eq('center_id', active.center.id)
      .order('created_at', { ascending: false })
      .limit(500);
    if (filterMod) q = q.eq('modality', filterMod);
    if (view === 'worklist') q = q.in('status', ['ordered', 'acquired', 'read']);
    if (view === 'mine') q = q.eq('assigned_to', active.staff.id);
    const { data } = await q;
    // Sort STAT first, then by created_at desc within priority.
    const sorted = (data ?? []).slice() as Row[];
    sorted.sort((a, b) => {
      const pa = PRIORITY_ORDER[a.priority] ?? 2;
      const pb = PRIORITY_ORDER[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    setRows(sorted);
    setLoading(false);
  }, [active, filterMod, view]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (params?.get('new')) setOrderOpen(true);
  }, [params]);

  if (!active) return null;

  const stat = rows.filter((r) => r.priority === 'stat' && r.status !== 'finalized').length;
  const urgent = rows.filter((r) => r.priority === 'urgent' && r.status !== 'finalized').length;

  const assignToMe = async (row: Row) => {
    const supabase = getSupabase();
    await supabase.from('imaging_studies').update({ assigned_to: active.staff.id }).eq('id', row.id);
    audit({ action: 'update', entity: 'imaging_study', entityId: row.id, metadata: { assigned_to: active.staff.id } });
    push(`Assigned ${row.modality.toUpperCase()} study to you`);
    load();
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Imaging Studies</h1>
          <div className="page-sub">
            {rows.length} in view{stat > 0 && <> · <span style={{ color: 'var(--pulse)' }}>{stat} STAT</span></>}{urgent > 0 && <> · <span style={{ color: 'var(--warn)' }}>{urgent} urgent</span></>}
          </div>
        </div>
        {can('imaging.order') && (
          <button className="btn btn-accent" onClick={() => setOrderOpen(true)}>
            <I.Plus size={14} /> Order study
          </button>
        )}
      </div>

      <div className="flex-row gap-8 mt-16 mb-16 justify-between">
        <div className="pill-tabs">
          <button className={`pill-tab ${view === 'worklist' ? 'active' : ''}`} onClick={() => setView('worklist')}>Worklist</button>
          <button className={`pill-tab ${view === 'mine' ? 'active' : ''}`} onClick={() => setView('mine')}>Assigned to me</button>
          <button className={`pill-tab ${view === 'all' ? 'active' : ''}`} onClick={() => setView('all')}>All</button>
        </div>
        <div className="flex-row gap-6 flex-wrap">
          <button className={`chip ${filterMod === '' ? 'active' : ''}`} onClick={() => setFilterMod('')}>All modalities</button>
          {MODALITIES.map((m) => (
            <button key={m} className={`chip ${filterMod === m ? 'active' : ''}`} onClick={() => setFilterMod(m)}>
              {m.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr><th></th><th>Date</th><th>Patient</th><th>Modality</th><th>Body part</th><th>Status</th><th>AI</th><th>Assigned</th><th></th></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
              {!loading && rows.length === 0 && <tr className="empty-row"><td colSpan={9}>No studies in this view.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/imaging/${r.id}`)}>
                  <td>
                    {r.priority === 'stat' && <Pill variant="critical">STAT</Pill>}
                    {r.priority === 'urgent' && <Pill variant="urgent">urgent</Pill>}
                    {r.priority === 'routine' && <span className="muted text-sm">·</span>}
                  </td>
                  <td className="mono muted">{relativeTime(r.created_at)}</td>
                  <td>
                    <a className="row-link">{r.patient?.first_name} {r.patient?.last_name}</a>
                    <div className="muted text-sm mono">{r.patient?.mrn}</div>
                  </td>
                  <td>{r.modality.toUpperCase()}</td>
                  <td>{r.body_part ?? '—'}</td>
                  <td><Pill variant={r.status}>{r.status}</Pill></td>
                  <td>{r.ai_findings ? <Pill variant="active">tagged</Pill> : <span className="muted text-sm">—</span>}</td>
                  <td>
                    {r.assigned_to ? (
                      <div className="flex-row gap-6">
                        <span className="avatar" style={{ background: r.assignee?.color ?? 'var(--ink-3)' }}>
                          {r.assignee?.initials ?? '?'}
                        </span>
                        <span className="muted text-sm">{r.assignee?.full_name ?? '—'}</span>
                      </div>
                    ) : (
                      <span className="muted text-sm">unassigned</span>
                    )}
                  </td>
                  <td>
                    {can('imaging.assign') && r.assigned_to !== active.staff.id && r.status !== 'finalized' && (
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={(e) => { e.stopPropagation(); assignToMe(r); }}
                      >
                        Take
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <OrderStudyModal
        open={orderOpen}
        defaultPatientId={params?.get('patient') ?? ''}
        onClose={() => {
          setOrderOpen(false);
          if (params?.get('new')) router.replace('/imaging');
        }}
        onCreated={(id) => {
          push('Imaging study created');
          setOrderOpen(false);
          router.push(`/imaging/${id}`);
        }}
      />
    </div>
  );
}

function OrderStudyModal({
  open,
  defaultPatientId,
  onClose,
  onCreated,
}: {
  open: boolean;
  defaultPatientId: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { active } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientId, setPatientId] = useState(defaultPatientId);
  const [modality, setModality] = useState<ImagingModality>('xray');
  const [bodyPart, setBodyPart] = useState('');
  const [indication, setIndication] = useState('');
  const [priority, setPriority] = useState<ImagingPriority>('routine');
  const [consent, setConsent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setPatientId(defaultPatientId);
  }, [defaultPatientId, open]);

  useEffect(() => {
    if (!open || !active) return;
    (async () => {
      const supabase = getSupabase();
      const { data } = await supabase
        .from('patients')
        .select('*')
        .eq('center_id', active.center.id)
        .eq('deceased', false)
        .order('last_name');
      setPatients(data ?? []);
    })();
  }, [open, active]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('imaging_studies')
      .insert({
        center_id: active.center.id,
        patient_id: patientId,
        ordered_by: active.staff.id,
        modality,
        body_part: bodyPart.trim() || null,
        indication: indication.trim() || null,
        priority,
        consented_for_training: consent,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error || !data) {
      setErr(error?.message ?? 'Could not create study.');
      return;
    }
    audit({ action: 'create', entity: 'imaging_study', entityId: data.id, metadata: { modality, priority, patient_id: patientId } });
    onCreated(data.id);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New imaging study"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !patientId}>
            {busy ? 'Creating…' : 'Create study'}
          </button>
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
          <label>Modality *</label>
          <select value={modality} onChange={(e) => setModality(e.target.value as ImagingModality)}>
            {MODALITIES.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Body part</label>
          <input value={bodyPart} onChange={(e) => setBodyPart(e.target.value)} placeholder="e.g. Chest, Right knee" />
        </div>
        <div className="field">
          <label>Priority</label>
          <select value={priority} onChange={(e) => setPriority(e.target.value as ImagingPriority)}>
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
            <option value="stat">STAT</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label>Clinical indication</label>
        <textarea value={indication} onChange={(e) => setIndication(e.target.value)} />
      </div>
      <label className="flex-row gap-8" style={{ cursor: 'pointer' }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Consent to use anonymized images for AI training datasets</span>
      </label>
      {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}

void fmtDateTime;
