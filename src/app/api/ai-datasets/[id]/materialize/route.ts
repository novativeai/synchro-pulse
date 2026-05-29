import { NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type SourceType =
  | 'imaging_study'
  | 'vital_trajectory'
  | 'lab_trajectory'
  | 'diagnosis_sequence'
  | 'encounter'
  | 'immunization'
  | 'mar'
  | 'encounter_attachment';

interface CohortQuery {
  source_type: SourceType;
  /** Imaging-only: filter by modality. */
  modalities?: string[];
  /** Imaging-only: only studies that are read or finalized. */
  finalized_only?: boolean;
  /** Patient-level filters that apply across most source types. */
  patient?: {
    age_min?: number;
    age_max?: number;
    gender?: string[];
    icd10_codes?: string[]; // patient must have at least one matching diagnosis
    chronic_conditions?: string[];
  };
  /** Encounter-only: signed status required. Default true. */
  signed_only?: boolean;
  /** Date range — applies to the source's primary timestamp. */
  date_from?: string;
  date_to?: string;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Caller must be staff somewhere with ai.curate (admin or researcher).
  const { data: staffRows } = await supabase
    .from('staff')
    .select('id, center_id')
    .eq('user_id', user.id)
    .eq('active', true);
  if (!staffRows || staffRows.length === 0) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { data: roles } = await supabase
    .from('role_assignments')
    .select('role')
    .in('staff_id', staffRows.map((s) => s.id));
  const ok = (roles ?? []).some((r) => r.role === 'admin' || r.role === 'researcher');
  if (!ok) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  let body: CohortQuery;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (!body.source_type) return NextResponse.json({ error: 'source_type required' }, { status: 400 });

  const callerCenterIds = staffRows.map((s) => s.center_id);

  // Resolve a patient-level pre-filter (returns patient IDs that match the
  // patient.* criteria) — applied to all source types that hang off a patient.
  const eligiblePatientIds = await resolvePatientCohort(supabase, body, callerCenterIds);

  let toInsert: Array<{ dataset_id: string; source_type: string; source_id: string; center_id: string }> = [];

  if (body.source_type === 'imaging_study') {
    let q = supabase
      .from('imaging_studies')
      .select('id, center_id, patient_id, modality, status, created_at')
      .in('center_id', callerCenterIds)
      .eq('consented_for_training', true);
    if (body.modalities?.length) q = q.in('modality', body.modalities as Array<'xray' | 'ct' | 'mri' | 'ultrasound' | 'mammogram' | 'pet' | 'fluoroscopy' | 'other'>);
    if (body.finalized_only !== false) q = q.in('status', ['read', 'finalized']);
    if (body.date_from) q = q.gte('created_at', body.date_from);
    if (body.date_to) q = q.lte('created_at', body.date_to);
    if (eligiblePatientIds !== null) q = q.in('patient_id', eligiblePatientIds);
    const { data } = await q;
    toInsert = (data ?? []).map((s) => ({ dataset_id: id, source_type: 'imaging_study', source_id: s.id, center_id: s.center_id }));
  } else if (body.source_type === 'encounter') {
    let q = supabase
      .from('encounters')
      .select('id, center_id, patient_id, encounter_date, status')
      .in('center_id', callerCenterIds);
    if (body.signed_only !== false) q = q.eq('status', 'signed');
    if (body.date_from) q = q.gte('encounter_date', body.date_from);
    if (body.date_to) q = q.lte('encounter_date', body.date_to);
    if (eligiblePatientIds !== null) q = q.in('patient_id', eligiblePatientIds);
    const { data } = await q;
    toInsert = (data ?? []).map((e) => ({ dataset_id: id, source_type: 'encounter', source_id: e.id, center_id: e.center_id }));
  } else if (body.source_type === 'immunization') {
    let q = supabase
      .from('immunizations')
      .select('id, center_id, patient_id, administered_at')
      .in('center_id', callerCenterIds);
    if (body.date_from) q = q.gte('administered_at', body.date_from);
    if (body.date_to) q = q.lte('administered_at', body.date_to);
    if (eligiblePatientIds !== null) q = q.in('patient_id', eligiblePatientIds);
    const { data } = await q;
    toInsert = (data ?? []).map((i) => ({ dataset_id: id, source_type: 'immunization', source_id: i.id, center_id: i.center_id }));
  } else if (body.source_type === 'mar') {
    let q = supabase
      .from('medication_administrations')
      .select('id, center_id, patient_id, scheduled_at')
      .in('center_id', callerCenterIds);
    if (body.date_from) q = q.gte('scheduled_at', body.date_from);
    if (body.date_to) q = q.lte('scheduled_at', body.date_to);
    if (eligiblePatientIds !== null) q = q.in('patient_id', eligiblePatientIds);
    const { data } = await q;
    toInsert = (data ?? []).map((m) => ({ dataset_id: id, source_type: 'mar', source_id: m.id, center_id: m.center_id }));
  } else if (body.source_type === 'encounter_attachment') {
    let q = supabase
      .from('encounter_attachments')
      .select('id, center_id, created_at')
      .in('center_id', callerCenterIds);
    if (body.date_from) q = q.gte('created_at', body.date_from);
    if (body.date_to) q = q.lte('created_at', body.date_to);
    const { data } = await q;
    // No direct patient filter on attachments without join; documented in cohort spec.
    toInsert = (data ?? []).map((a) => ({ dataset_id: id, source_type: 'encounter_attachment', source_id: a.id, center_id: a.center_id }));
  } else if (['vital_trajectory', 'lab_trajectory', 'diagnosis_sequence'].includes(body.source_type)) {
    // Trajectory items are keyed by patient; source_id = patient_id.
    let q = supabase
      .from('patients')
      .select('id, center_id, ai_consent, deceased')
      .in('center_id', callerCenterIds)
      .eq('ai_consent', true);
    if (eligiblePatientIds !== null) q = q.in('id', eligiblePatientIds);
    const { data } = await q;
    toInsert = (data ?? []).map((p) => ({ dataset_id: id, source_type: body.source_type, source_id: p.id, center_id: p.center_id }));
  }

  if (toInsert.length === 0) {
    return NextResponse.json({ added: 0, total: 0, note: 'No matching items.' });
  }

  // De-dupe against existing items already in the dataset.
  const { data: existing } = await supabase
    .from('ai_dataset_items')
    .select('source_type, source_id')
    .eq('dataset_id', id);
  const existingSet = new Set((existing ?? []).map((r) => `${r.source_type}:${r.source_id}`));
  toInsert = toInsert.filter((r) => !existingSet.has(`${r.source_type}:${r.source_id}`));

  if (toInsert.length === 0) {
    return NextResponse.json({ added: 0, total: existing?.length ?? 0, note: 'All matching items already present.' });
  }

  // Chunked insert.
  for (let i = 0; i < toInsert.length; i += 500) {
    const chunk = toInsert.slice(i, i + 500);
    const { error } = await supabase.from('ai_dataset_items').insert(chunk);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Update dataset count + persist the cohort query for reproducibility.
  const { count } = await supabase
    .from('ai_dataset_items')
    .select('id', { count: 'exact', head: true })
    .eq('dataset_id', id);
  await supabase
    .from('ai_datasets')
    .update({ item_count: count ?? 0, cohort_query: body as never })
    .eq('id', id);

  void audit;
  await supabase.from('audit_log').insert({
    user_id: user.id,
    staff_id: staffRows[0].id,
    center_id: staffRows[0].center_id,
    action: 'update',
    entity: 'ai_dataset',
    entity_id: id,
    metadata: { materialize: true, added: toInsert.length, source_type: body.source_type },
  });

  return NextResponse.json({ added: toInsert.length, total: count ?? toInsert.length });
}

/**
 * Resolve the patient-level prefilter into a patient_id allowlist (or null
 * meaning "no patient filter applied"). Always restricted to centers the
 * caller has access to.
 */
async function resolvePatientCohort(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  body: CohortQuery,
  callerCenterIds: string[],
): Promise<string[] | null> {
  if (!body.patient) return null;

  let q = supabase
    .from('patients')
    .select('id, date_of_birth, gender, ai_consent, chronic_conditions, deceased')
    .in('center_id', callerCenterIds)
    .eq('ai_consent', true)
    .eq('deceased', false);
  if (body.patient.gender?.length) q = q.in('gender', body.patient.gender as Array<'male' | 'female' | 'other' | 'unknown'>);

  const { data: patients } = await q;
  let pool = patients ?? [];

  // Age filter (HIPAA-friendly — derived locally, not exposed in the table).
  if (body.patient.age_min != null || body.patient.age_max != null) {
    pool = pool.filter((p) => {
      const age = ageYears(p.date_of_birth);
      if (age == null) return false;
      if (body.patient!.age_min != null && age < body.patient!.age_min) return false;
      if (body.patient!.age_max != null && age > body.patient!.age_max) return false;
      return true;
    });
  }

  // Chronic conditions overlap (array contains-any).
  if (body.patient.chronic_conditions?.length) {
    const needed = new Set(body.patient.chronic_conditions);
    pool = pool.filter((p) => (p.chronic_conditions ?? []).some((c: string) => needed.has(c)));
  }

  // ICD-10 filter: keep only patients with at least one matching diagnosis.
  if (body.patient.icd10_codes?.length && pool.length > 0) {
    const { data: dx } = await supabase
      .from('diagnoses')
      .select('patient_id, icd10_code')
      .in('patient_id', pool.map((p) => p.id))
      .in('icd10_code', body.patient.icd10_codes);
    const matching = new Set((dx ?? []).map((d) => d.patient_id));
    pool = pool.filter((p) => matching.has(p.id));
  }

  return pool.map((p) => p.id);
}

function ageYears(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let y = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) y--;
  return y;
}
