// Restaurant menu pricing rules — PURE, no DB. Tested in menu.test.ts.
// Feeds the pricing engine: a chosen menu becomes a per-person meal line, with under-minimum and
// guide-free adjustments.

export const HALAL = ["Not halal", "Halal available", "Fully halal"] as const;
export const MENU_TYPES = ["Set", "Buffet", "A la carte", "Other"] as const;
export const APPLIES = ["Lunch", "Dinner", "Both"] as const;
export const CUISINES = ["Azerbaijani", "Georgian", "Asian", "Chinese", "Western", "National", "Turkish", "Persian", "Indian", "Italian", "Japanese", "Slavic", "Seafood", "Vegetarian", "Bar/Pub", "Haute cuisine", "Catering", "Fast-food", "Other"] as const;

export interface MenuRule { cost_pp: number; min_pax: number; under_min_price: number; guide_free_min: number; valid_to?: string | null }

/** Effective per-person menu price for a paying-pax count.
 *  >= min → menu price; below min with an under-min price → that; otherwise needs a manual price. */
export function menuPriceForPax(menu: MenuRule, payingPax: number): { price: number; source: "menu" | "under_min" | "manual" } {
  const pax = Number(payingPax) || 0;
  const min = Number(menu.min_pax) || 0;
  if (pax >= min || min === 0) return { price: Number(menu.cost_pp) || 0, source: "menu" };
  const under = Number(menu.under_min_price) || 0;
  if (under > 0) return { price: under, source: "under_min" };
  return { price: 0, source: "manual" };
}

/** Is the guide's meal free for this group size? (guide_free_min > 0 and group reaches it.) */
export function guideMealFree(menu: MenuRule, payingPax: number): boolean {
  const min = Number(menu.guide_free_min) || 0;
  return min > 0 && (Number(payingPax) || 0) >= min;
}

/** Is the menu price expired for the tour date (yyyy-mm-dd)? */
export function menuExpired(validTo: string | null | undefined, onDate: string): boolean {
  return !!validTo && !!onDate && validTo < onDate;
}
