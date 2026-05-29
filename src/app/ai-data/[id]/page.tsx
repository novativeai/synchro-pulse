'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import type {
  AiConsentRevocation,
  AiDataset,
  AiDatasetVersion,
  AiSourceType,
} from '@/lib/database.types';
import { ICD10_COMMON } from '@/lib/icd10';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

type TabKey = 'overview' | 'cohort' | 'items' | 'versions' | 'stats' | 'revocations';

interface DatasetStats {
  dataset_id: string;
  item_count: number;
  patients_unique: number;
  consenting: number;
  revoked_in_set: number;
  by_source_type: Record<string, number>;
  by_modality: Record<string, number>;
  by_age_band: Record<string, number>;
  by_gender: Record<string, number>;
  by_center: Record<string, number>;
  by_country: Record<string, number>;
  splits: Record<string, number> | null;
  frozen_version_id: string | null;
}

export default function AiDatasetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<TabKey>('overview');
  const [dataset, setDataset] = useState<AiDataset | null>(null);
  const [versions, setVersions] = useState<AiDatasetVersion[]>([]);
  const [revocations, setRevocations] = useState<AiConsentRevocation[]>([]);
  const [stats, setStats] = useState<DatasetStats | null>(null);
  const [exportingVersionId, setExportingVersionId] = useState<string | null>(null);
  const [freezing, setFreezing] = useState(false);

  const reload = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: d }, { data: v }, { data: r }] = await Promise.all([
      supabase.from('ai_datasets').select('*').eq('id', id).maybeSingle(),
      supabase.from('ai_dataset_versions').select('*').eq('dataset_id', id).order('frozen_at', { ascending: false }),
      supabase
        .from('ai_consent_revocations')
        .select('*')
        .contains('affected_dataset_ids', [id])
        .order('revoked_at', { ascending: false }),
    ]);
    setDataset(d ?? null);
    setVersions(v ?? []);
    setRevocations(r ?? []);
    // Fetch stats from API.
    const statsRes = await fetch(`/api/ai-datasets/${id}/stats`);
    if (statsRes.ok) setStats(await statsRes.json());
  }, [active, id]);

  useEffect(() => {
    reload();
  }, [reload]);

  const exportLive = async () => {
    setExportingVersionId('live');
    try {
      const res = await fetch(`/api/ai-datasets/${id}/export`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export failed' }));
        push(`Export failed: ${err.error}`, { variant: 'danger' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${dataset?.name.replace(/[^\w-]/g, '_') ?? 'dataset'}-live-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      push('Live manifest exported');
    } finally {
      setExportingVersionId(null);
    }
  };

  const exportVersion = async (versionId: string, label: string) => {
    setExportingVersionId(versionId);
    try {
      const res = await fetch(`/api/ai-datasets/${id}/export?version=${versionId}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export failed' }));
        push(`Export failed: ${err.error}`, { variant: 'danger' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${dataset?.name.replace(/[^\w-]/g, '_') ?? 'dataset'}-${label}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      push(`Exported ${label}`);
    } finally {
      setExportingVersionId(null);
    }
  };

  const freeze = async (label: string | undefined, trainPct: number, valPct: number, notes: string) => {
    setFreezing(true);
    try {
      const res = await fetch(`/api/ai-datasets/${id}/freeze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version_label: label,
          split_ratios: { train: trainPct / 100, val: valPct / 100 },
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        push(`Freeze failed: ${json.error}`, { variant: 'danger' });
        return;
      }
      push(`Frozen as ${json.version_label} · ${json.manifest_hash.slice(0, 12)}…`);
      reload();
    } finally {
      setFreezing(false);
    }
  };

  if (!active) return null;
  if (!dataset) return <div className="page"><div className="muted">Loading dataset…</div></div>;

  return (
    <div className="page">
      <div className="flex-row gap-8 mb-12">
        <button className="btn btn-ghost btn-sm" onClick={() => router.push('/ai-data')}>
          <I.ChevronL size={12} /> AI Data Lake
        </button>
        <Pill variant={dataset.status === 'sealed' ? 'completed' : dataset.status === 'exported' ? 'active' : 'draft'}>{dataset.status}</Pill>
        {revocations.length > 0 && <Pill variant="urgent"><I.AlertTriangle size={11} /> {revocations.length} revocation(s)</Pill>}
      </div>

      <div className="flex-row justify-between items-start mb-24">
        <div>
          <h1 className="page-title">{dataset.name}</h1>
          <div className="muted text-sm">{dataset.purpose ?? '—'} · {dataset.item_count} items</div>
          {dataset.description && <div className="text-sm mt-4">{dataset.description}</div>}
        </div>
        <div className="flex-row gap-8">
          {can('ai.read') && (
            <button className="btn btn-outline" onClick={exportLive} disabled={exportingVersionId !== null}>
              <I.Download size={13} /> {exportingVersionId === 'live' ? 'Exporting…' : 'Export live'}
            </button>
          )}
        </div>
      </div>

      <div className="tabs">
        {(['overview', 'cohort', 'items', 'versions', 'stats', 'revocations'] as TabKey[]).map((t) => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
            {t === 'revocations' && revocations.length > 0 && <span style={{ marginLeft: 6, color: 'var(--pulse)' }}>{revocations.length}</span>}
            {t === 'versions' && versions.length > 0 && <span className="muted" style={{ marginLeft: 6 }}>{versions.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <OverviewTab dataset={dataset} versions={versions} onFreeze={(label, train, val, notes) => freeze(label, train, val, notes)} freezing={freezing} canFreeze={can('ai.curate') && dataset.item_count > 0} />
      )}
      {tab === 'cohort' && (
        <CohortBuilderTab dataset={dataset} onMaterialized={() => { push('Cohort materialized'); reload(); }} />
      )}
      {tab === 'items' && <ItemsTab datasetId={dataset.id} />}
      {tab === 'versions' && (
        <VersionsTab versions={versions} onExport={(vid, label) => exportVersion(vid, label)} exportingId={exportingVersionId} />
      )}
      {tab === 'stats' && <StatsTab stats={stats} />}
      {tab === 'revocations' && <RevocationsTab revocations={revocations} />}
    </div>
  );
}

function OverviewTab({
  dataset,
  versions,
  onFreeze,
  freezing,
  canFreeze,
}: {
  dataset: AiDataset;
  versions: AiDatasetVersion[];
  onFreeze: (label: string | undefined, train: number, val: number, notes: string) => void;
  freezing: boolean;
  canFreeze: boolean;
}) {
  const [freezeOpen, setFreezeOpen] = useState(false);
  const latestVersion = versions[0];

  return (
    <div className="grid-detail mt-16">
      <div className="flex-col gap-16">
        <div className="card">
          <div className="card-h"><h3>Source types</h3></div>
          <div className="card-b">
            <div className="flex-row gap-6 flex-wrap">
              {dataset.source_types.map((t) => <Pill key={t} variant="ordered">{t.replace('_', ' ')}</Pill>)}
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Latest version</h3></div>
          <div className="card-b">
            {!latestVersion && <div className="muted text-sm">Live (no frozen snapshot yet).</div>}
            {latestVersion && (
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 28 }}>{latestVersion.version_label}</div>
                <div className="muted text-sm mt-4">{latestVersion.item_count} items · {fmtDate(latestVersion.frozen_at)}</div>
                <div className="muted text-sm mono mt-8">
                  Hash: {latestVersion.manifest_hash?.slice(0, 24)}…
                </div>
                <div className="muted text-sm mono">Seed: {latestVersion.split_seed}</div>
              </div>
            )}
            {canFreeze && (
              <button className="btn btn-accent mt-12" onClick={() => setFreezeOpen(true)} disabled={freezing}>
                <I.Lock size={13} /> Freeze current items as new version
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="ai-panel">
        <h4><I.Shield size={14} /> De-identification methods applied on every export</h4>
        <ul>
          <li>SHA-256 salted pseudonyms for patient, study, encounter, attachment IDs</li>
          <li>HIPAA Safe Harbor §164.514 age generalization (90+ collapsed)</li>
          <li>Per-patient consistent ±365 day shift on all timestamps — preserves intra-patient temporal structure, obscures absolute dates</li>
          <li>Postal code truncated to first 3 characters</li>
          <li>Free-text PHI regex scrubbing (names, phone, email, SSN, MRN, dates, street addresses) on SOAP notes</li>
          <li>Quality gates: encounters require <code>signed</code> status; labs require <code>resulted</code>; imaging filtered to <code>consented_for_training</code></li>
          <li>Train / val / test split derived per patient (no leakage between sets)</li>
          <li>Patient AI-consent revocation propagates: removes future eligibility + logs reverse-index</li>
        </ul>
      </div>
      <FreezeModal
        open={freezeOpen}
        onClose={() => setFreezeOpen(false)}
        onConfirmed={(label, train, val, notes) => {
          onFreeze(label, train, val, notes);
          setFreezeOpen(false);
        }}
      />
    </div>
  );
}

function FreezeModal({
  open,
  onClose,
  onConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  onConfirmed: (label: string | undefined, train: number, val: number, notes: string) => void;
}) {
  const [label, setLabel] = useState('');
  const [train, setTrain] = useState(70);
  const [val, setVal] = useState(15);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) { setLabel(''); setTrain(70); setVal(15); setNotes(''); }
  }, [open]);

  const test = 100 - train - val;
  const invalid = train + val > 100 || train < 0 || val < 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Freeze dataset as immutable version"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent" disabled={invalid} onClick={() => onConfirmed(label.trim() || undefined, train, val, notes.trim())}>
            <I.Lock size={13} /> Freeze
          </button>
        </>
      }
    >
      <div className="text-sm muted mb-12">
        A frozen version is immutable — items can&apos;t be added or removed after this point.
        A SHA-256 manifest hash is recorded, and items are deterministically split into train/val/test
        by patient (no leak across sets).
      </div>
      <div className="field">
        <label>Version label (auto-incremented if blank)</label>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. v1.0" />
      </div>
      <div className="row3">
        <div className="field">
          <label>Train (%)</label>
          <input type="number" min={0} max={100} value={train} onChange={(e) => setTrain(parseInt(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label>Val (%)</label>
          <input type="number" min={0} max={100} value={val} onChange={(e) => setVal(parseInt(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label>Test (%)</label>
          <input type="number" disabled value={test} />
        </div>
      </div>
      {invalid && <div style={{ color: 'var(--danger)' }}>Train + Val must total ≤ 100.</div>}
      <div className="field">
        <label>Notes</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </Modal>
  );
}

function CohortBuilderTab({ dataset, onMaterialized }: { dataset: AiDataset; onMaterialized: () => void }) {
  const [sourceType, setSourceType] = useState<AiSourceType>(dataset.source_types[0] as AiSourceType || 'imaging_study');
  const [modalities, setModalities] = useState<string[]>([]);
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [genders, setGenders] = useState<string[]>([]);
  const [icd10, setIcd10] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [icdQuery, setIcdQuery] = useState('');
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<{ added: number; total: number; note?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const togglePoolItem = (list: string[], setter: (v: string[]) => void, v: string) => {
    if (list.includes(v)) setter(list.filter((x) => x !== v));
    else setter([...list, v]);
  };

  const submit = async () => {
    setRunning(true);
    setErr(null);
    setLastResult(null);
    const body: Record<string, unknown> = { source_type: sourceType };
    if (sourceType === 'imaging_study' && modalities.length) body.modalities = modalities;
    if (sourceType === 'imaging_study') body.finalized_only = true;
    if (sourceType === 'encounter') body.signed_only = true;
    if (dateFrom) body.date_from = dateFrom;
    if (dateTo) body.date_to = dateTo;
    const patientFilter: Record<string, unknown> = {};
    if (ageMin) patientFilter.age_min = parseInt(ageMin);
    if (ageMax) patientFilter.age_max = parseInt(ageMax);
    if (genders.length) patientFilter.gender = genders;
    if (icd10.length) patientFilter.icd10_codes = icd10;
    if (Object.keys(patientFilter).length) body.patient = patientFilter;

    const res = await fetch(`/api/ai-datasets/${dataset.id}/materialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    setRunning(false);
    if (!res.ok) {
      setErr(json.error ?? 'Materialize failed');
      return;
    }
    setLastResult(json);
    onMaterialized();
  };

  const icdMatches = ICD10_COMMON.filter((d) =>
    !icdQuery.trim() ||
    d.code.toLowerCase().includes(icdQuery.toLowerCase()) ||
    d.description.toLowerCase().includes(icdQuery.toLowerCase()),
  ).slice(0, 12);

  return (
    <div className="mt-16">
      <div className="card">
        <div className="card-h">
          <h3><I.Filter size={14} /> Cohort builder</h3>
          <span className="muted text-sm">Saved on the dataset · re-runnable</span>
        </div>
        <div className="card-b">
          <div className="field">
            <label>Source type to add</label>
            <select value={sourceType} onChange={(e) => setSourceType(e.target.value as AiSourceType)}>
              {dataset.source_types.map((t) => (
                <option key={t} value={t}>{t.replace('_', ' ')}</option>
              ))}
            </select>
          </div>

          {sourceType === 'imaging_study' && (
            <div className="field">
              <label>Modalities (optional)</label>
              <div className="flex-row gap-6 flex-wrap">
                {['xray', 'ct', 'mri', 'ultrasound', 'mammogram', 'pet'].map((m) => (
                  <button key={m} type="button" className={`chip ${modalities.includes(m) ? 'active' : ''}`} onClick={() => togglePoolItem(modalities, setModalities, m)}>
                    {m.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="row2">
            <div className="field">
              <label>Date from</label>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div className="field">
              <label>Date to</label>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          </div>

          <div className="row3">
            <div className="field">
              <label>Age min</label>
              <input type="number" value={ageMin} onChange={(e) => setAgeMin(e.target.value)} />
            </div>
            <div className="field">
              <label>Age max</label>
              <input type="number" value={ageMax} onChange={(e) => setAgeMax(e.target.value)} />
            </div>
            <div className="field">
              <label>Gender</label>
              <div className="flex-row gap-6 flex-wrap">
                {['male', 'female', 'other', 'unknown'].map((g) => (
                  <button key={g} type="button" className={`chip ${genders.includes(g) ? 'active' : ''}`} onClick={() => togglePoolItem(genders, setGenders, g)}>
                    {g}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="field">
            <label>ICD-10 codes (patient must have at least one)</label>
            <input value={icdQuery} onChange={(e) => setIcdQuery(e.target.value)} placeholder="Search ICD-10 codes or descriptions" />
            <div className="flex-row gap-6 flex-wrap mt-8" style={{ maxHeight: 120, overflow: 'auto' }}>
              {icdMatches.map((d) => (
                <button key={d.code} type="button" className={`chip ${icd10.includes(d.code) ? 'active' : ''}`} onClick={() => togglePoolItem(icd10, setIcd10, d.code)}>
                  {d.code} · {d.description}
                </button>
              ))}
            </div>
            {icd10.length > 0 && (
              <div className="flex-row gap-6 flex-wrap mt-8">
                {icd10.map((c) => (
                  <Pill key={c} variant="active">
                    {c}
                    <I.X size={11} style={{ cursor: 'pointer', marginLeft: 4 }} onClick={() => togglePoolItem(icd10, setIcd10, c)} />
                  </Pill>
                ))}
              </div>
            )}
          </div>

          <div className="flex-row justify-end mt-12">
            <button className="btn btn-accent" onClick={submit} disabled={running}>
              <I.Plus size={13} /> {running ? 'Materializing…' : 'Materialize cohort into dataset'}
            </button>
          </div>
          {lastResult && (
            <div className="text-sm mt-8" style={{ color: 'var(--success)' }}>
              Added {lastResult.added} new items · total now {lastResult.total}{lastResult.note ? ` · ${lastResult.note}` : ''}
            </div>
          )}
          {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
        </div>
      </div>
    </div>
  );
}

function ItemsTab({ datasetId }: { datasetId: string }) {
  const [items, setItems] = useState<Array<{ id: string; source_type: string; source_id: string; center_id: string; added_at: string }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = getSupabase();
      const { data } = await supabase
        .from('ai_dataset_items')
        .select('*')
        .eq('dataset_id', datasetId)
        .order('added_at', { ascending: false })
        .limit(500);
      if (!cancelled) {
        setItems(data ?? []);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [datasetId]);

  return (
    <div className="table-wrap mt-16">
      <div className="table-scroll">
        <table className="data">
          <thead><tr><th>Added</th><th>Source type</th><th>Source ID</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={3} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>}
            {!loading && items.length === 0 && <tr className="empty-row"><td colSpan={3}>No items yet — use the cohort builder.</td></tr>}
            {items.map((i) => (
              <tr key={i.id}>
                <td className="mono muted">{fmtDateTime(i.added_at)}</td>
                <td><Pill variant="ordered">{i.source_type.replace('_', ' ')}</Pill></td>
                <td className="mono muted">{i.source_id.slice(0, 8)}…</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function VersionsTab({
  versions,
  onExport,
  exportingId,
}: {
  versions: AiDatasetVersion[];
  onExport: (id: string, label: string) => void;
  exportingId: string | null;
}) {
  if (versions.length === 0) {
    return (
      <div className="empty mt-24" style={{ padding: 36 }}>
        <I.Layers size={32} />
        <div>No frozen versions yet. Freeze the live dataset from the Overview tab.</div>
      </div>
    );
  }
  return (
    <div className="mt-16 flex-col gap-12">
      {versions.map((v) => (
        <div key={v.id} className="card">
          <div className="card-h">
            <h3>{v.version_label}</h3>
            <div className="flex-row gap-8">
              <button className="btn btn-outline btn-sm" onClick={() => onExport(v.id, v.version_label)} disabled={exportingId === v.id}>
                <I.Download size={13} /> {exportingId === v.id ? 'Exporting…' : 'Export'}
              </button>
            </div>
          </div>
          <div className="card-b">
            <div className="grid-3">
              <div>
                <div className="kicker">Items</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 22 }}>{v.item_count}</div>
              </div>
              <div>
                <div className="kicker">Frozen</div>
                <div className="text-sm">{fmtDateTime(v.frozen_at)}</div>
              </div>
              <div>
                <div className="kicker">Split seed</div>
                <div className="mono text-sm">{v.split_seed}</div>
              </div>
            </div>
            <div className="kicker mt-12">Manifest hash</div>
            <div className="mono text-sm" style={{ wordBreak: 'break-all' }}>{v.manifest_hash}</div>
            {v.notes && (
              <>
                <div className="kicker mt-12">Notes</div>
                <div className="text-sm">{v.notes}</div>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function StatsTab({ stats }: { stats: DatasetStats | null }) {
  if (!stats) return <div className="muted mt-16">Loading stats…</div>;

  return (
    <div className="mt-16 flex-col gap-16">
      <div className="grid-4">
        <Kpi label="Items" value={stats.item_count} />
        <Kpi label="Unique patients" value={stats.patients_unique} />
        <Kpi label="Consenting" value={stats.consenting} />
        <Kpi label="Revoked in set" value={stats.revoked_in_set} accent={stats.revoked_in_set > 0 ? 'var(--pulse)' : undefined} />
      </div>
      {stats.splits && (
        <div className="card">
          <div className="card-h"><h3>Train / Val / Test split</h3></div>
          <div className="card-b">
            <BucketBars buckets={stats.splits} />
          </div>
        </div>
      )}
      <div className="grid-2">
        <Card title="By source type" buckets={stats.by_source_type} />
        {Object.keys(stats.by_modality).length > 0 && <Card title="By imaging modality" buckets={stats.by_modality} />}
        <Card title="By age band" buckets={stats.by_age_band} />
        <Card title="By gender" buckets={stats.by_gender} />
        <Card title="By center" buckets={stats.by_center} />
        <Card title="By country" buckets={stats.by_country} />
      </div>
    </div>
  );
}

function Card({ title, buckets }: { title: string; buckets: Record<string, number> }) {
  return (
    <div className="card">
      <div className="card-h"><h3>{title}</h3></div>
      <div className="card-b">
        <BucketBars buckets={buckets} />
      </div>
    </div>
  );
}

function BucketBars({ buckets }: { buckets: Record<string, number> }) {
  const entries = Object.entries(buckets).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <div className="muted text-sm">No data.</div>;
  const max = Math.max(...entries.map(([, v]) => v));
  return (
    <div className="flex-col gap-8">
      {entries.map(([k, v]) => (
        <div key={k}>
          <div className="flex-row justify-between text-sm mb-4">
            <span>{k}</span>
            <span className="mono">{v}</span>
          </div>
          <div className="progress">
            <div style={{ width: `${(v / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Kpi({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="kpi">
      <div className="k-label">{label}</div>
      <div className="k-value" style={accent ? { color: accent } : undefined}>{value}</div>
    </div>
  );
}

function RevocationsTab({ revocations }: { revocations: AiConsentRevocation[] }) {
  if (revocations.length === 0) {
    return (
      <div className="empty mt-24" style={{ padding: 36 }}>
        <I.ShieldCheck size={32} />
        <div>No consent revocations have affected this dataset.</div>
      </div>
    );
  }
  return (
    <div className="mt-16">
      <div className="ai-panel">
        <h4><I.AlertTriangle size={14} /> Patients revoked consent after their data entered this dataset</h4>
        <div className="text-sm">
          Future eligibility was removed automatically. Frozen versions remain immutable for ML
          reproducibility, but downstream consumers should be notified to honour the revocation.
        </div>
      </div>
      <div className="table-wrap mt-12">
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Revoked</th><th>Patient (token)</th><th>Reason</th><th>Affected versions</th></tr></thead>
            <tbody>
              {revocations.map((r) => (
                <tr key={r.id}>
                  <td className="mono muted">{fmtDateTime(r.revoked_at)}</td>
                  <td className="mono">{r.patient_id.slice(0, 8)}…</td>
                  <td>{r.reason ?? '—'}</td>
                  <td className="muted">{r.affected_version_ids.length} version(s)</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
