'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/lib/database.types';

export function createSupabaseBrowserClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { db: { schema: 'synchro' } },
  );
}

let browserClient: ReturnType<typeof createSupabaseBrowserClient> | null = null;

export function getSupabase() {
  if (!browserClient) browserClient = createSupabaseBrowserClient();
  return browserClient;
}

/**
 * Returns the `Authorization: Bearer <jwt>` header for the current session, or an
 * empty object when signed out. Same-origin API routes read this header to
 * authenticate the user, so we don't depend on cookie propagation. Spread it into
 * any `fetch` to an internal `/api/*` route.
 */
export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
