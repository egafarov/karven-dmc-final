// Typical meal price defaults — PURE resolver + quote-seed helper (Spec Pack S · Phase S1, owner D5=A).
// Source of a per-person meal price when a quotation has a meal but NO concrete restaurant yet
// (the quote stage has no restaurant assignment; restaurants attach at the reservation stage).
//
// IMMUTABILITY: a quotation freezes the resolved value into its snapshot at save; this module
// only SEEDS a brand-new quote. Loaded quotes use their frozen snapshot verbatim, so editing a
// default later never rewrites an existing quotation/reservation snapshot.
import type { Line } from "@/lib/pricing/engine";

export const MEAL_KINDS = ["Lunch", "Dinner", "Both"] as const;
export type MealKind = (typeof MEAL_KINDS)[number];

export interface MealPriceDefault {
  id?: string;
  country: string | null;
  office_id: string | null;
  meal_kind: string;            // 'Lunch' | 'Dinner' | 'Both'
  label?: string | null;
  price_pp: number;
  currency: string;             // free-form (AZN/GEL/AMD/EUR/USD/…), NOT locked to USD/EUR
  valid_from?: string | null;   // yyyy-mm-dd
  valid_to?: string | null;     // yyyy-mm-dd
  active?: boolean;
}

const norm = (s: string | null | undefined): string => (s ?? "").trim().toLowerCase();

/** A default applies to a requested kind: exact match, or the default is 'Both', or request is 'Both'. */
export function mealKindApplies(defaultKind: string, wanted: MealKind): boolean {
  const d = String(defaultKind) as MealKind;
  return d === wanted || d === "Both" || wanted === "Both";
}

/** Is a default valid on a yyyy-mm-dd date? Open-ended when a bound is null; no date = always valid. */
export function mealDefaultValidOn(d: Pick<MealPriceDefault, "valid_from" | "valid_to">, onDate?: string | null): boolean {
  if (!onDate) return true;
  if (d.valid_from && d.valid_from > onDate) return false;
  if (d.valid_to && d.valid_to < onDate) return false;
  return true;
}

export interface MealDefaultQuery {
  country?: string | null;
  officeId?: string | null;
  mealKind: MealKind;
  onDate?: string | null;
}

/** Best matching default for a query, or null. Filters to active + applicable kind + date-valid +
 *  (country match OR global) + (office match OR tenant-wide). Ranks office-specific > country match >
 *  exact-kind-over-Both; among equal scores the LAST candidate wins (callers pass newest-last). */
export function resolveMealPriceDefault(defaults: MealPriceDefault[], q: MealDefaultQuery): MealPriceDefault | null {
  const wantCountry = norm(q.country);
  const cands = (defaults ?? []).filter((d) =>
    (d.active ?? true) &&
    mealKindApplies(d.meal_kind, q.mealKind) &&
    mealDefaultValidOn(d, q.onDate) &&
    (!wantCountry || !d.country || norm(d.country) === wantCountry) &&
    (!q.officeId || !d.office_id || d.office_id === q.officeId)
  );
  if (!cands.length) return null;
  const score = (d: MealPriceDefault): number => {
    let s = 0;
    if (q.officeId && d.office_id === q.officeId) s += 4;                       // office-specific match
    if (wantCountry && d.country && norm(d.country) === wantCountry) s += 2;    // country match (not global)
    if (String(d.meal_kind) === q.mealKind) s += 1;                            // exact kind over 'Both'
    return s;
  };
  let best = cands[0];
  let bestScore = score(best);
  for (const d of cands) {
    const sc = score(d);
    if (sc >= bestScore) { best = d; bestScore = sc; }   // >= → newest-last wins on ties
  }
  return best;
}

/** Build a per-person meal service Line from a default (units 1; foc true like the standard
 *  typical-meal lines; currency + price carried through). Names are capped for the snapshot. */
export function mealDefaultToLine(d: MealPriceDefault): Line {
  const kind = String(d.meal_kind || "Both").toLowerCase();
  const noun = kind === "both" ? "meal" : kind;
  const name = (d.label && d.label.trim()) || `Typical ${noun}${d.country ? ` · ${d.country}` : ""}`;
  return {
    name: name.slice(0, 120),
    cat: "meal",
    scope: "pp",
    units: 1,
    price: Number(d.price_pp) || 0,
    // Normalise to an UPPERCASE currency code so the engine's FX lookup (keyed on 'USD'/'AZN'/'GEL'/…)
    // never silently misses a lowercase code and treats it as USD (review fix).
    cur: (d.currency || "USD").trim().toUpperCase() || "USD",
    foc: true,
  };
}

/** Seed the service lines for a BRAND-NEW quote: if the tenant configured typical-meal defaults,
 *  the meal (cat==="meal") lines are built from those defaults and NON-meal base lines are kept
 *  as-is; with NO active defaults the base lines are returned unchanged (byte-identical fallback →
 *  existing behaviour and engine fixtures are preserved). PURE: inputs are never mutated. */
// SEED POLICY (Spec Pack S1, intentional): a NEW quote has no country/date chosen at seed time, so it
// seeds ALL active tenant defaults as its typical-meal lines — this REPLACES the old hard-coded demo
// meal set (which unconditionally seeded 4 Azerbaijani lines into every quote regardless of country),
// so it is strictly an improvement, tenant-configurable. Country/date-aware seeding (resolve one best
// default per meal via resolveMealPriceDefault once the quote's country is known) is a documented S2
// refinement. Operators edit/zero any seeded line that does not apply. Loaded quotes never re-seed.
export function seedQuoteLines(baseLines: Line[], defaults: MealPriceDefault[]): Line[] {
  const active = (defaults ?? []).filter((d) => d.active ?? true);
  const clone = (l: Line): Line => structuredClone(l); // deep, matching the loaded-quote path (review fix)
  if (!active.length) return (baseLines ?? []).map(clone);
  const mealLines = active.map(mealDefaultToLine);
  const nonMeal = (baseLines ?? []).filter((l) => l.cat !== "meal").map(clone);
  return [...mealLines, ...nonMeal];
}
