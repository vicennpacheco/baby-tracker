import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { env } from "@/lib/env";

/**
 * Single server-only Supabase admin client (CLAUDE.md §2.7, decision 096).
 * Used exclusively for self-service Auth user deletion. Returns null when
 * SUPABASE_SECRET_KEY is not configured so the caller fails cleanly before
 * modifying any database rows.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  if (!env.SUPABASE_SECRET_KEY) return null;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
