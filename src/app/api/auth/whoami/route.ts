import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: { session } } = await supabase.auth.getSession();

  // Try calling whoami() in the synchro schema; if our schema config blocks it,
  // try via direct query in public to see what auth.uid() returns there.
  let rpcResult: unknown;
  try {
    rpcResult = await supabase.rpc('whoami');
  } catch (e) {
    rpcResult = { error: String(e) };
  }

  return NextResponse.json({
    has_user: Boolean(user),
    user_id: user?.id ?? null,
    user_email: user?.email ?? null,
    has_session: Boolean(session),
    access_token_prefix: session?.access_token?.slice(0, 20) ?? null,
    access_token_starts_with_eyJ: session?.access_token?.startsWith('eyJ') ?? false,
    rpc_result: rpcResult,
  });
}
