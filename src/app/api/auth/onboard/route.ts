import { NextResponse } from 'next/server';
import type { CenterType } from '@/lib/database.types';
import { createSupabaseAdminClient, hasServiceRole } from '@/lib/supabase/admin';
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
    full_name?: string;
    title?: string;
  };
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // First-run provisioning creates a center, the caller's own staff row, and
  // their admin role in one shot. Under RLS none of these rows are visible to
  // the user yet (they aren't staff/admin until the very rows being inserted
  // exist), so the bootstrap runs with the service role — same pattern as the
  // staff-invite route. The user's identity is already verified via getUser().
  if (!hasServiceRole()) {
    return NextResponse.json(
      { error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY, required to provision a new center.' },
      { status: 503 },
    );
  }
  const admin = createSupabaseAdminClient();

  let body: OnboardBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const centerName = body.center?.name?.trim();
  if (!centerName) {
    return NextResponse.json({ error: 'Center name is required' }, { status: 400 });
  }

  const fullName = body.staff?.full_name?.trim() || user.email || 'New staff';
  const centerType: CenterType = body.center.type ?? 'clinic';

  const { data: center, error: centerErr } = await admin
    .from('centers')
    .insert({
      name: centerName,
      type: centerType,
      city: body.center.city?.trim() || null,
      country: body.center.country?.trim() || null,
    })
    .select()
    .single();

  if (centerErr || !center) {
    return NextResponse.json(
      { error: `Could not create center: ${centerErr?.message ?? 'unknown error'}` },
      { status: 500 },
    );
  }

  const { data: staff, error: staffErr } = await admin
    .from('staff')
    .insert({
      user_id: user.id,
      center_id: center.id,
      full_name: fullName,
      initials: makeInitials(fullName),
      email: user.email ?? '',
      title: body.staff?.title?.trim() || null,
      color: colorFromString(fullName),
      active: true,
    })
    .select()
    .single();

  if (staffErr || !staff) {
    await admin.from('centers').delete().eq('id', center.id);
    return NextResponse.json(
      { error: `Could not create staff record: ${staffErr?.message ?? 'unknown error'}` },
      { status: 500 },
    );
  }

  const { error: roleErr } = await admin
    .from('role_assignments')
    .insert({ staff_id: staff.id, role: 'admin' });

  if (roleErr) {
    await admin.from('staff').delete().eq('id', staff.id);
    await admin.from('centers').delete().eq('id', center.id);
    return NextResponse.json(
      { error: `Could not assign admin role: ${roleErr.message}` },
      { status: 500 },
    );
  }

  await admin.from('audit_log').insert([
    {
      user_id: user.id,
      staff_id: staff.id,
      center_id: center.id,
      action: 'create',
      entity: 'center',
      entity_id: center.id,
      metadata: { name: center.name, type: center.type },
    },
    {
      user_id: user.id,
      staff_id: staff.id,
      center_id: center.id,
      action: 'create',
      entity: 'staff',
      entity_id: staff.id,
      metadata: { bootstrap: true },
    },
  ]);

  return NextResponse.json({ ok: true, center, staff });
}
