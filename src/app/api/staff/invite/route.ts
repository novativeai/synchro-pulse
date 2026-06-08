import { NextResponse } from 'next/server';
import type { RoleKey } from '@/lib/database.types';
import { ALL_ROLES } from '@/lib/rbac';
import { createSupabaseAdminClient, hasServiceRole } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { colorFromString, initials as makeInitials } from '@/lib/utils';

interface InvitePayload {
  email: string;
  full_name: string;
  title?: string;
  specialty?: string;
  phone?: string;
  roles: RoleKey[];
}

export async function POST(request: Request) {
  if (!hasServiceRole()) {
    return NextResponse.json({
      error: 'Staff invites require SUPABASE_SERVICE_ROLE_KEY to be configured on the server.',
    }, { status: 503 });
  }

  const session = await createSupabaseServerClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: InvitePayload;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!body.email?.trim() || !body.full_name?.trim()) {
    return NextResponse.json({ error: 'Email and full_name are required' }, { status: 400 });
  }
  if (!Array.isArray(body.roles) || body.roles.length === 0) {
    return NextResponse.json({ error: 'At least one role is required' }, { status: 400 });
  }
  const badRole = body.roles.find((r) => !ALL_ROLES.includes(r));
  if (badRole) return NextResponse.json({ error: `Unknown role: ${badRole}` }, { status: 400 });

  // The caller must be an active admin at their center.
  const { data: callerStaff } = await session
    .from('staff')
    .select('id, center_id, full_name')
    .eq('user_id', user.id)
    .eq('active', true);
  if (!callerStaff || callerStaff.length === 0) {
    return NextResponse.json({ error: 'No active staff records' }, { status: 403 });
  }
  const callerStaffIds = callerStaff.map((s) => s.id);
  const { data: roleRows } = await session
    .from('role_assignments')
    .select('staff_id, role')
    .in('staff_id', callerStaffIds)
    .eq('role', 'admin');
  const adminStaff = (roleRows ?? [])
    .map((r) => callerStaff.find((s) => s.id === r.staff_id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  if (adminStaff.length === 0) {
    return NextResponse.json({ error: 'Only admins can invite staff' }, { status: 403 });
  }
  // Invite into the caller's first admin-attached center. Multi-center admins
  // pass `?center=<uuid>` in the URL to pick a specific one.
  const url = new URL(request.url);
  const requestedCenter = url.searchParams.get('center');
  const center = requestedCenter
    ? adminStaff.find((s) => s.center_id === requestedCenter)
    : adminStaff[0];
  if (!center) {
    return NextResponse.json({ error: 'No admin role at the requested center' }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const email = body.email.trim().toLowerCase();
  const fullName = body.full_name.trim();
  const initialsValue = makeInitials(fullName);
  const colorValue = colorFromString(fullName);

  // Look for an existing auth user with this email so we don't double-invite.
  // The admin auth listUsers API filters server-side.
  let inviteUserId: string | null = null;
  const { data: existing } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const found = existing?.users.find((u) => u.email?.toLowerCase() === email);
  if (found) {
    inviteUserId = found.id;
  } else {
    const redirectTo = `${url.origin}/auth/sign-in`;
    const { data: invited, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { name: fullName, initials: initialsValue, color: colorValue },
      redirectTo,
    });
    if (inviteErr || !invited.user) {
      return NextResponse.json({ error: inviteErr?.message ?? 'Invite failed' }, { status: 500 });
    }
    inviteUserId = invited.user.id;
  }

  // Create staff row (idempotent via UNIQUE(user_id, center_id)).
  const { data: staffRow, error: staffErr } = await admin
    .from('staff')
    .upsert(
      {
        user_id: inviteUserId,
        center_id: center.center_id,
        full_name: fullName,
        initials: initialsValue,
        email,
        title: body.title?.trim() || null,
        specialty: body.specialty?.trim() || null,
        phone: body.phone?.trim() || null,
        color: colorValue,
        active: true,
      },
      { onConflict: 'user_id,center_id' },
    )
    .select('id')
    .single();

  if (staffErr || !staffRow) {
    return NextResponse.json({ error: staffErr?.message ?? 'Could not create staff row' }, { status: 500 });
  }

  // Replace role assignments.
  await admin.from('role_assignments').delete().eq('staff_id', staffRow.id);
  const roleInserts = body.roles.map((role) => ({ staff_id: staffRow.id, role }));
  const { error: roleErr } = await admin.from('role_assignments').insert(roleInserts);
  if (roleErr) {
    return NextResponse.json({ error: roleErr.message }, { status: 500 });
  }

  // Audit
  await admin.from('audit_log').insert({
    user_id: user.id,
    staff_id: staffRow.id,
    center_id: center.center_id,
    action: 'invite',
    entity: 'staff',
    entity_id: staffRow.id,
    metadata: { email, roles: body.roles, existed: Boolean(found) },
  });

  return NextResponse.json({
    ok: true,
    staff_id: staffRow.id,
    existed: Boolean(found),
  });
}
