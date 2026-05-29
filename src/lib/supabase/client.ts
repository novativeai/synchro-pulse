'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/lib/database.types';

export function createSupabaseBrowserClient() {
  return createBrowserClient<Database, 'synchro'>(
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
