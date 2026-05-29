import { NextResponse } from 'next/server';
import { presignDownload } from '@/lib/r2';
import { maybeGc, rateLimit } from '@/lib/rate-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  maybeGc();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit({ scope: 'imaging-view-url', windowMs: 60_000, max: 120, key: user.id });
  if (!rl.ok) {
    return NextResponse.json({ error: 'Too many viewer requests' }, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((rl.resetAt - Date.now()) / 1000)) },
    });
  }

  let body: { fileId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!body.fileId) return NextResponse.json({ error: 'Missing fileId' }, { status: 400 });

  const { data: file } = await supabase
    .from('imaging_files')
    .select('storage_path, study_id')
    .eq('id', body.fileId)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const { data: study } = await supabase.from('imaging_studies').select('center_id').eq('id', file.study_id).maybeSingle();
  if (!study) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { data: staff } = await supabase
    .from('staff')
    .select('id')
    .eq('user_id', user.id)
    .eq('center_id', study.center_id)
    .eq('active', true)
    .maybeSingle();
  if (!staff) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const url = await presignDownload(file.storage_path, 600);
  return NextResponse.json({ url });
}
