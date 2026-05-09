import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client used for JWT verification (auth.getClaims).
 *
 * We pass the anon key here — getClaims only needs to talk to the JWKS
 * endpoint, not perform privileged operations. If/when we need to call
 * privileged Auth admin APIs (e.g. listing users) we should create a
 * separate client using SUPABASE_SERVICE_ROLE_KEY.
 *
 * Lazily initialised so importing this module doesn't crash if the env
 * vars aren't set yet (e.g. tooling, type-checks).
 */
let _client: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (_client) return _client;

  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_ANON_KEY must be set to verify auth tokens.",
    );
  }

  _client = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return _client;
}
