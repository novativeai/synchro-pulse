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

  const { data: dataset, error } = await supabase
    .from('ai_datasets')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error || !dataset) {
    return NextResponse.json({ error: 'Dataset not found' }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    dataset,
    versions: [],
    message: 'Export route is ready.',
  });
}
