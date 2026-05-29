import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { deterministicSplit } from '@/lib/ai-extractors';
import { createSupabaseServerClient } from '@/lib/supabase/server';

interface FreezeBody {
  version_label?: string;
  split_seed?: string;
  split_ratios?: { train?: number; val?: number };
  notes?: string;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Only admin or researcher can freeze.
  const { data: staffRows } = await supabase
    .from('staff')
    .select('id, center_id')
    .eq('user_id', user.id)
    .eq('active', true);
  if (!staffRows || staffRows.length === 0) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { data: roleRows } = await supabase
    .from('role_assignments')
    .select('role, staff_id')
    .in('staff_id', staffRows.map((s) => s.id));
  const hasPerm = (roleRows ?? []).some((r) => r.role === 'admin' || r.role === 'researcher');
  if (!hasPerm) return NextResponse.json({ error: 'Admin or researcher role required' }, { status: 403 });

  let body: FreezeBody = {};
  try { body = await request.json(); } catch { /* empty body ok */ }

  const { data: dataset } = await supabase.from('ai_datasets').select('*').eq('id', id).maybeSingle();
  if (!dataset) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Live item snapshot.
  const { data: liveItems } = await supabase
    .from('ai_dataset_items')
    .select('source_type, source_id, center_id')
    .eq('dataset_id', id);
  if (!liveItems || liveItems.length === 0) {
    return NextResponse.json({ error: 'Dataset is empty — add items before freezing' }, { status: 400 });
  }

  // Resolve patient_id for each item (used later for revocation propagation reverse-index).
  const patientLookup = new Map<string, string>(); // "type:source_id" -> patient_id

  // Bulk fetch for the source types that carry a patient FK directly.
  const studyIds = liveItems.filter((i) => i.source_type === 'imaging_study').map((i) => i.source_id);
  const encIds = liveItems.filter((i) => i.source_type === 'encounter').map((i) => i.source_id);
  const immIds = liveItems.filter((i) => i.source_type === 'immunization').map((i) => i.source_id);
  const marIds = liveItems.filter((i) => i.source_type === 'mar').map((i) => i.source_id);
  const attIds = liveItems.filter((i) => i.source_type === 'encounter_attachment').map((i) => i.source_id);

  const [imaging, encs, imms, mars, atts] = await Promise.all([
    studyIds.length ? supabase.from('imaging_studies').select('id, patient_id').in('id', studyIds) : Promise.resolve({ data: [] }),
    encIds.length ? supabase.from('encounters').select('id, patient_id').in('id', encIds) : Promise.resolve({ data: [] }),
    immIds.length ? supabase.from('immunizations').select('id, patient_id').in('id', immIds) : Promise.resolve({ data: [] }),
    marIds.length ? supabase.from('medication_administrations').select('id, patient_id').in('id', marIds) : Promise.resolve({ data: [] }),
    attIds.length ? supabase.from('encounter_attachments').select('id, encounter_id').in('id', attIds) : Promise.resolve({ data: [] }),
  ]);
  for (const r of imaging.data ?? []) patientLookup.set(`imaging_study:${r.id}`, r.patient_id);
  for (const r of encs.data ?? []) patientLookup.set(`encounter:${r.id}`, r.patient_id);
  for (const r of imms.data ?? []) patientLookup.set(`immunization:${r.id}`, r.patient_id);
  for (const r of mars.data ?? []) patientLookup.set(`mar:${r.id}`, r.patient_id);

  // Attachments → encounter → patient.
  if (atts.data && atts.data.length) {
    const encMap = new Map<string, string>(); // encounter_id -> attachment_id (for reverse lookup)
    const lookupEnc = atts.data.map((a) => a.encounter_id);
    const { data: parentEncs } = await supabase.from('encounters').select('id, patient_id').in('id', lookupEnc);
    const parentMap = new Map((parentEncs ?? []).map((e) => [e.id, e.patient_id]));
    for (const a of atts.data) {
      const pid = parentMap.get(a.encounter_id);
      if (pid) patientLookup.set(`encounter_attachment:${a.id}`, pid);
      encMap.set(a.encounter_id, a.id);
    }
  }

  // For trajectory types, source_id IS already the patient_id.
  for (const it of liveItems) {
    if (['vital_trajectory', 'lab_trajectory', 'diagnosis_sequence'].includes(it.source_type)) {
      patientLookup.set(`${it.source_type}:${it.source_id}`, it.source_id);
    }
  }

  // Determine next version label.
  const versionLabel = body.version_label?.trim() || (await computeNextVersionLabel(supabase, id));

  // Split seed for reproducibility.
  const splitSeed = body.split_seed?.trim() || randomSeed();
  const ratios = {
    train: body.split_ratios?.train ?? 0.7,
    val: body.split_ratios?.val ?? 0.15,
  };

  // Compute manifest hash on the (sorted) tuples.
  const fingerprint = liveItems
    .map((it) => `${it.source_type}|${it.source_id}`)
    .sort()
    .join('\n');
  const manifest_hash = createHash('sha256').update(fingerprint).digest('hex');

  // Insert the version row.
  const { data: version, error: verErr } = await supabase
    .from('ai_dataset_versions')
    .insert({
      dataset_id: id,
      version_label: versionLabel,
      item_count: liveItems.length,
      manifest_hash,
      split_seed: splitSeed,
      frozen_by: staffRows[0].id,
      notes: body.notes?.trim() || null,
    })
    .select('id')
    .single();
  if (verErr || !version) {
    return NextResponse.json({ error: verErr?.message ?? 'Could not create version' }, { status: 500 });
  }

  // Insert version items with split assignments. Splits are computed per the
  // *patient* token so a single patient's events all land in the same split
  // (no leak between train and test).
  const versionItems = liveItems.map((it) => {
    const patient_id = patientLookup.get(`${it.source_type}:${it.source_id}`) ?? null;
    const splitKey = patient_id ?? it.source_id;
    const split = deterministicSplit(splitSeed, splitKey, ratios);
    return {
      version_id: version.id,
      source_type: it.source_type,
      source_id: it.source_id,
      center_id: it.center_id,
      patient_id,
      split,
    };
  });

  // Batch-insert in chunks of 500 to stay under PostgREST limits.
  for (let i = 0; i < versionItems.length; i += 500) {
    const chunk = versionItems.slice(i, i + 500);
    const { error } = await supabase.from('ai_dataset_version_items').insert(chunk);
    if (error) {
      // Roll back: delete the version row + any items we inserted.
      await supabase.from('ai_dataset_version_items').delete().eq('version_id', version.id);
      await supabase.from('ai_dataset_versions').delete().eq('id', version.id);
      return NextResponse.json({ error: `Snapshot write failed: ${error.message}` }, { status: 500 });
    }
  }

  // Bump dataset status / frozen ref.
  await supabase
    .from('ai_datasets')
    .update({ frozen_version_id: version.id, status: 'sealed', item_count: liveItems.length })
    .eq('id', id);

  await supabase.from('audit_log').insert({
    user_id: user.id,
    staff_id: staffRows[0].id,
    center_id: staffRows[0].center_id,
    action: 'create',
    entity: 'ai_dataset',
    entity_id: id,
    metadata: { version_label: versionLabel, manifest_hash, item_count: liveItems.length, split_seed: splitSeed, ratios },
  });

  // Tally splits for the response.
  const splitTally = { train: 0, val: 0, test: 0 };
  for (const vi of versionItems) {
    if (vi.split === 'train') splitTally.train++;
    else if (vi.split === 'val') splitTally.val++;
    else splitTally.test++;
  }

  return NextResponse.json({
    ok: true,
    version_id: version.id,
    version_label: versionLabel,
    manifest_hash,
    split_seed: splitSeed,
    splits: splitTally,
  });
}

async function computeNextVersionLabel(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  datasetId: string,
): Promise<string> {
  const { data: existing } = await supabase
    .from('ai_dataset_versions')
    .select('version_label')
    .eq('dataset_id', datasetId);
  const numeric = (existing ?? [])
    .map((v) => v.version_label.match(/^v(\d+)\.(\d+)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => [parseInt(m[1], 10), parseInt(m[2], 10)] as const)
    .sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  if (numeric.length === 0) return 'v1.0';
  const [maxMajor, maxMinor] = numeric[numeric.length - 1];
  return `v${maxMajor}.${maxMinor + 1}`;
}

function randomSeed(): string {
  return Math.floor(Math.random() * 2 ** 31).toString(16);
}
