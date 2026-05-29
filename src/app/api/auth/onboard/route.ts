import { NextResponse } from 'next/server';
import type { CenterType } from '@/lib/database.types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { colorFromString, initials as makeInitials } from '@/lib/utils';

interface OnboardBody {
  center: {
    name: string;
    type?: CenterType;
    city?: string;
    country?: string;
  };
  staff: {
    full_name: string;
    title?: string;
  };
}

/**
 * Atomic onboarding: creates the center, attaches the calling user as its
 * first staff member, and grants them the admin role — all as one server-side
 * action using the user's session cookie (no client-side RLS race).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: OnboardBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!body.center?.name?.trim()) {
    return NextResponse.json({ error: 'Center name is required' }, { status: 400 });
  }

  const fullName = body.staff?.full_name?.trim() || user.email || 'New staff';
  const centerType: CenterType = body.center.type ?? 'clinic';

  // 1. Create center
  const { data: center, error: centerErr } = await supabase
    .from('centers')
    .insert({
      name: body.center.name.trim(),
      type: centerType,
      city: body.center.city?.trim() || null,
      country: body.center.country?.trim() || null,
    })
    .select()
    .single();

  if (centerErr || !center) {
    return NextResponse.json({ error: `Could not create center: ${centerErr?.message ?? 'unknown'}` }, { status: 500 });
  }

  // 2. Create staff row for this user at the new center
  const { data: staff, error: staffErr } = await supabase
    .from('staff')
    .insert({
      user_id: user.id,
      center_id: center.id,
      full_name: fullName,
      initials: makeInitials(fullName),
      email: user.email ?? '',
      title: body.staff?.title?.trim() || null,
      color: colorFromString(fullName),
    })
    .select()
    .single();

  if (staffErr || !staff) {
    // Roll back the center if staff creation failed.
    await supabase.from('centers').delete().eq('id', center.id);
    return NextResponse.json({ error: `Could not create staff record: ${staffErr?.message ?? 'unknown'}` }, { status: 500 });
  }

  // 3. Self-assign admin role
  const { error: roleErr } = await supabase
    .from('role_assignments')
    .insert({ staff_id: staff.id, role: 'admin' });

  if (roleErr) {
    // Roll back staff + center.
    await supabase.from('staff').delete().eq('id', staff.id);
    await supabase.from('centers').delete().eq('id', center.id);
    return NextResponse.json({ error: `Could not assign admin role: ${roleErr.message}` }, { status: 500 });
  }

  // Audit (best-effort, fire and forget — don't fail the onboarding on audit error).
  await supabase.from('audit_log').insert([
    { user_id: user.id, staff_id: staff.id, center_id: center.id, action: 'create', entity: 'center', entity_id: center.id, metadata: { name: center.name, type: center.type } },
    { user_id: user.id, staff_id: staff.id, center_id: center.id, action: 'create', entity: 'staff', entity_id: staff.id, metadata: { bootstrap: true } },
    { user_id: user.id, staff_id: staff.id, center_id: center.id, action: 'role_change', entity: 'role_assignment', entity_id: staff.id, metadata: { roles: ['admin'], bootstrap: true } },
  ]);

  return NextResponse.json({ ok: true, center, staff });
}
