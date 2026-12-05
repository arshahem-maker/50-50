import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { requireEnv } from './env.ts';

/** Service-role client. Server-side only. Bypasses RLS, so every query must scope by owner itself. */
export function adminClient(): SupabaseClient {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? requireEnv('SUPABASE_SECRET_KEY');
  return createClient(requireEnv('SUPABASE_URL'), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Verifies a user JWT from the Human API and returns the user id, or null. */
export async function userIdFromJwt(jwt: string): Promise<string | null> {
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? requireEnv('SUPABASE_PUBLISHABLE_KEY');
  const client = createClient(requireEnv('SUPABASE_URL'), anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(jwt);
  if (error !== null || data.user === null) {
    return null;
  }
  return data.user.id;
}
