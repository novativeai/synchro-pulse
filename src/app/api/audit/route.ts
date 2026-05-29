import { NextResponse } from 'next/server';
import type { Json } from '@/lib/database.types';
import { maybeGc, rateLimit } from '@/lib/rate-limit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

interface AuditPayload {
  action: string;
  entity: string;
  entity_id?: string | null;
  metadata?: Json | null;
}

const ALLOWED_ACTIONS = new Set([
  'create', 'read', 'update', 'delete', 'export', 'sign', 'dispense', 'upload',
  'annotate', 'invite', 'role_change', 'sign_in', 'sign_out',
]);

const ALLOWED_ENTITIES = new Set([
  'patient', 'appointment', 'encounter', 'diagnosis', 'vital',
  'lab_order', 'imaging_study', 'imaging_file', 'imaging_annotation',
  'encounter_attachment',
  'prescription', 'pharmacy_dispense', 'pharmacy_inventory',
  'medication_administration', 'immunization', 'vaccine_lot',
  'invoice', 'payment', 'staff', 'role_assignment',
  'ai_dataset', 'ai_dataset_item', 'surveillance', 'center', 'auth',
]);

export async function POST(request: Request) {
  maybeGc();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit({ scope: 'audit', windowMs: 60_000, max: 600, key: user.id });
  if (!rl.ok) return NextResponse.json({ ok: false, error: 'rate-limited' }, { status: 200 });

  let body: AuditPayload;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!ALLOWED_ACTIONS.has(body.action) || !ALLOWED_ENTITIES.has(body.entity)) {
    return NextResponse.json({ error: 'Invalid action or entity' }, { status: 400 });
  }

  // Determine which center / staff this user is acting from.
  const referer = request.headers.get('referer');
  let centerId: string | null = null;
  if (referer) {
    try {
      const url = new URL(referer);
      const cookieCenter = url.searchParams.get('center');
      if (cookieCenter) centerId = cookieCenter;
    } catch {
      // ignore malformed referer
    }
  }

  // Fallback: load the user's first active staff row for center attribution.
  let staffId: string | null = null;
  if (!centerId) {
    const { data: staff } = await supabase
      .from('staff')
      .select('id, center_id')
      .eq('user_id', user.id)
      .eq('active', true)
      .limit(1)
      .maybeSingle();
    if (staff) {
      staffId = staff.id;
      centerId = staff.center_id;
    }
  } else {
    const { data: staff } = await supabase
      .from('staff')
      .select('id')
      .eq('user_id', user.id)
      .eq('center_id', centerId)
      .eq('active', true)
      .maybeSingle();
    staffId = staff?.id ?? null;
  }

  const fwd = request.headers.get('x-forwarded-for');
  const ip = fwd?.split(',')[0].trim() ?? request.headers.get('x-real-ip') ?? null;
  const ua = request.headers.get('user-agent') ?? null;

  const { error } = await supabase.from('audit_log').insert({
    user_id: user.id,
    staff_id: staffId,
    center_id: centerId,
    action: body.action,
    entity: body.entity,
    entity_id: body.entity_id ?? null,
    metadata: body.metadata ?? null,
    ip,
    ua,
  });

  if (error) {
    // Don't fail the user's action because of audit write — but log to console.
    console.error('[audit] insert failed:', error.message);
    return NextResponse.json({ ok: false, error: error.message }, { status: 200 });
  }

  return NextResponse.json({ ok: true });
}
