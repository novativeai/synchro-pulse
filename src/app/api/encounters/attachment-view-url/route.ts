import { NextResponse } from 'next/server';
import { presignDownload } from '@/lib/r2';
import { maybeGc, rateLimit } from '@/lib/rate-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  maybeGc();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit({ scope: 'enc-att-view', windowMs: 60_000, max: 120, key: user.id });
  if (!rl.ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  let body: { attachmentId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!body.attachmentId) return NextResponse.json({ error: 'Missing attachmentId' }, { status: 400 });

  const { data: att } = await supabase
    .from('encounter_attachments')
    .select('storage_path, center_id')
    .eq('id', body.attachmentId)
    .maybeSingle();
  if (!att) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const { data: staff } = await supabase
    .from('staff')
    .select('id')
    .eq('user_id', user.id)
    .eq('center_id', att.center_id)
    .eq('active', true)
    .maybeSingle();
  if (!staff) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const url = await presignDownload(att.storage_path, 600);
  return NextResponse.json({ url });
}
