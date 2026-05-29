import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

/**
 * Server-only Supabase client using the service role key. NEVER import this
 * from a client component — it bypasses RLS and would leak the key to the
 * browser bundle.
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not set. Get the key from Supabase Studio → Project Settings → API → service_role, then set it in .env.local.',
    );
  }
  return createClient<Database, 'synchro'>(url, serviceKey, {
    db: { schema: 'synchro' },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function hasServiceRole(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}
