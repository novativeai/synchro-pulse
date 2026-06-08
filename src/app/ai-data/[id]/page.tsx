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

export default function AiDatasetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [dataset, setDataset] = useState<AiDataset | null>(null);
  const [versions, setVersions] = useState<AiDatasetVersion[]>([]);
  const [exporting, setExporting] = useState(false);

  const reload = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    const [{ data: d }, { data: v }] = await Promise.all([
      supabase.from('ai_datasets').select('*').eq('id', id).maybeSingle(),
      supabase.from('ai_dataset_versions').select('*').eq('dataset_id', id).order('frozen_at', { ascending: false }),
    ]);
    setDataset(d ?? null);
    setVersions(v ?? []);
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
      push('Live export request started');
    } finally {
      setExporting(false);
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
        {can('ai.read') && (
          <button className="btn btn-outline" onClick={exportLive} disabled={exporting}>
            <I.Download size={13} /> {exporting ? 'Exporting…' : 'Export live'}
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-h"><h3>Versions</h3></div>
        <div className="card-b">
          {versions.length === 0 && <div className="muted text-sm">No frozen versions yet.</div>}
          {versions.map((v) => (
            <div key={v.id} className="flex-row justify-between items-center mb-8">
              <div>
                <div style={{ fontWeight: 600 }}>{v.version_label}</div>
                <div className="muted text-sm">{v.item_count} items · {fmtDate(v.frozen_at)}</div>
              </div>
              <Pill variant="ordered">{v.manifest_hash?.slice(0, 16) ?? 'no-hash'}</Pill>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
