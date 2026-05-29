import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

interface Bucket {
  [k: string]: number;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: dataset } = await supabase.from('ai_datasets').select('*').eq('id', id).maybeSingle();
  if (!dataset) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Resolve the items (frozen if available, else live).
  let items: Array<{ source_type: string; source_id: string; center_id: string }>;
  if (dataset.frozen_version_id) {
    const { data: vi } = await supabase
      .from('ai_dataset_version_items')
      .select('source_type, source_id, center_id')
      .eq('version_id', dataset.frozen_version_id);
    items = vi ?? [];
  } else {
    const { data: li } = await supabase
      .from('ai_dataset_items')
      .select('source_type, source_id, center_id')
      .eq('dataset_id', id);
    items = li ?? [];
  }

  // Aggregate counts by source type.
  const bySourceType: Bucket = {};
  for (const it of items) bySourceType[it.source_type] = (bySourceType[it.source_type] ?? 0) + 1;

  // Resolve patients to bucket demographics (age band + gender + modality + geo).
  const patientIds = new Set<string>();
  const studyIds = items.filter((i) => i.source_type === 'imaging_study').map((i) => i.source_id);
  const encIds = items.filter((i) => i.source_type === 'encounter').map((i) => i.source_id);
  const immIds = items.filter((i) => i.source_type === 'immunization').map((i) => i.source_id);
  const marIds = items.filter((i) => i.source_type === 'mar').map((i) => i.source_id);
  for (const it of items) {
    if (['vital_trajectory', 'lab_trajectory', 'diagnosis_sequence'].includes(it.source_type)) {
      patientIds.add(it.source_id);
    }
  }

  const [studies, encs, imms, marRows] = await Promise.all([
    studyIds.length ? supabase.from('imaging_studies').select('id, patient_id, modality').in('id', studyIds) : Promise.resolve({ data: [] }),
    encIds.length ? supabase.from('encounters').select('id, patient_id').in('id', encIds) : Promise.resolve({ data: [] }),
    immIds.length ? supabase.from('immunizations').select('id, patient_id, vaccine_id').in('id', immIds) : Promise.resolve({ data: [] }),
    marIds.length ? supabase.from('medication_administrations').select('id, patient_id').in('id', marIds) : Promise.resolve({ data: [] }),
  ]);

  const byModality: Bucket = {};
  for (const s of studies.data ?? []) {
    byModality[s.modality] = (byModality[s.modality] ?? 0) + 1;
    patientIds.add(s.patient_id);
  }
  for (const e of encs.data ?? []) patientIds.add(e.patient_id);
  for (const i of imms.data ?? []) patientIds.add(i.patient_id);
  for (const m of marRows.data ?? []) patientIds.add(m.patient_id);

  const byAgeBand: Bucket = {};
  const byGender: Bucket = {};
  const byCenter: Bucket = {};
  const byGeoCountry: Bucket = {};
  let consenting = 0;
  let revoked = 0;

  if (patientIds.size > 0) {
    const { data: patients } = await supabase
      .from('patients')
      .select('id, date_of_birth, gender, country, postal_code, ai_consent, center_id')
      .in('id', Array.from(patientIds));
    for (const p of patients ?? []) {
      if (p.ai_consent) consenting++;
      else revoked++;
      const age = ageBand(p.date_of_birth);
      byAgeBand[age] = (byAgeBand[age] ?? 0) + 1;
      byGender[p.gender] = (byGender[p.gender] ?? 0) + 1;
      const country = p.country ?? 'unknown';
      byGeoCountry[country] = (byGeoCountry[country] ?? 0) + 1;
    }
    // Resolve center names.
    const centerIds = Array.from(new Set(items.map((i) => i.center_id)));
    if (centerIds.length) {
      const { data: centers } = await supabase.from('centers').select('id, name').in('id', centerIds);
      const nameById = new Map((centers ?? []).map((c) => [c.id, c.name]));
      for (const it of items) {
        const name = nameById.get(it.center_id) ?? 'unknown';
        byCenter[name] = (byCenter[name] ?? 0) + 1;
      }
    }
  }

  // Counts by version split (if frozen).
  let splitTally: Bucket | null = null;
  if (dataset.frozen_version_id) {
    const { data: vi } = await supabase
      .from('ai_dataset_version_items')
      .select('split')
      .eq('version_id', dataset.frozen_version_id);
    splitTally = {};
    for (const r of vi ?? []) {
      const k = r.split ?? 'unsplit';
      splitTally[k] = (splitTally[k] ?? 0) + 1;
    }
  }

  return NextResponse.json({
    dataset_id: id,
    item_count: items.length,
    patients_unique: patientIds.size,
    consenting,
    revoked_in_set: revoked,
    by_source_type: bySourceType,
    by_modality: byModality,
    by_age_band: byAgeBand,
    by_gender: byGender,
    by_center: byCenter,
    by_country: byGeoCountry,
    splits: splitTally,
    frozen_version_id: dataset.frozen_version_id,
  });
}

function ageBand(dob: string | null): string {
  if (!dob) return 'unknown';
  const d = new Date(dob);
  if (isNaN(d.getTime())) return 'unknown';
  const now = new Date();
  let y = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) y--;
  if (y < 5) return '0-4';
  if (y < 18) return '5-17';
  if (y < 30) return '18-29';
  if (y < 45) return '30-44';
  if (y < 60) return '45-59';
  if (y < 75) return '60-74';
  if (y < 90) return '75-89';
  return '90+';
}
