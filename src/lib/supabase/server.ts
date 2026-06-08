import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import type { Database } from '@/lib/database.types';

/**
 * Creates a Supabase client for API routes that properly passes the user's JWT
 * to BOTH Auth API and PostgREST database queries. Reads token from Authorization
 * header first (set by client fetch), falls back to cookies.
 */
export async function createSupabaseServerClient(authToken?: string) {
  const hdrs = await headers();
  const token = authToken ?? hdrs.get('Authorization')?.replace('Bearer ', '') ?? undefined;
  const cookieStore = await cookies();

  // When a token is available (set by client fetches as `Authorization: Bearer`),
  // build a plain client with the JWT pinned on the global headers. supabase-js
  // flags this as a custom authorization header, so BOTH GoTrue (`auth.getUser()`)
  // and PostgREST queries authenticate as this user without relying on cookies —
  // which sidesteps the publishable-key cookie issue entirely. No refresh token is
  // needed because the request is short-lived and never refreshes the session.
  if (token) {
    return createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        db: { schema: 'synchro' },
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      },
    );
  }

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      db: { schema: 'synchro' },
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch { /* safe to ignore in server components */ }
        },
      },
    },
  );
}
