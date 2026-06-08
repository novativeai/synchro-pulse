import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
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

  if (datasetErr || !dataset) {
    return NextResponse.json({ error: 'Dataset not found' }, { status: 404 });
  }

  const manifestHash = `sha256:${dataset.id}:${versionLabel}`;

  const { data: version, error: versionErr } = await supabase
    .from('ai_dataset_versions')
    .insert({
      dataset_id: dataset.id,
      version_label: versionLabel,
      manifest_hash: manifestHash,
      item_count: dataset.item_count ?? 0,
      frozen_by: user.id,
      notes: typeof body.notes === 'string' ? body.notes : null,
    })
    .select()
    .single();

  if (versionErr || !version) {
    return NextResponse.json({ error: versionErr?.message ?? 'Could not freeze dataset' }, { status: 500 });
  }

  await supabase
    .from('ai_datasets')
    .update({ frozen_version_id: version.id, status: 'sealed' })
    .eq('id', dataset.id);

  return NextResponse.json({ ok: true, version_label: version.version_label, manifest_hash: version.manifest_hash });
}
