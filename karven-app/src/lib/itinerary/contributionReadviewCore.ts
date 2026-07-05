/**
 * F4.4 — testable CORE of getItineraryReadview (no Supabase import).
 *
 * The participant's whole-itinerary view comes ONLY from the SECURITY DEFINER
 * RPC get_itinerary_readview (0059): access = object owner office ∨ office
 * holding a contribution ∨ admin; the RPC returns a closed operational
 * whitelist and never any money field (proven live in F3.1C, statically in
 * F3.1D). This core adds a LOCAL output-safety guard on top: if the payload
 * ever contained a money-like key, we refuse to return it (defense in depth —
 * e.g. against a future RPC regression reaching the app before its tests).
 *
 * The app NEVER fetches the full quotation/reservation (or snapshot/results/
 * pricing/cost/payment/invoice/report data) for this view.
 */
import { mapContributionDbError, type PortError } from "./contributionActionsCore";
import { assertObjectType } from "./contributionGuards";
import type { ContributionObjectType } from "./contributionTypes";

/** Forbidden key terms (order F4.4). Keys are normalized (lower-case, strip
 *  non-alphanumerics) and rejected when they EQUAL OR CONTAIN a term — so the
 *  separator variants (guide_cash/segment_sell/supplier_cost) collapse into
 *  their normalized forms automatically. */
export const READVIEW_FORBIDDEN_TERMS = [
  "results", "tier", "tiers", "fx", "markup", "sell", "price", "amount", "margin",
  "cost", "invoice", "payment", "commission", "guidecash", "segmentsell",
  "suppliercost", "report", "export", "net", "gross", "currency", "rate",
  "total", "subtotal",
] as const; // F4.5 sweep finding: singular "tier" added (contains() on "tiers" missed it; DB guard 0059 has it)

const normalizeKey = (k: string): string => k.toLowerCase().replace(/[^a-z0-9]/g, "");

export function isForbiddenReadviewKey(key: string): boolean {
  const norm = normalizeKey(key);
  return READVIEW_FORBIDDEN_TERMS.some((t) => norm === t || norm.includes(t));
}

/** Recursive scan of OBJECT KEYS at any depth (arrays traversed; free-text
 *  VALUES are never scanned). Returns the first offending key or null. */
export function findForbiddenReadviewKey(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenReadviewKey(item);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isForbiddenReadviewKey(k)) return k;
      const hit = findForbiddenReadviewKey(v);
      if (hit) return hit;
    }
  }
  return null;
}

/** Narrow read port: exactly ONE call — the read-view RPC. No table selects. */
export interface ReadviewPort {
  callReadview(objectType: ContributionObjectType, objectId: string): Promise<{ data: unknown; error: PortError | null }>;
}

/** Returns the itinerary-safe payload, null when the RPC denies access, and
 *  THROWS (without returning the payload) if a forbidden money-like key ever
 *  appears in the output. */
export async function getItineraryReadviewCore(
  port: ReadviewPort, objectType: ContributionObjectType, objectId: string,
): Promise<unknown | null> {
  assertObjectType(objectType);
  if (!objectId) throw new Error("Missing object id.");

  const { data, error } = await port.callReadview(objectType, objectId);
  if (error) throw mapContributionDbError(error);
  if (data === null || data === undefined) return null; // no access / not found — clean null

  const hit = findForbiddenReadviewKey(data);
  if (hit) {
    throw new Error(
      `Safety guard: the itinerary view unexpectedly contained a forbidden key ("${hit}") — ` +
      `the payload was NOT returned. Please report this to the administrator.`,
    );
  }
  return data;
}
