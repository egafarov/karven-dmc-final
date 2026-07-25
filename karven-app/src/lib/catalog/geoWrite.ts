// Spec Pack S2 — server-side validation for catalog geography writes.
// Country is OPTIONAL and CONTROLLED (unknown codes are rejected loudly, never silently
// dropped). home_office_id is a SOFT hint validated same-tenant — an app-layer mirror of
// the 0077 BEFORE trigger, so the operator gets a clean message while the DB stays the
// final authority (defense-in-depth; the column is NEVER an access-control predicate).
import { isValidCountryCode } from "../geo/countries";
import type { createClient } from "../supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** Optional catalog country: null/"" -> null; a valid alpha-2 -> UPPER; unknown -> throw. */
export function catalogCountryCode(code: string | null | undefined): string | null {
  if (code == null) return null;
  const up = String(code).trim().toUpperCase();
  if (up === "") return null;
  if (!isValidCountryCode(up)) throw new Error("Unknown country — pick one from the list.");
  return up;
}

/** Optional soft home office: null/"" -> null; otherwise it MUST be one of the caller's own
 *  (same-tenant) offices, else throw. Mirrors the 0077 trigger; keeps records honest. */
export async function catalogHomeOfficeId(
  supabase: ServerClient,
  tenantId: string,
  officeId: string | null | undefined,
): Promise<string | null> {
  if (!officeId) return null;
  const id = String(officeId).trim();
  if (id === "") return null;
  const { data, error } = await supabase
    .from("office").select("id").eq("id", id).eq("tenant_id", tenantId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Home office must be one of your own offices.");
  return id;
}
