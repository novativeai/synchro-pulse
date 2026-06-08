'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import type { AiDataset, AiDatasetVersion } from '@/lib/database.types';
import { authHeaders, getSupabase } from '@/lib/supabase/client';
import { fmtDate } from '@/lib/utils';
import { useAuth } from '@/store/auth';

type SplitCounts = { train: number; val: number; test: number };

export default function AiDatasetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [dataset, setDataset] = useState<AiDataset | null>(null);
  const [versions, setVersions] = useState<AiDatasetVersion[]>([]);
  const [splits, setSplits] = useState<Record<string, SplitCounts>>({});
  const [exporting, setExporting] = useState(false);
  const [freezing, setFreezing] = useState(false);

  const reload = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: d }, { data: v }] = await Promise.all([
      supabase.from('ai_datasets').select('*').eq('id', id).maybeSingle(),
      supabase.from('ai_dataset_versions').select('*').eq('dataset_id', id).order('frozen_at', { ascending: false }),
    ]);
    setDataset(d ?? null);
    setVersions(v ?? []);

    // Reflect the materialized split per frozen version.
    const versionIds = (v ?? []).map((x) => x.id);
    if (versionIds.length > 0) {
      const { data: vi } = await supabase
        .from('ai_dataset_version_items')
        .select('version_id, split')
        .in('version_id', versionIds);
      const agg: Record<string, SplitCounts> = {};
      for (const row of vi ?? []) {
        const c = (agg[row.version_id] ??= { train: 0, val: 0, test: 0 });
        if (row.split === 'train') c.train += 1;
        else if (row.split === 'val') c.val += 1;
        else if (row.split === 'test') c.test += 1;
      }
      setSplits(agg);
    } else {
      setSplits({});
    }
  }, [active, id]);

  useEffect(() => {
    reload();
  }, [reload]);

  const exportLive = async () => {
    setExporting(true);
    try {
      const res = await fetch(`/api/ai-datasets/${id}/export`, {
        headers: await authHeaders(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export failed' }));
        push(`Export failed: ${err.error}`, { variant: 'danger' });
        return;
      }
      // Stream the de-identified JSONL to a file download.
      const blob = await res.blob();
      const count = res.headers.get('X-Item-Count') ?? '0';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dataset-${(dataset?.name ?? id).replace(/[^\w]/g, '_')}-${new Date().toISOString().slice(0, 10)}.jsonl`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      push(`Exported ${count} de-identified records (JSONL by split)`);
    } finally {
      setExporting(false);
    }
  };

  const freeze = async () => {
    setFreezing(true);
    try {
      const res = await fetch(`/api/ai-datasets/${id}/freeze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({ error: 'Freeze failed' }));
      if (!res.ok) {
        push(`Freeze failed: ${data.error ?? 'error'}`, { variant: 'danger' });
        return;
      }
      const s: SplitCounts = data.split ?? { train: 0, val: 0, test: 0 };
      push(`Frozen ${data.version_label} — ${data.item_count} items (train ${s.train} · val ${s.val} · test ${s.test})`);
      await reload();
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
      </div>

      <div className="flex-row justify-between items-start mb-24">
        <div>
          <h1 className="page-title">{dataset.name}</h1>
          <div className="muted text-sm">{dataset.purpose ?? '—'} · {dataset.item_count} items</div>
          {dataset.description && <div className="text-sm mt-4">{dataset.description}</div>}
        </div>
        <div className="flex-row gap-8">
          {can('ai.curate') && (
            <button className="btn btn-primary" onClick={freeze} disabled={freezing}>
              <I.Lock size={13} /> {freezing ? 'Freezing…' : 'Freeze version'}
            </button>
          )}
          {can('ai.read') && (
            <button className="btn btn-outline" onClick={exportLive} disabled={exporting}>
              <I.Download size={13} /> {exporting ? 'Exporting…' : 'Export live'}
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-h"><h3>Versions</h3></div>
        <div className="card-b">
          {versions.length === 0 && <div className="muted text-sm">No frozen versions yet.</div>}
          {versions.map((v) => {
            const s = splits[v.id];
            return (
              <div key={v.id} className="flex-row justify-between items-center mb-8">
                <div>
                  <div style={{ fontWeight: 600 }}>{v.version_label}</div>
                  <div className="muted text-sm">
                    {v.item_count} items · {fmtDate(v.frozen_at)}
                    {s && <> · train {s.train} · val {s.val} · test {s.test}</>}
                  </div>
                </div>
                <span title={v.manifest_hash ?? undefined}>
                  <Pill variant="ordered">{v.manifest_hash?.slice(0, 23) ?? 'no-hash'}</Pill>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
