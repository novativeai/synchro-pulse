import { createHash, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { canonicalManifest, deterministicSplit } from '@/lib/ai-extractors';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Item = { source_type: string; source_id: string; center_id: string };

const TRAJECTORY = new Set(['vital_trajectory', 'lab_trajectory', 'diagnosis_sequence']);

/**
 * Freeze = materialize an immutable version snapshot of the dataset:
 *   1. load the materialized ai_dataset_items
 *   2. resolve each item's patient_id (trajectory items ARE the patient)
 *   3. assign a deterministic train/val/test split BY PATIENT (so a patient
 *      never straddles splits) using a per-version seed
 *   4. write one ai_dataset_version_items row per item
 *   5. persist a real SHA-256 manifest hash + the split seed
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Caller must hold ai.curate (admin or researcher) — also gives us the staff
  // id to stamp as frozen_by (the column FKs staff(id), not auth.users).
  const { data: staffRows } = await supabase
    .from('staff')
    .select('id, center_id')
    .eq('user_id', user.id)
    .eq('active', true);
  if (!staffRows || staffRows.length === 0) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { data: roles } = await supabase
    .from('role_assignments')
    .select('staff_id, role')
    .in('staff_id', staffRows.map((s) => s.id));
  const curatorStaffIds = new Set(
    (roles ?? []).filter((r) => r.role === 'admin' || r.role === 'researcher').map((r) => r.staff_id),
  );
  const frozenByStaff = staffRows.find((s) => curatorStaffIds.has(s.id));
  if (!frozenByStaff) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const versionLabel =
    typeof body.version_label === 'string' && body.version_label.trim()
      ? body.version_label.trim()
      : `v${new Date().toISOString().slice(0, 10)}`;

  const { data: dataset, error: datasetErr } = await supabase
    .from('ai_datasets')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (datasetErr || !dataset) return NextResponse.json({ error: 'Dataset not found' }, { status: 404 });

  // 1. Materialized items.
  const { data: items } = await supabase
    .from('ai_dataset_items')
    .select('source_type, source_id, center_id')
    .eq('dataset_id', id);
  const itemList: Item[] = items ?? [];

  // 2. Resolve patient_id per item.
  const patientByItem = await resolvePatientIds(supabase, itemList);

  // 3. Deterministic split by patient, with a fresh per-version seed.
  const seed = randomUUID();
  const versionItems = itemList.map((it) => {
    const patientId = patientByItem.get(`${it.source_type}:${it.source_id}`) ?? null;
    const split = deterministicSplit(seed, patientId ?? it.source_id);
    return {
      source_type: it.source_type,
      source_id: it.source_id,
      center_id: it.center_id,
      patient_id: patientId,
      split,
    };
  });

  // 5a. Real manifest hash over the canonical membership.
  const manifest = canonicalManifest(
    seed,
    versionItems.map((v) => ({ source_type: v.source_type, source_id: v.source_id, split: v.split })),
  );
  const manifestHash = `sha256:${createHash('sha256').update(manifest).digest('hex')}`;

  // Insert the version header.
  const { data: version, error: versionErr } = await supabase
    .from('ai_dataset_versions')
    .insert({
      dataset_id: dataset.id,
      version_label: versionLabel,
      manifest_hash: manifestHash,
      item_count: versionItems.length,
      split_seed: seed,
      frozen_by: frozenByStaff.id,
      notes: typeof body.notes === 'string' ? body.notes : null,
    })
    .select()
    .single();
  if (versionErr || !version) {
    return NextResponse.json({ error: versionErr?.message ?? 'Could not freeze dataset' }, { status: 500 });
  }

  // 4. Write the per-item snapshot (chunked). Roll the header back on failure so
  // we never seal a dataset onto an empty/partial version.
  if (versionItems.length > 0) {
    const rows = versionItems.map((v) => ({ version_id: version.id, ...v }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error: itemsErr } = await supabase
        .from('ai_dataset_version_items')
        .insert(rows.slice(i, i + 500));
      if (itemsErr) {
        await supabase.from('ai_dataset_version_items').delete().eq('version_id', version.id);
        await supabase.from('ai_dataset_versions').delete().eq('id', version.id);
        return NextResponse.json({ error: itemsErr.message }, { status: 500 });
      }
    }
  }

  // Seal the dataset onto this immutable version.
  await supabase
    .from('ai_datasets')
    .update({ frozen_version_id: version.id, status: 'sealed' })
    .eq('id', dataset.id);

  const split = { train: 0, val: 0, test: 0 };
  for (const v of versionItems) split[v.split] += 1;

  await supabase.from('audit_log').insert({
    user_id: user.id,
    staff_id: frozenByStaff.id,
    center_id: frozenByStaff.center_id,
    action: 'freeze',
    entity: 'ai_dataset_version',
    entity_id: version.id,
    metadata: { manifest_hash: manifestHash, item_count: versionItems.length, split },
  });

  return NextResponse.json({
    ok: true,
    version_label: version.version_label,
    manifest_hash: manifestHash,
    item_count: versionItems.length,
    split,
  });
}

/**
 * Map "<source_type>:<source_id>" -> patient_id (or null). Trajectory items are
 * keyed by patient, so their source_id IS the patient_id; the others resolve via
 * their source table (attachments hop through their encounter). Uses literal
 * table names to satisfy the typed client.
 */
async function resolvePatientIds(
  supabase: Supabase,
  items: Item[],
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  const idsOf = (t: string) => items.filter((i) => i.source_type === t).map((i) => i.source_id);

  for (const it of items) {
    if (TRAJECTORY.has(it.source_type)) {
      map.set(`${it.source_type}:${it.source_id}`, it.source_id);
    }
  }

  const fill = (stype: string, rows: { id: string; patient_id: string | null }[] | null) => {
    const m = new Map((rows ?? []).map((r) => [r.id, r.patient_id]));
    for (const sid of idsOf(stype)) map.set(`${stype}:${sid}`, m.get(sid) ?? null);
  };

  const imgIds = idsOf('imaging_study');
  if (imgIds.length) {
    const { data } = await supabase.from('imaging_studies').select('id, patient_id').in('id', imgIds);
    fill('imaging_study', data);
  }
  const encIds = idsOf('encounter');
  if (encIds.length) {
    const { data } = await supabase.from('encounters').select('id, patient_id').in('id', encIds);
    fill('encounter', data);
  }
  const immIds = idsOf('immunization');
  if (immIds.length) {
    const { data } = await supabase.from('immunizations').select('id, patient_id').in('id', immIds);
    fill('immunization', data);
  }
  const marIds = idsOf('mar');
  if (marIds.length) {
    const { data } = await supabase.from('medication_administrations').select('id, patient_id').in('id', marIds);
    fill('mar', data);
  }
  const attIds = idsOf('encounter_attachment');
  if (attIds.length) {
    const { data: atts } = await supabase
      .from('encounter_attachments')
      .select('id, encounter_id')
      .in('id', attIds);
    const encRefs = [...new Set((atts ?? []).map((a) => a.encounter_id))];
    const encPatient = new Map<string, string | null>();
    if (encRefs.length) {
      const { data: encs } = await supabase.from('encounters').select('id, patient_id').in('id', encRefs);
      for (const e of encs ?? []) encPatient.set(e.id, e.patient_id);
    }
    for (const a of atts ?? []) {
      map.set(`encounter_attachment:${a.id}`, encPatient.get(a.encounter_id) ?? null);
    }
  }

  return map;
}
