import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  deterministicSplit,
  extractDiagnosisSequence,
  extractEncounter,
  extractEncounterAttachment,
  extractImagingStudy,
  extractImmunization,
  extractLabTrajectory,
  extractMar,
  extractVitalTrajectory,
} from '@/lib/ai-extractors';
import type {
  Diagnosis,
  ImagingAnnotation,
  ImagingFile,
  LabOrder,
  Vital,
} from '@/lib/database.types';
import { deriveDateShiftDays } from '@/lib/deid-date-shift';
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

interface ManifestItem {
  type: SourceType;
  split?: string | null;
  data: unknown;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const versionId = url.searchParams.get('version');
  const includeSplit = url.searchParams.get('split') !== 'false';

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Caller must be active staff somewhere with admin or researcher.
  const { data: callerStaff } = await supabase
    .from('staff')
    .select('id, center_id')
    .eq('user_id', user.id)
    .eq('active', true);
  if (!callerStaff || callerStaff.length === 0) {
    return NextResponse.json({ error: 'No active staff records' }, { status: 403 });
  }
  const { data: callerRoles } = await supabase
    .from('role_assignments')
    .select('role')
    .in('staff_id', callerStaff.map((s) => s.id));
  const hasPerm = (callerRoles ?? []).some((r) => r.role === 'admin' || r.role === 'researcher');
  if (!hasPerm) {
    return NextResponse.json({ error: 'Forbidden: requires admin or researcher role' }, { status: 403 });
  }

  const callerCenterIds = new Set(callerStaff.map((s) => s.center_id));

  const { data: dataset } = await supabase.from('ai_datasets').select('*').eq('id', id).maybeSingle();
  if (!dataset) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Resolve item list: either from a frozen version, or live.
  let itemSet: Array<{ source_type: string; source_id: string; center_id: string; split?: string | null }>;
  let resolvedVersionLabel: string | null = null;
  if (versionId) {
    const { data: ver } = await supabase.from('ai_dataset_versions').select('*').eq('id', versionId).maybeSingle();
    if (!ver || ver.dataset_id !== id) return NextResponse.json({ error: 'Version not found' }, { status: 404 });
    resolvedVersionLabel = ver.version_label;
    const { data: vi } = await supabase
      .from('ai_dataset_version_items')
      .select('source_type, source_id, center_id, split')
      .eq('version_id', versionId);
    itemSet = vi ?? [];
  } else {
    const { data: items } = await supabase
      .from('ai_dataset_items')
      .select('source_type, source_id, center_id')
      .eq('dataset_id', id);
    itemSet = items ?? [];
  }

  // Filter to centers the caller has access to (defense in depth).
  itemSet = itemSet.filter((it) => callerCenterIds.has(it.center_id));

  if (itemSet.length === 0) {
    return NextResponse.json({
      dataset: { id: dataset.id, name: dataset.name, purpose: dataset.purpose, version: resolvedVersionLabel },
      generated_at: new Date().toISOString(),
      manifest_hash: null,
      items: [],
      note: 'No items in the caller&apos;s accessible centers.',
    });
  }

  // Group source_ids by type for batched fetches.
  const ids = (type: SourceType) => itemSet.filter((it) => it.source_type === type).map((it) => it.source_id);

  // ============================================================
  // Fetch raw rows in batches.
  // ============================================================
  const [
    { data: imagingStudies },
    { data: encounters },
    { data: immunizations },
    { data: marRows },
    { data: encounterAttachments },
  ] = await Promise.all([
    ids('imaging_study').length
      ? supabase.from('imaging_studies').select('*').in('id', ids('imaging_study'))
      : Promise.resolve({ data: [] }),
    ids('encounter').length
      ? supabase.from('encounters').select('*').in('id', ids('encounter'))
      : Promise.resolve({ data: [] }),
    ids('immunization').length
      ? supabase.from('immunizations').select('*').in('id', ids('immunization'))
      : Promise.resolve({ data: [] }),
    ids('mar').length
      ? supabase.from('medication_administrations').select('*').in('id', ids('mar'))
      : Promise.resolve({ data: [] }),
    ids('encounter_attachment').length
      ? supabase.from('encounter_attachments').select('*').in('id', ids('encounter_attachment'))
      : Promise.resolve({ data: [] }),
  ]);

  // The trajectory source types use the patient_id as source_id directly.
  const trajectoryPatientIds = Array.from(new Set([
    ...ids('vital_trajectory'),
    ...ids('lab_trajectory'),
    ...ids('diagnosis_sequence'),
  ]));

  // Collect every patient_id we need context for.
  const patientIds = Array.from(new Set<string>([
    ...(imagingStudies ?? []).map((s) => s.patient_id),
    ...(encounters ?? []).map((e) => e.patient_id),
    ...(immunizations ?? []).map((i) => i.patient_id),
    ...(marRows ?? []).map((m) => m.patient_id),
    ...(encounterAttachments ?? []).flatMap((a) => a.encounter_id ? [] : []), // resolved via encounter below
    ...trajectoryPatientIds,
  ]));

  // Attachments need their encounter to find the patient.
  let attachmentPatientLookup = new Map<string, string>();
  if (encounterAttachments && encounterAttachments.length) {
    const encIds = Array.from(new Set(encounterAttachments.map((a) => a.encounter_id)));
    const { data: encs } = await supabase
      .from('encounters')
      .select('id, patient_id')
      .in('id', encIds);
    attachmentPatientLookup = new Map((encs ?? []).map((e) => [e.id, e.patient_id]));
    for (const e of encs ?? []) patientIds.push(e.patient_id);
  }

  // Patients (consent-gated).
  const { data: patients } = patientIds.length
    ? await supabase
        .from('patients')
        .select('id, date_of_birth, gender, postal_code, country, first_name, last_name, ai_consent, center_id')
        .in('id', patientIds)
        .eq('ai_consent', true)
    : { data: [] };
  const patientById = new Map((patients ?? []).map((p) => [p.id, p]));

  // Ensure we have date-shift rows for every patient; insert if missing.
  const shiftByPatient = new Map<string, number>();
  if (patientById.size > 0) {
    const { data: existing } = await supabase
      .from('patient_date_shifts')
      .select('patient_id, shift_days')
      .in('patient_id', Array.from(patientById.keys()));
    for (const row of existing ?? []) shiftByPatient.set(row.patient_id, row.shift_days);

    const missing = Array.from(patientById.keys()).filter((pid) => !shiftByPatient.has(pid));
    if (missing.length) {
      const toInsert = missing.map((pid) => ({ patient_id: pid, shift_days: deriveDateShiftDays(pid) }));
      for (const m of toInsert) shiftByPatient.set(m.patient_id, m.shift_days);
      await supabase.from('patient_date_shifts').insert(toInsert);
    }
  }

  // Supporting catalogs.
  const [
    { data: vaccines },
    { data: medications },
    { data: labTests },
  ] = await Promise.all([
    ids('immunization').length || itemSet.some((i) => i.source_type === 'immunization')
      ? supabase.from('vaccines').select('*')
      : Promise.resolve({ data: [] }),
    ids('mar').length
      ? supabase.from('medications').select('id, name, generic_name, strength, route, category, controlled')
      : Promise.resolve({ data: [] }),
    itemSet.some((i) => i.source_type === 'lab_trajectory')
      ? supabase.from('lab_tests').select('code, unit, ref_low, ref_high')
      : Promise.resolve({ data: [] }),
  ]);
  const vaccineById = new Map((vaccines ?? []).map((v) => [v.id, v]));
  const medById = new Map((medications ?? []).map((m) => [m.id, m]));
  const labTestRefs = new Map((labTests ?? []).map((t) => [t.code, { unit: t.unit, ref_low: t.ref_low, ref_high: t.ref_high }]));

  // For MAR items, resolve medication via prescription.
  const marToMedication = new Map<string, string>(); // mar.id -> medication.id
  if (marRows && marRows.length) {
    const rxIds = Array.from(new Set(marRows.map((m) => m.prescription_id).filter((x): x is string => !!x)));
    if (rxIds.length) {
      const { data: rxs } = await supabase.from('prescriptions').select('id, medication_id').in('id', rxIds);
      const rxToMed = new Map((rxs ?? []).map((r) => [r.id, r.medication_id]));
      for (const m of marRows) {
        if (m.prescription_id) {
          const medId = rxToMed.get(m.prescription_id);
          if (medId) marToMedication.set(m.id, medId);
        }
      }
    }
  }

  // Per-imaging-study related rows.
  let imagingFilesByStudy = new Map<string, ImagingFile[]>();
  let imagingAnnotationsByStudy = new Map<string, ImagingAnnotation[]>();
  if (imagingStudies && imagingStudies.length) {
    const studyIds = imagingStudies.map((s) => s.id);
    const [{ data: files }, { data: ann }] = await Promise.all([
      supabase.from('imaging_files').select('*').in('study_id', studyIds),
      supabase.from('imaging_annotations').select('*').in('study_id', studyIds),
    ]);
    imagingFilesByStudy = groupBy((files ?? []) as ImagingFile[], (r) => r.study_id);
    imagingAnnotationsByStudy = groupBy((ann ?? []) as ImagingAnnotation[], (r) => r.study_id);
  }

  // Trajectory raw rows.
  let vitalsByPatient = new Map<string, Vital[]>();
  let labsByPatient = new Map<string, LabOrder[]>();
  let diagnosesByPatient = new Map<string, Diagnosis[]>();
  if (trajectoryPatientIds.length) {
    const eligiblePids = trajectoryPatientIds.filter((pid) => patientById.has(pid));
    if (eligiblePids.length) {
      const [{ data: v }, { data: l }, { data: d }] = await Promise.all([
        supabase.from('vitals').select('*').in('patient_id', eligiblePids),
        supabase.from('lab_orders').select('*').in('patient_id', eligiblePids).eq('status', 'resulted'),
        supabase.from('diagnoses').select('*').in('patient_id', eligiblePids),
      ]);
      vitalsByPatient = groupBy((v ?? []) as Vital[], (r) => r.patient_id);
      labsByPatient = groupBy((l ?? []) as LabOrder[], (r) => r.patient_id);
      diagnosesByPatient = groupBy((d ?? []) as Diagnosis[], (r) => r.patient_id);
    }
  }

  // Provider names for SOAP scrubbing (per encounter).
  const providerNames = new Map<string, string[]>();
  if (encounters && encounters.length) {
    const providerIds = Array.from(new Set(encounters.map((e) => e.provider_id).filter((x): x is string => !!x)));
    if (providerIds.length) {
      const { data: provs } = await supabase.from('staff').select('id, full_name').in('id', providerIds);
      const byId = new Map((provs ?? []).map((p) => [p.id, p.full_name]));
      for (const e of encounters) {
        const name = e.provider_id ? byId.get(e.provider_id) : null;
        providerNames.set(e.id, name ? [name] : []);
      }
    }
  }

  // ============================================================
  // Build manifest items, applying split if seeded.
  // ============================================================
  const items: ManifestItem[] = [];

  for (const it of itemSet) {
    const sourceType = it.source_type as SourceType;
    let data: unknown = null;

    if (sourceType === 'imaging_study') {
      const s = (imagingStudies ?? []).find((x) => x.id === it.source_id);
      if (!s) continue;
      const p = patientById.get(s.patient_id);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      data = extractImagingStudy(
        s,
        { patient: p, shiftDays: shift },
        imagingFilesByStudy.get(s.id) ?? [],
        imagingAnnotationsByStudy.get(s.id) ?? [],
      );
    } else if (sourceType === 'vital_trajectory') {
      const p = patientById.get(it.source_id);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      data = extractVitalTrajectory({ patient: p, shiftDays: shift }, vitalsByPatient.get(p.id) ?? []);
    } else if (sourceType === 'lab_trajectory') {
      const p = patientById.get(it.source_id);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      data = extractLabTrajectory({ patient: p, shiftDays: shift }, labsByPatient.get(p.id) ?? [], labTestRefs);
    } else if (sourceType === 'diagnosis_sequence') {
      const p = patientById.get(it.source_id);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      data = extractDiagnosisSequence({ patient: p, shiftDays: shift }, diagnosesByPatient.get(p.id) ?? []);
    } else if (sourceType === 'encounter') {
      const e = (encounters ?? []).find((x) => x.id === it.source_id);
      if (!e || e.status !== 'signed') continue; // quality gate: only signed encounters
      const p = patientById.get(e.patient_id);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      data = extractEncounter({ patient: p, shiftDays: shift }, e, providerNames.get(e.id) ?? []);
    } else if (sourceType === 'immunization') {
      const im = (immunizations ?? []).find((x) => x.id === it.source_id);
      if (!im) continue;
      const p = patientById.get(im.patient_id);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      data = extractImmunization({ patient: p, shiftDays: shift }, im, vaccineById.get(im.vaccine_id) ?? null);
    } else if (sourceType === 'mar') {
      const m = (marRows ?? []).find((x) => x.id === it.source_id);
      if (!m) continue;
      const p = patientById.get(m.patient_id);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      const medId = marToMedication.get(m.id);
      data = extractMar({ patient: p, shiftDays: shift }, m, medId ? medById.get(medId) ?? null : null);
    } else if (sourceType === 'encounter_attachment') {
      const a = (encounterAttachments ?? []).find((x) => x.id === it.source_id);
      if (!a) continue;
      const pid = attachmentPatientLookup.get(a.encounter_id);
      if (!pid) continue;
      const p = patientById.get(pid);
      if (!p) continue;
      const shift = shiftByPatient.get(p.id) ?? 0;
      data = extractEncounterAttachment({ patient: p, shiftDays: shift }, a);
    } else {
      continue;
    }
    if (data == null) continue;
    items.push({ type: sourceType, split: includeSplit ? it.split ?? null : null, data });
  }

  // Manifest hash for reproducibility (sha256 of source_type + source_id tuples).
  const fingerprint = itemSet
    .map((it) => `${it.source_type}|${it.source_id}`)
    .sort()
    .join('\n');
  const manifest_hash = createHash('sha256').update(fingerprint).digest('hex');

  // Audit
  await supabase.from('audit_log').insert({
    user_id: user.id,
    staff_id: callerStaff[0].id,
    center_id: callerStaff[0].center_id,
    action: 'export',
    entity: 'ai_dataset',
    entity_id: id,
    metadata: { items: items.length, version_label: resolvedVersionLabel, manifest_hash },
  });

  const payload = {
    dataset: { id: dataset.id, name: dataset.name, purpose: dataset.purpose, version: resolvedVersionLabel ?? 'live' },
    generated_at: new Date().toISOString(),
    deid_methods: [
      'SHA-256 salted pseudonyms (patients, encounters, studies, attachments)',
      'HIPAA Safe Harbor §164.514 age generalization (90+ collapsed)',
      'Per-patient consistent date shift (±365 days) — preserves intra-patient temporal structure',
      'Postal-code truncated to first 3 chars',
      'Free-text PHI regex scrub (names, phone, email, SSN, MRN, dates, addresses)',
      'Quality gates: encounters require signed status; lab values require resulted status',
    ],
    manifest_hash,
    item_count: items.length,
    items,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${dataset.name.replace(/[^\w-]/g, '_')}-${resolvedVersionLabel ?? 'live'}-${new Date().toISOString().slice(0, 10)}.json"`,
      'X-Manifest-Hash': manifest_hash,
    },
  });
}

function groupBy<T, K extends string>(arr: T[], keyFn: (t: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of arr) {
    const k = keyFn(item);
    const list = map.get(k) ?? [];
    list.push(item);
    map.set(k, list);
  }
  return map;
}

// Helper to keep the deterministic split utility importable from elsewhere; the
// freeze endpoint actually invokes it. We re-export so consumers can stay
// coupled to a single API surface.
export { deterministicSplit };
