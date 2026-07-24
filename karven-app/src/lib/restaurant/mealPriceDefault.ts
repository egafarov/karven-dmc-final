// Typical meal price defaults — PURE helper (Spec Pack S · Phase S1, owner D5=A).
// A per-person meal price the operator can EXPLICITLY insert into a quotation as a meal line when a
// meal is planned but no concrete restaurant is chosen yet (the quote stage has no restaurant assignment).
//
// OWNER WATCHPOINT (2026-07-24): NEW quotes are NOT auto-seeded from these defaults. A new quote keeps
// its original demo/base lines; the operator explicitly picks ONE default to insert ONE line. There is
// deliberately NO blind "seed all active defaults" path here — that avoids pulling in unrelated
// country/office defaults. Country/date-aware RESOLUTION (choosing one best default for a known country)
// is a Spec Pack S2 concern, reintroduced there once the quote carries a country context.
//
// Quotation snapshots stay immutable: an inserted line is an ordinary editable service line frozen into
// the snapshot at save; editing a default later never rewrites a saved quotation.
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
  valid_from?: string | null;
  valid_to?: string | null;
  active?: boolean;
}

/** Build ONE per-person meal service Line from a default the operator EXPLICITLY selected (units 1;
 *  foc true like the standard typical-meal lines; price + currency carried through, currency normalised
 *  UPPERCASE so the engine's FX lookup never silently misses a lowercase code). Name capped for the snapshot. */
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
    cur: (d.currency || "USD").trim().toUpperCase() || "USD",
    foc: true,
  };
}
