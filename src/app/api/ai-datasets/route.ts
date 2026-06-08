import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('ai_datasets')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const purpose = typeof body.purpose === 'string' ? body.purpose : 'other';
  const sourceTypes = Array.isArray(body.source_types) ? body.source_types : [];

  if (!name) {
    return NextResponse.json({ error: 'Dataset name is required' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('ai_datasets')
    .insert({
      name,
      description: description || null,
      purpose,
      source_types: sourceTypes,
      status: 'draft',
      item_count: 0,
      created_by: user.id,
      modalities: [],
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}
