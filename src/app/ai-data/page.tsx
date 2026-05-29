'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { AiDataset, AiSourceType } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate } from '@/lib/utils';
import { useAuth } from '@/store/auth';

const ALL_SOURCE_TYPES: { value: AiSourceType; label: string; hint: string }[] = [
  { value: 'imaging_study', label: 'Imaging study', hint: 'X-ray, CT, MRI files + annotations + AI findings' },
  { value: 'vital_trajectory', label: 'Vital trajectory', hint: 'Time-series of BP, HR, SpO2 etc. per patient' },
  { value: 'lab_trajectory', label: 'Lab trajectory', hint: 'Longitudinal lab values per test code per patient' },
  { value: 'diagnosis_sequence', label: 'Diagnosis sequence', hint: 'Ordered ICD-10 progression per patient' },
  { value: 'encounter', label: 'Encounter (SOAP text)', hint: 'Signed encounter notes with PHI-scrubbed SOAP' },
  { value: 'immunization', label: 'Immunization', hint: 'Vaccine dose records (CVX + age band)' },
  { value: 'mar', label: 'Medication administration', hint: 'Per-dose given/held/refused records' },
  { value: 'encounter_attachment', label: 'Encounter attachment', hint: 'ECG strips, wound photos, scanned consent' },
];

export default function AiDataLakePage() {
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [datasets, setDatasets] = useState<AiDataset[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useMemo(() => async () => {
    if (!active) return;
    setLoading(true);
    const supabase = getSupabase();
    const { data } = await supabase.from('ai_datasets').select('*').order('created_at', { ascending: false });
    setDatasets(data ?? []);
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
          <h1 className="page-title">AI Data Lake</h1>
          <div className="page-sub">
            {datasets.length} datasets · de-identified, consent-gated training data across {ALL_SOURCE_TYPES.length} clinical surfaces
          </div>
        </div>
        {can('ai.curate') && (
          <button className="btn btn-accent" onClick={() => setCreateOpen(true)}>
            <I.Plus size={14} /> New dataset
          </button>
        )}
      </div>

      <div className="ai-panel mt-16">
        <h4><I.Database size={14} /> Pipeline surfaces</h4>
        <div className="grid-2 mt-12">
          {ALL_SOURCE_TYPES.map((s) => (
            <div key={s.value} className="flex-row gap-8" style={{ alignItems: 'flex-start' }}>
              <I.Check size={14} style={{ color: 'var(--accent)', marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{s.label}</div>
                <div className="muted text-sm">{s.hint}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid-3 mt-24">
        {loading && <div className="card" style={{ gridColumn: 'span 3' }}><div className="card-b muted">Loading…</div></div>}
        {!loading && datasets.length === 0 && (
          <div className="card" style={{ gridColumn: 'span 3' }}>
            <div className="empty" style={{ padding: 36 }}>
              <I.Database size={32} />
              <div>No datasets yet — create one and use the cohort builder to materialize items.</div>
            </div>
          </div>
        )}
        {datasets.map((d) => (
          <button
            key={d.id}
            className="card"
            style={{ textAlign: 'left', cursor: 'pointer' }}
            onClick={() => router.push(`/ai-data/${d.id}`)}
          >
            <div className="card-h">
              <h3>{d.name}</h3>
              <Pill variant={d.status === 'sealed' ? 'completed' : d.status === 'exported' ? 'active' : 'draft'}>{d.status}</Pill>
            </div>
            <div className="card-b">
              <div className="muted text-sm">{d.purpose ?? '—'}</div>
              <div className="kicker mt-12">Source types</div>
              <div className="flex-row gap-6 flex-wrap mt-4">
                {d.source_types.length === 0 ? <span className="muted text-sm">unset</span> : d.source_types.map((t) => <Pill key={t} variant="ordered">{t.replace('_', ' ')}</Pill>)}
              </div>
              <div className="kicker mt-12">Items</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 24 }}>{d.item_count}</div>
              <div className="muted text-sm mt-8">Created {fmtDate(d.created_at)}</div>
            </div>
          </button>
        ))}
      </div>

      <CreateDatasetModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          push('Dataset created');
          setCreateOpen(false);
          router.push(`/ai-data/${id}`);
        }}
      />
    </div>
  );
}

function CreateDatasetModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { active } = useAuth();
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('imaging_classification');
  const [description, setDescription] = useState('');
  const [sourceTypes, setSourceTypes] = useState<AiSourceType[]>(['imaging_study']);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setPurpose('imaging_classification');
      setDescription('');
      setSourceTypes(['imaging_study']);
    }
  }, [open]);

  const toggleSourceType = (t: AiSourceType) => {
    setSourceTypes((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  };

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    const supabase = getSupabase();
    const { data } = await supabase
      .from('ai_datasets')
      .insert({
        name: name.trim(),
        purpose,
        description: description.trim() || null,
        source_types: sourceTypes,
        created_by: active.staff.id,
      })
      .select('id')
      .single();
    setBusy(false);
    if (data) {
      audit({ action: 'create', entity: 'ai_dataset', entityId: data.id, metadata: { name, purpose, source_types: sourceTypes } });
      onCreated(data.id);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New AI dataset"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" onClick={submit} disabled={busy || !name.trim() || sourceTypes.length === 0}>
            {busy ? 'Creating…' : 'Create'}
          </button>
        </>
      }
    >
      <div className="field">
        <label>Name *</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CXR-Pneumonia-2026Q2" />
      </div>
      <div className="field">
        <label>Purpose</label>
        <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
          <option value="imaging_classification">Imaging classification</option>
          <option value="imaging_segmentation">Imaging segmentation</option>
          <option value="epidemic_prediction">Epidemic prediction</option>
          <option value="risk_scoring">Patient risk scoring</option>
          <option value="medication_response">Medication response modeling</option>
          <option value="nlp_clinical_text">Clinical NLP</option>
          <option value="vaccine_effectiveness">Vaccine effectiveness</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div className="field">
        <label>Eligible source types *</label>
        <div className="grid-2">
          {ALL_SOURCE_TYPES.map((s) => (
            <label key={s.value} className={`chip ${sourceTypes.includes(s.value) ? 'active' : ''}`} style={{ height: 'auto', padding: '10px 12px', justifyContent: 'flex-start', cursor: 'pointer' }}>
              <input type="checkbox" checked={sourceTypes.includes(s.value)} onChange={() => toggleSourceType(s.value)} style={{ marginRight: 8 }} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 500 }}>{s.label}</div>
                <div className="muted text-sm">{s.hint}</div>
              </div>
            </label>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Description</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
    </Modal>
  );
}
