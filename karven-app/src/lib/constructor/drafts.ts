// P2-CORE-2A — reusable Constructor draft-programme metadata (PURE, no DB). Tested in drafts.test.ts.
// A draft is a DATE-FREE reusable programme: title + nights + involved countries + halal. The
// builder shows nights+1 days (tourism rule); exact dates are assigned only later, when a saved
// draft is used inside a quotation (CORE-2B — not here). Country codes mirror the app's canonical
// set (quote/actions.ts COUNTRY_CODES / reservations ALL_COUNTRIES); a shared export can be
// extracted in a later cleanup — kept local here to stay within the CORE-2A scope fence.

export const DRAFT_COUNTRY_CODES = ["AZ", "GE", "AM", "TR"] as const;
export type DraftCountry = (typeof DRAFT_COUNTRY_CODES)[number];

export const NIGHTS_MIN = 1;
export const NIGHTS_MAX = 30;

/** Builder day count for a draft = nights + 1 (tourism rule). null when nights is unknown/out of range. */
export function daysFromNights(nights: number | null | undefined): number | null {
  if (nights == null) return null;
  const n = Number(nights);
  if (!Number.isInteger(n) || n < NIGHTS_MIN || n > NIGHTS_MAX) return null;
  return n + 1;
}

/** Validate + normalize nights for a new/edited draft. Throws a human message when out of range. */
export function normalizeNights(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isInteger(n) || n < NIGHTS_MIN || n > NIGHTS_MAX) {
    throw new Error(`Nights must be a whole number between ${NIGHTS_MIN} and ${NIGHTS_MAX}.`);
  }
  return n;
}

/** Nullable coercion for the DB layer: null/empty => null; otherwise validated 1..30 (throws if bad). */
export function coerceNightsOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  return normalizeNights(v);
}

/** Dedupe + uppercase + keep only allowed country codes; input order preserved. */
export function normalizeCountries(v: unknown): DraftCountry[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: DraftCountry[] = [];
  for (const raw of v) {
    const c = String(raw ?? "").trim().toUpperCase();
    if ((DRAFT_COUNTRY_CODES as readonly string[]).includes(c) && !seen.has(c)) {
      seen.add(c);
      out.push(c as DraftCountry);
    }
  }
  return out;
}

/** Legacy backfill (app-layer mirror of the migration): nights from a start/end date span,
 *  within the valid range; null when dates are missing/invalid or the span is out of range. */
export function nightsFromDateSpan(startDate: string | null | undefined, endDate: string | null | undefined): number | null {
  if (!startDate || !endDate) return null;
  const a = Date.parse(`${startDate}T00:00:00Z`);
  const b = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  const n = Math.round((b - a) / 86_400_000);
  return n >= NIGHTS_MIN && n <= NIGHTS_MAX ? n : null;
}

/** One-line metadata summary for the drafts list, e.g. "4 nights · AZ/GE · Halal". */
export function draftSummary(p: { nights?: number | null; countries?: string[] | null; halal?: boolean | null }): string {
  const parts: string[] = [];
  parts.push(p.nights != null ? `${p.nights} night${p.nights === 1 ? "" : "s"}` : "nights TBD");
  const c = normalizeCountries(p.countries ?? []);
  if (c.length) parts.push(c.join("/"));
  if (p.halal) parts.push("Halal");
  return parts.join(" · ");
}
