// TYPICAL MEAL / TBA quick-add — PURE helper (alpha MVP, owner decision "option C: name only").
// Tested in typicalMealTba.test.ts. No React, no DB, no I/O, no clock.
//
// THE PROBLEM IT SOLVES. A direct reservation often promises a meal long before anyone knows which
// restaurant will serve it: "ASIAN LUNCH - TBA". Before this, an operator's only ways to record that
// were to invent a restaurant in the catalogue or to leave the meal off the reservation entirely.
// Both are wrong: the first pollutes the supplier catalogue with a row nobody can pay, the second
// hides a promised service from the client documents.
//
// A TYPICAL MEAL IS A PROMISED SERVICE, NOT A SUPPLIER. So this produces a service LINE and nothing
// else. It never touches the restaurant catalogue, never invents a supplier_id or restaurant_id, and
// never appears in the concrete-restaurant supplier dropdown. Restaurant readiness is computed from
// supplier ASSIGNMENTS (lib/reservation/supplierAssignment), which this cannot create — so adding
// "ASIAN LUNCH - TBA" leaves Restaurants correctly unresolved, and must.
//
// ─────────────────────────────────────────────────────────────────────────────────────────────
// WHY THERE IS NO PRICE HERE, AND WHY THAT IS THE WHOLE POINT (owner decision, alpha MVP).
//
// The obvious design was to copy `meal_price_default.price_pp` into the draft's sell price, the way
// lib/restaurant/mealPriceDefault.ts does for a QUOTE. It cannot be done, and the reason is
// structural rather than a matter of effort:
//
//   · a quote Line carries its own currency (`cur`) and the pricing engine does an FX lookup, so
//     mealDefaultToLine can pass a price through honestly;
//   · a direct service line has NO settable sell currency. `ServiceLineDraft` has none, the
//     0073 RPC takes p_sell_basis / p_sell_qty / p_sell_unit_price and no currency, and
//     `sell_currency` is derived SERVER-SIDE from the reservation (USD or EUR, frozen at creation);
//   · `meal_price_default.currency` is deliberately free-form — AZN/GEL/AMD/EUR/USD — and for a
//     Caucasus DMC the local codes are the normal case, not the edge case.
//
// So copying the number would denominate 45 AZN as 45 USD: silently inventing roughly 2.5x revenue
// on a money field, on the common path. FX conversion here would be a money-rule change, and a sell
// currency would be an RPC change; both are out of this slice by owner instruction.
//
// The meal defaults are therefore a LABEL SOURCE ONLY. The type below carries no price and no
// currency, so the accounting value is not merely unused — it is absent, and the page that feeds
// this never selects those columns. There is nothing to redenominate because nothing arrives.
// The operator types the sale price, exactly as they do for any other service line.
// If cross-currency semantics are solved later, a follow-up slice can add the price; until then
// this file must stay price-free, and its tests hold it there.
// ─────────────────────────────────────────────────────────────────────────────────────────────
import type { ServiceLineDraft } from "./directUi";

/** The suffix that marks a planned meal whose restaurant is not chosen yet. Client-facing. */
export const TBA_SUFFIX = "- TBA";

/** The service category a meal always files under. Never 'gala' — a gala is its own category and a
 *  different commercial animal; the operator picks that one deliberately. */
export const TYPICAL_MEAL_CATEGORY = "restaurant";

/** What a meal default looks like to a NAME picker.
 *  price_pp and currency are ABSENT BY DESIGN — see the header. Adding them here would make the
 *  redenomination bug expressible again, which is exactly what the tests forbid. */
export interface TypicalMealOption {
  readonly id: string;
  readonly meal_kind: string;          // 'Lunch' | 'Dinner' | 'Both'
  readonly label?: string | null;
  /** ADDENDUM — free text in 0076 ("controlled country_code deferred to S2"), and nullable.
   *  It is here for ONE reason: a tenant operating Azerbaijan and Georgia can hold two defaults
   *  whose labels read identically, and the picker gave the operator no way to tell them apart.
   *  It is a DISAMBIGUATOR IN THE DROPDOWN ONLY — nothing filters on it (that would hide rows an
   *  operator may legitimately want) and it never reaches the saved service-line name. It is NOT
   *  a money column, which is why it is allowed here at all. */
  readonly country?: string | null;
}

/** Longest name we will produce. Matches the quote-side meal helper so the two read alike. */
export const TYPICAL_MEAL_NAME_MAX = 120;

/** `<MEAL LABEL OR KIND> - TBA`, uppercased so it reads as a placeholder at a glance in a list of
 *  real service names. 'Both' has no useful noun of its own, so it becomes the generic MEAL. */
export function typicalMealTbaName(o: TypicalMealOption): string {
  const label = (o.label ?? "").trim();
  const kind = String(o.meal_kind ?? "").trim();
  const base = label || (kind.toLowerCase() === "both" ? "Meal" : kind) || "Meal";
  // The suffix is never truncated away: it is what tells the reader the restaurant is still open.
  const room = TYPICAL_MEAL_NAME_MAX - TBA_SUFFIX.length - 1;
  return `${base.toUpperCase().slice(0, room).trim()} ${TBA_SUFFIX}`;
}

/** Longest country fragment we will append to a dropdown label. `country` is free text in 0076, so
 *  a tenant may have typed "AZ", "Azerbaijan", or something long and untidy; the cap keeps one bad
 *  row from stretching the whole <select>. */
export const TYPICAL_MEAL_COUNTRY_MAX = 24;

/** The separator between the meal and its country. Matches the supplier dropdown's `name · city`,
 *  so the two pickers on this screen read the same way. */
export const TYPICAL_MEAL_LABEL_SEP = " · ";

/** ADDENDUM — what ONE meal default reads as in the dropdown, e.g. `Local set lunch · AZ`.
 *
 *  Distinct from `typicalMealTbaName` on purpose, and the difference is the point of this helper:
 *  that one builds the CLIENT-FACING service name that gets saved, printed on a voucher and shown
 *  to a partner, and a country tag has no business there. This one builds an internal picker label
 *  that only the operator ever sees. Adding the country to the saved name instead would have put
 *  "· AZ" on a client document — which is why they are two functions and not one with a flag.
 *
 *  The country is preserved AS TYPED, not upper-cased or mapped to a code: 0076 stores it as free
 *  text and defers the controlled `country_code` to S2, so inventing a normalisation here would
 *  display something the catalogue does not actually contain. Blank, whitespace-only and missing
 *  countries all yield the bare label — never a dangling separator, which reads as a broken row. */
export function typicalMealOptionLabel(o: TypicalMealOption): string {
  const label = (o.label ?? "").trim();
  const kind = String(o.meal_kind ?? "").trim();
  // The kind is kept as-is here (unlike the saved name, which folds 'Both' into MEAL): in a picker
  // "Both" is more informative than a generic "Meal", because it is what the catalogue row says.
  const base = label || kind || "Meal";
  const country = String(o.country ?? "").trim().slice(0, TYPICAL_MEAL_COUNTRY_MAX).trim();
  return country ? `${base}${TYPICAL_MEAL_LABEL_SEP}${country}` : base;
}

/** Fill ONE existing draft from a chosen meal default.
 *
 *  It PATCHES the caller's draft rather than building one from nothing, so everything the operator
 *  already set — service date, pax quantity, note, cost currency — survives the pick. Only the four
 *  fields this feature owns are written.
 *
 *  sell and cost prices are forced to 0 rather than left alone: picking a meal must never inherit a
 *  price the operator typed for a different service. Zero is honest, and it keeps the draft valid —
 *  validateServiceLineDraft only demands a supplier once the cost is positive, so a supplier-less
 *  TBA line saves cleanly. That is the whole reason cost stays 0 in this MVP. */
export function mealTbaDraft(base: ServiceLineDraft, o: TypicalMealOption): ServiceLineDraft {
  return {
    ...base,
    name: typicalMealTbaName(o),
    category: TYPICAL_MEAL_CATEGORY,
    supplierId: "",        // a promised meal has no supplier yet, and must not pretend to
    sellUnitPrice: 0,      // the operator types this; nothing is copied from the default
    costUnitPrice: 0,      // keeps the draft supplier-less and valid
  };
}
