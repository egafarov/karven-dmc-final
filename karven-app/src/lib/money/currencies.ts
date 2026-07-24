// Centralized currency option lists (alpha Repair Pack 1, backlog P1.2).
// Sale/invoice currencies for the current KARVEN business are USD/EUR only. Supplier/net
// (contract) currencies additionally include the local currencies KARVEN buys in. Stored
// values stay plain text (the schema is currency-open for a future multi-tenant SaaS), so
// these lists only constrain the PICKER; an unknown legacy value is never dropped or changed
// (see currencyOptions).

export const SALE_CURRENCIES = ["USD", "EUR"] as const;

/** Supplier / net contract currencies KARVEN operates with in AZ/GE, plus USD/EUR. */
export const SUPPLIER_CURRENCIES = ["USD", "EUR", "AZN", "GEL", "TRY"] as const;

export type SaleCurrency = (typeof SALE_CURRENCIES)[number];

/** Options for a supplier-currency <select> that always keeps the CURRENT value selectable:
 *  a legacy/unknown code is surfaced first, so converting a free-text currency input into a
 *  dropdown never silently changes or loses an already-saved value. */
export function currencyOptions(current: string | null | undefined): string[] {
  const cur = (current ?? "").trim().toUpperCase();
  const base = [...SUPPLIER_CURRENCIES] as string[];
  return cur && !base.includes(cur) ? [cur, ...base] : base;
}

/** Canonical <select> value for a (possibly legacy) stored currency: trim + uppercase, blank
 *  falls back to USD. Guaranteed to equal one of currencyOptions(current)'s entries, so a
 *  free-text-to-dropdown conversion never leaves the control on a non-matching value (whitespace
 *  like " USD" / " eur ", or a lowercase code) — which would misrepresent the saved currency and
 *  risk a one-click overwrite. */
export function currencyValue(current: string | null | undefined): string {
  return (current ?? "").trim().toUpperCase() || "USD";
}
