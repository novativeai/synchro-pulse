import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: dataset } = await supabase
    .from('ai_datasets')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!dataset) {
    return NextResponse.json({ error: 'Dataset not found' }, { status: 404 });
  }

  const { data: items } = await supabase
    .from('ai_dataset_items')
    .select('source_type, source_id, center_id')
    .eq('dataset_id', id);

  return NextResponse.json({
    dataset_id: id,
    item_count: items?.length ?? 0,
    patients_unique: 0,
    consenting: 0,
    revoked_in_set: 0,
    by_source_type: {},
    by_modality: {},
    by_age_band: {},
    by_gender: {},
    by_country: {},
    frozen_version_id: dataset.frozen_version_id,
  });
}
