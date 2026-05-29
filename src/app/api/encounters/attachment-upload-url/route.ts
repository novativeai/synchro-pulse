import { NextResponse } from 'next/server';
import { ALLOWED_IMAGING_MIME, MAX_IMAGING_BYTES, presignUpload } from '@/lib/r2';
import { maybeGc, rateLimit } from '@/lib/rate-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const ATTACHMENT_PREFIX = process.env.R2_PREFIX ?? 'synchro-pulse';

export async function POST(request: Request) {
  maybeGc();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit({ scope: 'enc-att-upload', windowMs: 60_000, max: 30, key: user.id });
  if (!rl.ok) {
    return NextResponse.json({ error: 'Too many uploads' }, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((rl.resetAt - Date.now()) / 1000)) },
    });
  }

  let body: { encounterId?: string; fileName?: string; contentType?: string; contentLength?: number; kind?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const { encounterId, fileName, contentType, contentLength } = body;
  if (!encounterId || !fileName || !contentType) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
  }
  if (!ALLOWED_IMAGING_MIME.has(contentType)) {
    return NextResponse.json({ error: `Unsupported content type: ${contentType}` }, { status: 415 });
  }
  if (contentLength != null && contentLength > MAX_IMAGING_BYTES) {
    return NextResponse.json({ error: 'File too large' }, { status: 413 });
  }

  const { data: enc } = await supabase.from('encounters').select('center_id').eq('id', encounterId).maybeSingle();
  if (!enc) return NextResponse.json({ error: 'Encounter not found' }, { status: 404 });

  const { data: staff } = await supabase
    .from('staff')
    .select('id')
    .eq('user_id', user.id)
    .eq('center_id', enc.center_id)
    .eq('active', true)
    .maybeSingle();
  if (!staff) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const safeName = fileName.replace(/[^\w.\-]/g, '_').slice(0, 200);
  const key = [ATTACHMENT_PREFIX, 'center', enc.center_id, 'encounter', encounterId, `${Date.now()}-${safeName}`].join('/');
  const url = await presignUpload(key, contentType, contentLength);
  return NextResponse.json({ url, key });
}
