import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Server-only Supabase client using the SERVICE ROLE key — bypasses RLS.
 *  NEVER import this in client components. Used only inside admin-gated server actions. */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set.");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set — add it to karven-app/.env.local (server-only secret) to manage users.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const hasServiceKey = () => !!process.env.SUPABASE_SERVICE_ROLE_KEY;
