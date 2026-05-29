import { NextResponse } from 'next/server';
import { ALLOWED_IMAGING_MIME, MAX_IMAGING_BYTES, presignUpload, r2ImagingKey } from '@/lib/r2';
import { maybeGc, rateLimit } from '@/lib/rate-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  maybeGc();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit({ scope: 'imaging-upload-url', windowMs: 60_000, max: 30, key: user.id });
  if (!rl.ok) {
    return NextResponse.json({ error: 'Too many uploads. Wait a moment and retry.' }, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((rl.resetAt - Date.now()) / 1000)) },
    });
  }

  let body: { studyId?: string; fileName?: string; contentType?: string; contentLength?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const { studyId, fileName, contentType, contentLength } = body;
  if (!studyId || !fileName || !contentType) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
  }
  if (!ALLOWED_IMAGING_MIME.has(contentType)) {
    return NextResponse.json({ error: `Unsupported content type: ${contentType}` }, { status: 415 });
  }
  if (contentLength != null && contentLength > MAX_IMAGING_BYTES) {
    return NextResponse.json({
      error: `File too large (max ${Math.round(MAX_IMAGING_BYTES / (1024 * 1024))} MB)`,
    }, { status: 413 });
  }

  // Confirm the user is staff at the study's center.
  const { data: study } = await supabase.from('imaging_studies').select('center_id').eq('id', studyId).maybeSingle();
  if (!study) return NextResponse.json({ error: 'Study not found' }, { status: 404 });

  const { data: staff } = await supabase
    .from('staff')
    .select('id')
    .eq('user_id', user.id)
    .eq('center_id', study.center_id)
    .eq('active', true)
    .maybeSingle();
  if (!staff) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const key = r2ImagingKey(study.center_id, studyId, fileName);
  const url = await presignUpload(key, contentType, contentLength);

  return NextResponse.json({ url, key });
}
