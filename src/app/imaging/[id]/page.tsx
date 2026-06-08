'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useRef, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type {
  ImagingAnnotation,
  ImagingFile,
  ImagingStudy,
  Patient,
  Staff,
} from '@/lib/database.types';
import { authHeaders, getSupabase } from '@/lib/supabase/client';
import { fmtDateTime, relativeTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

const COMMON_LABELS = ['Normal', 'Pneumonia', 'COVID-19', 'Tuberculosis', 'Lung nodule', 'Fracture', 'Pleural effusion', 'Cardiomegaly', 'Mass', 'Stroke', 'Other'];

export default function ImagingDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [study, setStudy] = useState<ImagingStudy | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [files, setFiles] = useState<ImagingFile[]>([]);
  const [annotations, setAnnotations] = useState<ImagingAnnotation[]>([]);
  const [annotators, setAnnotators] = useState<Map<string, Staff>>(new Map());
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [report, setReport] = useState('');
  const [annotateOpen, setAnnotateOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const reload = async () => {
    const supabase = getSupabase();
    const [{ data: s }, { data: f }, { data: a }] = await Promise.all([
      supabase.from('imaging_studies').select('*').eq('id', id).maybeSingle(),
      supabase.from('imaging_files').select('*').eq('study_id', id).order('created_at'),
      supabase.from('imaging_annotations').select('*').eq('study_id', id).order('created_at', { ascending: false }),
    ]);
    setStudy(s ?? null);
    setReport(s?.report ?? '');
    setFiles(f ?? []);
    setAnnotations(a ?? []);
    if (s?.patient_id) {
      const { data: p } = await supabase.from('patients').select('*').eq('id', s.patient_id).maybeSingle();
      setPatient(p ?? null);
    }
    if ((a ?? []).length) {
      const ids = Array.from(new Set((a ?? []).map((x) => x.annotator_id).filter((x): x is string => !!x)));
      if (ids.length) {
        const { data: staffList } = await supabase.from('staff').select('*').in('id', ids);
        setAnnotators(new Map((staffList ?? []).map((s) => [s.id, s])));
      }
    }
    if (!activeFileId && (f ?? []).length) setActiveFileId(f![0].id);
  };

  useEffect(() => {
    if (!active) return;
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, active]);

  useEffect(() => {
    if (!activeFileId) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch('/api/imaging/view-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ fileId: activeFileId }),
      });
      if (!res.ok) return;
      const { url } = await res.json();
      if (!cancelled) setPreviewUrl(url);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeFileId]);

  const upload = async (file: File) => {
    if (!study) return;
    const MAX_BYTES = 100 * 1024 * 1024;
    if (file.size > MAX_BYTES) {
      push(`File too large (max ${Math.round(MAX_BYTES / (1024 * 1024))} MB)`, { variant: 'danger' });
      return;
    }
    setUploading(true);
    const presignRes = await fetch('/api/imaging/upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({
        studyId: study.id,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        contentLength: file.size,
      }),
    });
    if (!presignRes.ok) {
      const err = await presignRes.json();
      push(`Upload failed: ${err.error}`, { variant: 'danger' });
      setUploading(false);
      return;
    }
    const { url, key } = await presignRes.json();
    const putRes = await fetch(url, { method: 'PUT', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
    if (!putRes.ok) {
      push('Upload to R2 failed', { variant: 'danger' });
      setUploading(false);
      return;
    }
    const supabase = getSupabase();
    const { data } = await supabase
      .from('imaging_files')
      .insert({
        study_id: study.id,
        storage_path: key,
        file_name: file.name,
        mime_type: file.type || null,
        size_bytes: file.size,
        is_primary: files.length === 0,
      })
      .select()
      .single();
    if (data) {
      setFiles((s) => [...s, data]);
      setActiveFileId(data.id);
      audit({ action: 'upload', entity: 'imaging_file', entityId: data.id, metadata: { study_id: study.id, size_bytes: file.size } });
      if (study.status === 'ordered') {
        await supabase.from('imaging_studies').update({ status: 'acquired', acquired_at: new Date().toISOString() }).eq('id', study.id);
        setStudy({ ...study, status: 'acquired', acquired_at: new Date().toISOString() });
      }
    }
    setUploading(false);
    push('File uploaded to R2');
  };

  const onFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) await upload(f);
    e.target.value = '';
  };

  const saveReport = async () => {
    if (!study) return;
    const supabase = getSupabase();
    await supabase
      .from('imaging_studies')
      .update({ report: report.trim() || null, status: 'read', read_by: active?.staff.id ?? null })
      .eq('id', study.id);
    audit({ action: 'sign', entity: 'imaging_study', entityId: study.id });
    push('Report saved');
    reload();
  };

  const finalize = async () => {
    if (!study) return;
    const supabase = getSupabase();
    await supabase.from('imaging_studies').update({ status: 'finalized' }).eq('id', study.id);
    audit({ action: 'update', entity: 'imaging_study', entityId: study.id, metadata: { status: 'finalized' } });
    push('Study finalized');
    reload();
  };

  const addAnnotation = async (label: string, confidence: number, notes: string) => {
    if (!study || !active) return;
    const supabase = getSupabase();
    const { data } = await supabase
      .from('imaging_annotations')
      .insert({
        study_id: study.id,
        annotator_id: active.staff.id,
        label,
        confidence,
        notes: notes.trim() || null,
      })
      .select()
      .single();
    if (data) {
      setAnnotations((s) => [data, ...s]);
      audit({ action: 'annotate', entity: 'imaging_annotation', entityId: data.id, metadata: { study_id: study.id, label } });
    }
  };

  const deleteAnnotation = async (annId: string) => {
    const supabase = getSupabase();
    await supabase.from('imaging_annotations').delete().eq('id', annId);
    setAnnotations((s) => s.filter((a) => a.id !== annId));
    audit({ action: 'delete', entity: 'imaging_annotation', entityId: annId });
  };

  if (!active) return null;
  if (!study) return <div className="page"><div className="muted">Loading study…</div></div>;

  return (
    <div className="page">
      <div className="flex-row gap-8 mb-12">
        <button className="btn btn-ghost btn-sm" onClick={() => router.push('/imaging')}>
          <I.ChevronL size={12} /> Imaging
        </button>
        {patient && (
          <button className="btn btn-ghost btn-sm" onClick={() => router.push(`/patients/${patient.id}`)}>
            <I.User size={12} /> {patient.first_name} {patient.last_name}
          </button>
        )}
        <Pill variant={study.status}>{study.status}</Pill>
        {study.consented_for_training && <Pill variant="completed">AI training consent</Pill>}
        {study.priority === 'stat' && <Pill variant="critical">STAT</Pill>}
        {study.priority === 'urgent' && <Pill variant="urgent">urgent</Pill>}
      </div>

      <div className="flex-row justify-between items-start mb-16">
        <div>
          <h1 className="page-title">{study.modality.toUpperCase()} · {study.body_part ?? 'study'}</h1>
          <div className="muted text-sm">Created {fmtDateTime(study.created_at)}</div>
          {study.indication && <div className="text-sm mt-4">Indication: {study.indication}</div>}
        </div>
        <div className="flex-row gap-8">
          {can('imaging.upload') && (
            <>
              <input ref={fileInput} type="file" hidden onChange={onFileSelect} accept="image/*,application/dicom" />
              <button className="btn btn-outline" disabled={uploading} onClick={() => fileInput.current?.click()}>
                <I.Upload size={13} /> {uploading ? 'Uploading…' : 'Upload image'}
              </button>
            </>
          )}
          {can('imaging.annotate') && (
            <button className="btn btn-accent" onClick={() => setAnnotateOpen(true)}>
              <I.Sparkle size={13} /> Annotate
            </button>
          )}
          {study.status === 'read' && (
            <button className="btn btn-primary" onClick={finalize}>Finalize</button>
          )}
        </div>
      </div>

      <div className="grid-detail">
        <div className="flex-col gap-16">
          <div className="card">
            <div className="card-h"><h3>Files · {files.length}</h3></div>
            <div>
              {files.length === 0 && (
                <div className="empty" style={{ padding: 24 }}>
                  <I.Xray size={28} />
                  <div>No files yet. Upload images to begin.</div>
                </div>
              )}
              {files.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setActiveFileId(f.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '10px 16px',
                    borderBottom: '1px solid var(--line)',
                    background: activeFileId === f.id ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 500, fontSize: 13 }}>{f.file_name}</div>
                    <div className="muted text-sm">
                      {f.mime_type ?? 'unknown'} · {f.size_bytes ? (f.size_bytes / 1024).toFixed(0) + 'kB' : '—'} · {relativeTime(f.created_at)}
                    </div>
                  </div>
                  {f.is_primary && <Pill variant="active">primary</Pill>}
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-h"><h3>Annotations · {annotations.length}</h3></div>
            <div>
              {annotations.length === 0 && (
                <div className="empty" style={{ padding: 24 }}>
                  <I.Tag size={20} />
                  <div>No annotations yet.</div>
                </div>
              )}
              {annotations.map((a) => (
                <div key={a.id} style={{ padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
                  <div className="flex-row justify-between">
                    <Pill variant="active">{a.label}</Pill>
                    <button className="icon-btn" onClick={() => deleteAnnotation(a.id)} data-tip="Remove">
                      <I.X size={13} />
                    </button>
                  </div>
                  <div className="muted text-sm mt-4">
                    by {annotators.get(a.annotator_id ?? '')?.full_name ?? 'Unknown'} · conf {(a.confidence * 100).toFixed(0)}% · {relativeTime(a.created_at)}
                  </div>
                  {a.notes && <div className="text-sm mt-4">{a.notes}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex-col gap-16">
          <div className="img-viewer">
            {previewUrl ? <img src={previewUrl} alt="study" /> : <div className="muted">{activeFileId ? 'Loading…' : 'Select a file'}</div>}
          </div>

          <div className="card">
            <div className="card-h"><h3><I.Note size={14} /> Radiology report</h3></div>
            <div className="card-b">
              <textarea
                style={{ width: '100%', minHeight: 160, border: '1px solid var(--line-2)', borderRadius: 8, padding: '10px 12px', fontSize: 14, fontFamily: 'inherit' }}
                value={report}
                onChange={(e) => setReport(e.target.value)}
                placeholder="Findings, impression, recommendations…"
              />
              <button className="btn btn-accent mt-12" onClick={saveReport}>Save & mark read</button>
            </div>
          </div>

          {study.ai_findings && (
            <div className="ai-panel">
              <h4><I.Brain size={14} /> AI findings</h4>
              <pre style={{ fontSize: 12, margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(study.ai_findings, null, 2)}</pre>
              {study.ai_model_version && <div className="muted text-sm mt-8">Model: {study.ai_model_version}</div>}
            </div>
          )}
        </div>
      </div>

      <AnnotateModal
        open={annotateOpen}
        onClose={() => setAnnotateOpen(false)}
        onSubmit={async (l, c, n) => {
          await addAnnotation(l, c, n);
          setAnnotateOpen(false);
          push('Annotation saved');
        }}
      />
    </div>
  );
}

function AnnotateModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (label: string, confidence: number, notes: string) => void;
}) {
  const [label, setLabel] = useState('Normal');
  const [confidence, setConfidence] = useState(1.0);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) {
      setLabel('Normal');
      setConfidence(1.0);
      setNotes('');
    }
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add annotation"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={() => onSubmit(label, confidence, notes)}>Add</button>
        </>
      }
    >
      <div className="field">
        <label>Label</label>
        <div className="flex-row gap-6 flex-wrap">
          {COMMON_LABELS.map((l) => (
            <button key={l} type="button" className={`chip ${label === l ? 'active' : ''}`} onClick={() => setLabel(l)}>{l}</button>
          ))}
        </div>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Or type custom label" />
      </div>
      <div className="field">
        <label>Confidence ({(confidence * 100).toFixed(0)}%)</label>
        <input
          type="range"
          min={0.1}
          max={1.0}
          step={0.05}
          value={confidence}
          onChange={(e) => setConfidence(parseFloat(e.target.value))}
        />
      </div>
      <div className="field">
        <label>Notes</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observations, region of interest…" />
      </div>
      <div className="text-sm muted">
        Annotations contribute to the federated AI training pool when the patient&apos;s consent is granted.
      </div>
    </Modal>
  );
}
