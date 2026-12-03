import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Server-side only: uses the Supabase secret key, which bypasses RLS.
// It must never be imported into a Client Component ("server-only" enforces this).
let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env (Supabase dashboard → Project Settings → API Keys → Secret key).",
    );
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
