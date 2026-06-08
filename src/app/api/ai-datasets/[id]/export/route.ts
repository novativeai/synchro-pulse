import { NextResponse } from 'next/server';
import {
  extractDiagnosisSequence,
  extractEncounter,
  extractEncounterAttachment,
  extractImagingStudy,
  extractImmunization,
  extractLabTrajectory,
  extractMar,
  extractVitalTrajectory,
} from '@/lib/ai-extractors';
import { deriveDateShiftDays } from '@/lib/deid-date-shift';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Ctx = { patient: { id: string; date_of_birth: string | null; gender: 'male' | 'female' | 'other' | 'unknown'; postal_code: string | null; country: string | null; first_name: string; last_name: string }; shiftDays: number };
type VItem = { source_type: string; source_id: string; patient_id: string | null; split: string | null };

const SPLIT_ORDER: Record<string, number> = { train: 0, val: 1, test: 2 };

/**
 * Operational export: read the dataset's FROZEN version snapshot
 * (ai_dataset_version_items), de-identify every item with the matching extractor
 * from src/lib/ai-extractors, and stream a JSONL download structured by split.
 *
 * Each line: { split, source_type, record }. Source rows are read with the
 * caller's JWT, so RLS still bounds what leaves (items from centers the caller
 * can't see are silently skipped). `?split=train|val|test` exports one split.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // ai.read (admin / doctor / researcher).
  const { data: staffRows } = await supabase
    .from('staff').select('id').eq('user_id', user.id).eq('active', true);
  if (!staffRows || staffRows.length === 0) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { data: roles } = await supabase
    .from('role_assignments').select('role').in('staff_id', staffRows.map((s) => s.id));
  const canRead = (roles ?? []).some((r) => r.role === 'admin' || r.role === 'doctor' || r.role === 'researcher');
  if (!canRead) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { data: dataset, error: dErr } = await supabase
    .from('ai_datasets').select('*').eq('id', id).maybeSingle();
  if (dErr || !dataset) return NextResponse.json({ error: 'Dataset not found' }, { status: 404 });
  if (!dataset.frozen_version_id) {
    return NextResponse.json({ error: 'Dataset has no frozen version — freeze it first.' }, { status: 409 });
  }

  const splitParam = new URL(request.url).searchParams.get('split');
  const splitFilter = splitParam === 'train' || splitParam === 'val' || splitParam === 'test' ? splitParam : null;

  let viQuery = supabase
    .from('ai_dataset_version_items')
    .select('source_type, source_id, patient_id, split')
    .eq('version_id', dataset.frozen_version_id);
  if (splitFilter) viQuery = viQuery.eq('split', splitFilter);
  const { data: viRaw } = await viQuery;
  const items: VItem[] = (viRaw ?? []).filter((v) => v.patient_id);

  // Patient context (with deterministic ±365d shift).
  const ctxByPatient = await loadPatientCtx(supabase, [...new Set(items.map((v) => v.patient_id as string))]);

  // De-identified payload per item, keyed by `${source_type}:${source_id}`.
  const payloads = await buildPayloads(supabase, items, ctxByPatient);

  const lines: string[] = [];
  let skipped = 0;
  for (const v of [...items].sort((a, b) => (SPLIT_ORDER[a.split ?? ''] ?? 9) - (SPLIT_ORDER[b.split ?? ''] ?? 9))) {
    const record = payloads.get(`${v.source_type}:${v.source_id}`);
    if (record === undefined) { skipped += 1; continue; }
    lines.push(JSON.stringify({ split: v.split, source_type: v.source_type, record }));
  }

  const safeName = (dataset.name ?? dataset.id).replace(/[^\w]/g, '_').slice(0, 60);
  const fname = `dataset-${safeName}${splitFilter ? `-${splitFilter}` : ''}.jsonl`;

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fname}"`,
      'Cache-Control': 'no-store',
      'X-Item-Count': String(lines.length),
      'X-Skipped-Count': String(skipped),
    },
  });
}

/** patient_id -> de-id context (RLS-bounded; unreadable patients are absent). */
async function loadPatientCtx(supabase: Supabase, patientIds: string[]): Promise<Map<string, Ctx>> {
  const map = new Map<string, Ctx>();
  if (patientIds.length === 0) return map;
  const { data } = await supabase
    .from('patients')
    .select('id, date_of_birth, gender, postal_code, country, first_name, last_name')
    .in('id', patientIds);
  for (const p of data ?? []) {
    map.set(p.id, { patient: p, shiftDays: deriveDateShiftDays(p.id) });
  }
  return map;
}

/** Build the de-identified record for every item, grouped by source type. */
async function buildPayloads(
  supabase: Supabase,
  items: VItem[],
  ctxByPatient: Map<string, Ctx>,
): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  const idsOf = (t: string) => items.filter((i) => i.source_type === t).map((i) => i.source_id);
  const ctxFor = (pid: string | null) => (pid ? ctxByPatient.get(pid) : undefined);

  // ---- Trajectories (source_id IS patient_id) -------------------------------
  const vitalPatients = idsOf('vital_trajectory');
  if (vitalPatients.length) {
    const { data } = await supabase.from('vitals').select('*').in('patient_id', vitalPatients);
    const byPatient = groupBy(data ?? [], (r) => r.patient_id);
    for (const pid of vitalPatients) {
      const ctx = ctxByPatient.get(pid);
      if (ctx) out.set(`vital_trajectory:${pid}`, extractVitalTrajectory(ctx, byPatient.get(pid) ?? []));
    }
  }

  const labPatients = idsOf('lab_trajectory');
  if (labPatients.length) {
    const { data: orders } = await supabase.from('lab_orders').select('*').in('patient_id', labPatients);
    const { data: tests } = await supabase.from('lab_tests').select('code, unit, ref_low, ref_high');
    const refs = new Map((tests ?? []).map((t) => [t.code, { unit: t.unit, ref_low: t.ref_low, ref_high: t.ref_high }]));
    const byPatient = groupBy(orders ?? [], (r) => r.patient_id);
    for (const pid of labPatients) {
      const ctx = ctxByPatient.get(pid);
      if (ctx) out.set(`lab_trajectory:${pid}`, extractLabTrajectory(ctx, byPatient.get(pid) ?? [], refs));
    }
  }

  const dxPatients = idsOf('diagnosis_sequence');
  if (dxPatients.length) {
    const { data } = await supabase.from('diagnoses').select('*').in('patient_id', dxPatients);
    const byPatient = groupBy(data ?? [], (r) => r.patient_id);
    for (const pid of dxPatients) {
      const ctx = ctxByPatient.get(pid);
      if (ctx) out.set(`diagnosis_sequence:${pid}`, extractDiagnosisSequence(ctx, byPatient.get(pid) ?? []));
    }
  }

  // ---- Imaging studies ------------------------------------------------------
  const studyIds = idsOf('imaging_study');
  if (studyIds.length) {
    const { data: studies } = await supabase.from('imaging_studies').select('*').in('id', studyIds);
    const { data: files } = await supabase.from('imaging_files').select('*').in('study_id', studyIds);
    const { data: annos } = await supabase.from('imaging_annotations').select('*').in('study_id', studyIds);
    const filesByStudy = groupBy(files ?? [], (r) => r.study_id);
    const annosByStudy = groupBy(annos ?? [], (r) => r.study_id);
    for (const st of studies ?? []) {
      const ctx = ctxFor(st.patient_id);
      if (ctx) out.set(`imaging_study:${st.id}`, extractImagingStudy(st, ctx, filesByStudy.get(st.id) ?? [], annosByStudy.get(st.id) ?? []));
    }
  }

  // ---- Encounters -----------------------------------------------------------
  const encIds = idsOf('encounter');
  if (encIds.length) {
    const { data: encs } = await supabase.from('encounters').select('*').in('id', encIds);
    const providerIds = [...new Set((encs ?? []).map((e) => e.provider_id).filter((x): x is string => !!x))];
    const providerNames = new Map<string, string>();
    if (providerIds.length) {
      const { data: staff } = await supabase.from('staff').select('id, full_name').in('id', providerIds);
      for (const s of staff ?? []) providerNames.set(s.id, s.full_name);
    }
    for (const e of encs ?? []) {
      const ctx = ctxFor(e.patient_id);
      if (!ctx) continue;
      const names = e.provider_id && providerNames.has(e.provider_id) ? [providerNames.get(e.provider_id) as string] : [];
      out.set(`encounter:${e.id}`, extractEncounter(ctx, e, names));
    }
  }

  // ---- Immunizations --------------------------------------------------------
  const immIds = idsOf('immunization');
  if (immIds.length) {
    const { data: imms } = await supabase.from('immunizations').select('*').in('id', immIds);
    const vaccineIds = [...new Set((imms ?? []).map((i) => i.vaccine_id).filter((x): x is string => !!x))];
    const vaccines = new Map<string, Awaited<ReturnType<typeof fetchVaccines>>[number]>();
    if (vaccineIds.length) {
      const rows = await fetchVaccines(supabase, vaccineIds);
      for (const vrow of rows) vaccines.set(vrow.id, vrow);
    }
    for (const imm of imms ?? []) {
      const ctx = ctxFor(imm.patient_id);
      if (ctx) out.set(`immunization:${imm.id}`, extractImmunization(ctx, imm, vaccines.get(imm.vaccine_id) ?? null));
    }
  }

  // ---- Medication administrations (MAR) -------------------------------------
  const marIds = idsOf('mar');
  if (marIds.length) {
    const { data: mars } = await supabase.from('medication_administrations').select('*').in('id', marIds);
    const medIds = [...new Set((mars ?? []).map((m) => m.prescription_id).filter((x): x is string => !!x))];
    // MAR rows carry no medication_id directly; resolve via prescription.
    const medByPrescription = new Map<string, { name: string; generic_name: string | null; strength: string | null; route: string | null; category: string | null; controlled: boolean }>();
    if (medIds.length) {
      const { data: rx } = await supabase.from('prescriptions').select('id, medication_id').in('id', medIds);
      const presMedId = new Map((rx ?? []).map((r) => [r.id, r.medication_id]));
      const realMedIds = [...new Set((rx ?? []).map((r) => r.medication_id).filter((x): x is string => !!x))];
      const meds = new Map<string, { name: string; generic_name: string | null; strength: string | null; route: string | null; category: string | null; controlled: boolean }>();
      if (realMedIds.length) {
        const { data: medRows } = await supabase.from('medications').select('id, name, generic_name, strength, route, category, controlled').in('id', realMedIds);
        for (const m of medRows ?? []) meds.set(m.id, m);
      }
      for (const [presId, medId] of presMedId) {
        const m = medId ? meds.get(medId) : undefined;
        if (m) medByPrescription.set(presId, m);
      }
    }
    for (const m of mars ?? []) {
      const ctx = ctxFor(m.patient_id);
      if (ctx) out.set(`mar:${m.id}`, extractMar(ctx, m, (m.prescription_id ? medByPrescription.get(m.prescription_id) : null) ?? null));
    }
  }

  // ---- Encounter attachments ------------------------------------------------
  const attIds = idsOf('encounter_attachment');
  if (attIds.length) {
    const { data: atts } = await supabase.from('encounter_attachments').select('*').in('id', attIds);
    // patient_id for attachments comes from the version item (resolved at freeze).
    const patientByAtt = new Map(items.filter((i) => i.source_type === 'encounter_attachment').map((i) => [i.source_id, i.patient_id]));
    for (const a of atts ?? []) {
      const ctx = ctxFor(patientByAtt.get(a.id) ?? null);
      if (ctx) out.set(`encounter_attachment:${a.id}`, extractEncounterAttachment(ctx, a));
    }
  }

  return out;
}

async function fetchVaccines(supabase: Supabase, ids: string[]) {
  const { data } = await supabase
    .from('vaccines')
    .select('id, cvx_code, name, short_name, manufacturer, vaccine_group, schedule_doses, min_age_months, max_age_months, routes, notes')
    .in('id', ids);
  return data ?? [];
}

function groupBy<T, K>(rows: T[], key: (r: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k) ?? [];
    list.push(r);
    m.set(k, list);
  }
  return m;
}
