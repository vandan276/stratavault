import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv, isSupabaseConfigured } from "@/lib/env";

/**
 * Returns a server-side Supabase Service Role client when Supabase credentials
 * are configured. Returns null when running in standalone PostgreSQL mode.
 */
export function getSupabaseServiceClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const env = getEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Returns a public/anon Supabase client if configured.
 */
export function getSupabaseAnonClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const env = getEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
    },
  });
}
