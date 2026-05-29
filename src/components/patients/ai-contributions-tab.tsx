'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import type { AiConsentRevocation, AiDataset, Patient } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDate, fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

interface DatasetWithCount extends AiDataset {
  contribution_count: number;
}

export function PatientAiContributions({
  patient,
  onToggleConsent,
}: {
  patient: Patient;
  onToggleConsent: () => void | Promise<void>;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [contributing, setContributing] = useState<DatasetWithCount[]>([]);
  const [revocations, setRevocations] = useState<AiConsentRevocation[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useMemo(() => async () => {
    setLoading(true);
    const supabase = getSupabase();
    // Find the patient's source IDs across types.
    const [{ data: studies }, { data: encs }, { data: imms }, { data: mars }] = await Promise.all([
      supabase.from('imaging_studies').select('id').eq('patient_id', patient.id),
      supabase.from('encounters').select('id').eq('patient_id', patient.id),
      supabase.from('immunizations').select('id').eq('patient_id', patient.id),
      supabase.from('medication_administrations').select('id').eq('patient_id', patient.id),
    ]);

    const sourcePairs: Array<{ source_type: string; source_id: string }> = [
      ...(studies ?? []).map((s) => ({ source_type: 'imaging_study', source_id: s.id })),
      ...(encs ?? []).map((e) => ({ source_type: 'encounter', source_id: e.id })),
      ...(imms ?? []).map((i) => ({ source_type: 'immunization', source_id: i.id })),
      ...(mars ?? []).map((m) => ({ source_type: 'mar', source_id: m.id })),
      { source_type: 'vital_trajectory', source_id: patient.id },
      { source_type: 'lab_trajectory', source_id: patient.id },
      { source_type: 'diagnosis_sequence', source_id: patient.id },
    ];

    if (sourcePairs.length === 0) {
      setContributing([]);
      setRevocations([]);
      setLoading(false);
      return;
    }

    // Find dataset_items that match any of those source pairs (live items).
    const allItems = await Promise.all(
      sourcePairs.map((p) =>
        supabase
          .from('ai_dataset_items')
          .select('dataset_id, source_type, source_id')
          .eq('source_type', p.source_type)
          .eq('source_id', p.source_id),
      ),
    );
    const datasetIds = new Map<string, number>();
    for (const r of allItems) {
      for (const row of r.data ?? []) {
        datasetIds.set(row.dataset_id, (datasetIds.get(row.dataset_id) ?? 0) + 1);
      }
    }

    // Also include frozen version items.
    const versionItems = await Promise.all(
      sourcePairs.map((p) =>
        supabase
          .from('ai_dataset_version_items')
          .select('version_id, source_type, source_id')
          .eq('source_type', p.source_type)
          .eq('source_id', p.source_id),
      ),
    );
    const versionIds = new Set<string>();
    for (const r of versionItems) {
      for (const row of r.data ?? []) versionIds.add(row.version_id);
    }
    if (versionIds.size > 0) {
      const { data: vers } = await supabase
        .from('ai_dataset_versions')
        .select('dataset_id')
        .in('id', Array.from(versionIds));
      for (const v of vers ?? []) {
        datasetIds.set(v.dataset_id, (datasetIds.get(v.dataset_id) ?? 0));
      }
    }

    if (datasetIds.size > 0) {
      const { data: ds } = await supabase.from('ai_datasets').select('*').in('id', Array.from(datasetIds.keys()));
      setContributing((ds ?? []).map((d) => ({ ...d, contribution_count: datasetIds.get(d.id) ?? 0 })));
    } else {
      setContributing([]);
    }

    const { data: rev } = await supabase
      .from('ai_consent_revocations')
      .select('*')
      .eq('patient_id', patient.id)
      .order('revoked_at', { ascending: false });
    setRevocations(rev ?? []);
    setLoading(false);
  }, [patient.id]);

  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <div className="mt-16">
      <div className="ai-panel mb-16">
        <h4><I.Shield size={14} /> AI training consent</h4>
        <div className="flex-row justify-between items-center" style={{ gap: 16 }}>
          <div className="text-sm" style={{ maxWidth: 560, lineHeight: 1.55 }}>
            {patient.ai_consent
              ? 'This patient currently consents to having anonymized clinical data used for AI model training. New events automatically become eligible for cohort matching.'
              : 'AI training consent has been revoked. No new events from this patient will enter datasets. Frozen versions retain pseudonymized references for ML reproducibility — downstream consumers must honour the revocation.'}
          </div>
          {can('patients.write') && (
            <button className={patient.ai_consent ? 'btn btn-outline' : 'btn btn-accent'} onClick={onToggleConsent}>
              {patient.ai_consent ? <><I.X size={13} /> Revoke consent</> : <><I.Check size={13} /> Grant consent</>}
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <h3><I.Database size={14} /> Datasets containing this patient</h3>
          <span className="muted text-sm">{loading ? 'Loading…' : `${contributing.length} datasets`}</span>
        </div>
        <div className="table-scroll">
          <table className="data">
            <thead><tr><th>Dataset</th><th>Purpose</th><th>Status</th><th>Items</th><th>Contributions</th></tr></thead>
            <tbody>
              {!loading && contributing.length === 0 && (
                <tr className="empty-row"><td colSpan={5}>This patient is not in any dataset.</td></tr>
              )}
              {contributing.map((d) => (
                <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/ai-data/${d.id}`)}>
                  <td><a className="row-link">{d.name}</a></td>
                  <td className="muted">{d.purpose ?? '—'}</td>
                  <td><Pill variant={d.status === 'sealed' ? 'completed' : 'draft'}>{d.status}</Pill></td>
                  <td>{d.item_count}</td>
                  <td className="mono">{d.contribution_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {revocations.length > 0 && (
        <div className="card mt-16" style={{ borderColor: 'var(--pulse-soft)' }}>
          <div className="card-h">
            <h3 style={{ color: 'var(--pulse-ink)' }}><I.AlertTriangle size={14} /> Revocation history</h3>
          </div>
          <div className="table-scroll">
            <table className="data">
              <thead><tr><th>Revoked</th><th>Reason</th><th>Datasets affected</th><th>Versions affected</th></tr></thead>
              <tbody>
                {revocations.map((r) => (
                  <tr key={r.id}>
                    <td className="mono muted">{fmtDateTime(r.revoked_at)}</td>
                    <td>{r.reason ?? '—'}</td>
                    <td>{r.affected_dataset_ids.length}</td>
                    <td>{r.affected_version_ids.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="muted text-sm mt-16">
        Patient first registered for AI eligibility: {fmtDate(patient.created_at)}
      </div>
    </div>
  );
}
