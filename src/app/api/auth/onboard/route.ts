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

  const { data: center, error: centerErr } = await supabase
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
      active: true,
    })
    .select()
    .single();

  if (staffErr || !staff) {
    await supabase.from('centers').delete().eq('id', center.id);
    return NextResponse.json(
      { error: `Could not create staff record: ${staffErr?.message ?? 'unknown error'}` },
      { status: 500 },
    );
  }

  const { error: roleErr } = await supabase
    .from('role_assignments')
    .insert({ staff_id: staff.id, role: 'admin' });

  if (roleErr) {
    await supabase.from('staff').delete().eq('id', staff.id);
    await supabase.from('centers').delete().eq('id', center.id);
    return NextResponse.json(
      { error: `Could not assign admin role: ${roleErr.message}` },
      { status: 500 },
    );
  }

  await supabase.from('audit_log').insert([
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
