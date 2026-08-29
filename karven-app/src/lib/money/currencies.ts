// MONEYCURR-02 (PR A of 3) — the currency vocabulary, by ROLE. One list per role, never one
// universal list. PURE: no I/O, no schema, no storage concepts — just what KARVEN trades in.
//
// WHY THIS EXISTS. Four lists disagreed with each other: this file's original SALE/SUPPLIER
// pair, `lib/reservation/directUi.ts` COST_CURRENCIES (which omitted TRY), and `app/offices`
// own CURRENCIES (which alone included AMD). A vocabulary that disagrees with itself is not a
// vocabulary, and the disagreement is how an unsupported code reaches a money column.
//
// THE THREE ROLES are genuinely different businesses and must not be merged:
//
//   SALE      what KARVEN invoices the client in. USD/EUR only — the invoice engine is
//             single-currency and every quotation freezes one of these two.
//   SUPPLIER  what KARVEN is billed in and pays in: the operating currencies of the offices,
//             plus USD/EUR.
//   OFFICE    the currency an office keeps its own books in.
//
// SUPPLIER and OFFICE happen to hold the same six codes today. They are still declared
// separately, on purpose: "which currencies may a supplier invoice us in" and "which currencies
// may an office keep books in" are two questions, and the day one answer moves the other must
// not follow it silently.
//
//   TRY is included because KARVEN buys Turkish services against Turkish Lira contracts; it was
//       already in the supplier list and was missing only from the cost list, which was drift.
//   AMD is included because KARVEN has a live Armenian office keeping books in Armenian Dram
//       (owner decision, 2026-08-29). It was previously named only inside the offices screen,
//       so the shared lists rejected a currency the business genuinely uses.
//
// SCOPE NOTE. This module decides what is SUPPORTED. It does not decide what is stored, does not
// rewrite anything already stored, and is not wired into any total, screen, export or write path
// by this PR — that is PR B (totals) and PR C (inputs, server validation, storage shape).

export const SALE_CURRENCIES = ["USD", "EUR"] as const;
export const SUPPLIER_CURRENCIES = ["USD", "EUR", "AZN", "GEL", "TRY", "AMD"] as const;
export const OFFICE_CURRENCIES = ["USD", "EUR", "AZN", "GEL", "TRY", "AMD"] as const;

export type SaleCurrency = (typeof SALE_CURRENCIES)[number];
export type SupplierCurrency = (typeof SUPPLIER_CURRENCIES)[number];
export type OfficeCurrency = (typeof OFFICE_CURRENCIES)[number];

/** The one shape rule: three capital letters, nothing else. `USD` yes; `zzz` is the right shape
 *  once normalised but is still not a supported currency — shape and support are two questions. */
export const CURRENCY_SHAPE = /^[A-Z]{3}$/;

/** The one normalisation, applied everywhere and nowhere else: trim, then uppercase.
 *
 *  It changes PRESENTATION, never meaning. ` eur ` and `eur` are the euro and are accepted;
 *  `zzz` becomes `ZZZ` and is still refused by every role guard below. Normalisation is not
 *  forgiveness — nothing here turns an unsupported code into a supported one. */
export const normalizeCurrency = (value: unknown): string => String(value ?? "").trim().toUpperCase();

/** True when the value is the right SHAPE, whatever it means. Support is a separate question. */
export const hasCurrencyShape = (value: unknown): boolean => CURRENCY_SHAPE.test(normalizeCurrency(value));

/** Names, so a refusal can say what a code means instead of listing three-letter jargon. */
const CURRENCY_NAME: Record<string, string> = {
  USD: "US Dollar", EUR: "Euro", AZN: "Azerbaijani Manat",
  GEL: "Georgian Lari", TRY: "Turkish Lira", AMD: "Armenian Dram",
};

/** "USD (US Dollar), EUR (Euro), …" — composed FROM a list, so a refusal can never name a set
 *  the code does not actually accept. */
const spellOut = (codes: readonly string[]): string =>
  codes.map((c) => `${c} (${CURRENCY_NAME[c] ?? c})`).join(", ");

/* ── Per-role guards ─────────────────────────────────────────────────────────────────────────
   Three names, one per role. There is deliberately NO generic `isCurrency(value, list)`: a
   generic guard is one careless argument away from validating a supplier cost against the sale
   list, which would refuse every AZN invoice KARVEN receives. The roles are separate functions
   so choosing the wrong one has to be a visible mistake, not a defaulted parameter. */

export const isSaleCurrency = (v: unknown): v is SaleCurrency =>
  (SALE_CURRENCIES as readonly string[]).includes(normalizeCurrency(v));
export const isSupplierCurrency = (v: unknown): v is SupplierCurrency =>
  (SUPPLIER_CURRENCIES as readonly string[]).includes(normalizeCurrency(v));
export const isOfficeCurrency = (v: unknown): v is OfficeCurrency =>
  (OFFICE_CURRENCIES as readonly string[]).includes(normalizeCurrency(v));

/* ── Per-role parsers ────────────────────────────────────────────────────────────────────────
   The normalised code when it is supported for that role, otherwise `null`. `null` is the whole
   point: the previous helper answered `"USD"` for anything it did not recognise, so `AZN` and
   `zzz` both came back as dollars. Nothing here ever answers with a currency the caller did not
   supply. */

export const parseSaleCurrency = (v: unknown): SaleCurrency | null =>
  isSaleCurrency(v) ? (normalizeCurrency(v) as SaleCurrency) : null;
export const parseSupplierCurrency = (v: unknown): SupplierCurrency | null =>
  isSupplierCurrency(v) ? (normalizeCurrency(v) as SupplierCurrency) : null;
export const parseOfficeCurrency = (v: unknown): OfficeCurrency | null =>
  isOfficeCurrency(v) ? (normalizeCurrency(v) as OfficeCurrency) : null;

/* ── Refusals ────────────────────────────────────────────────────────────────────────────────
   Authored product English, generated from the role's own list so the sentence cannot drift
   from the rule. Each says what to do AND why it matters, because the reason is the part an
   operator needs: money in an unsupported currency does not merely "fail validation", it ends
   up outside the totals. No code, no field name, no storage word. */

export const SALE_CURRENCY_REFUSAL =
  `An invoice can only be raised in ${spellOut(SALE_CURRENCIES)}. Choose one of those two — a `
  + `client is billed in the currency their quotation was sold in.`;

export const SUPPLIER_CURRENCY_REFUSAL =
  `Choose a currency KARVEN buys in: ${spellOut(SUPPLIER_CURRENCIES)}. An amount in any other `
  + `currency has no exchange rate on file, so it would sit outside the USD totals instead of counting towards them.`;

export const OFFICE_CURRENCY_REFUSAL =
  `An office keeps its books in one of ${spellOut(OFFICE_CURRENCIES)}. Choose one of those.`;

/** null when the value is a supported SALE currency, otherwise the sentence to show. */
export const saleCurrencyRefusal = (v: unknown): string | null =>
  isSaleCurrency(v) ? null : SALE_CURRENCY_REFUSAL;
/** null when the value is a supported SUPPLIER currency, otherwise the sentence to show. */
export const supplierCurrencyRefusal = (v: unknown): string | null =>
  isSupplierCurrency(v) ? null : SUPPLIER_CURRENCY_REFUSAL;
/** null when the value is a supported OFFICE currency, otherwise the sentence to show. */
export const officeCurrencyRefusal = (v: unknown): string | null =>
  isOfficeCurrency(v) ? null : OFFICE_CURRENCY_REFUSAL;

/* ── Reading what already exists ─────────────────────────────────────────────────────────────
   These are about DISPLAY, not admission. Rows written before this work may hold anything; they
   are shown as they stand and never silently rewritten. Being visible in a list is not being
   accepted by a guard — the guards above are what decide a new write. */

const optionsFor = (role: readonly string[], current: string | null | undefined): string[] => {
  const cur = normalizeCurrency(current);
  const base = [...role];
  return cur && !base.includes(cur) ? [cur, ...base] : base;
};

/** Options for a SALE-currency picker, keeping an unknown stored value selectable at the front. */
export const saleCurrencyOptions = (current: string | null | undefined): string[] =>
  optionsFor(SALE_CURRENCIES, current);
/** Options for a SUPPLIER-currency picker, keeping an unknown stored value selectable. */
export const supplierCurrencyOptions = (current: string | null | undefined): string[] =>
  optionsFor(SUPPLIER_CURRENCIES, current);
/** Options for an OFFICE-currency picker, keeping an unknown stored value selectable. */
export const officeCurrencyOptions = (current: string | null | undefined): string[] =>
  optionsFor(OFFICE_CURRENCIES, current);

/* ── LEGACY compatibility, deliberately frozen ───────────────────────────────────────────────
   MONEYCURR-03. `currencyOptions` was first written to alias `supplierCurrencyOptions`, which
   would have put AMD in front of five live catalogue screens the moment this PR merged — while
   every operational total still values money with `amount / (fx[currency] ?? 1)`.
   
   That ordering is backwards. Offering a currency before the totals can carry it invites an
   operator to file a real AMD cost that would then be counted, at face value, as dollars. The
   canonical model keeps AMD; the LEGACY PICKER does not move until the money is safe.
   
   So this list is pinned to the five codes those screens offered before this PR, and their
   behaviour is byte-for-byte what it was. PR C migrates the screens to `supplierCurrencyOptions`
   and deletes this block — but only after the totals stop using `?? 1`, server validation
   exists, and an unsupported or unrateable amount becomes an untranslated bucket. */

/** @deprecated TEMPORARY. The five codes the catalogue pickers offered before MONEYCURR-02.
 *  Not the canonical supplier vocabulary — see `SUPPLIER_CURRENCIES`. Removed in PR C. */
export const LEGACY_PICKER_CURRENCIES = ["USD", "EUR", "AZN", "GEL", "TRY"] as const;

/**
 * @deprecated TEMPORARY compatibility export for the five catalogue screens that already import
 * it (hotels ×2, guides, landmarks ×3, restaurants, extra-services). Its option list is FROZEN
 * at the pre-MONEYCURR-02 five and deliberately does NOT offer AMD.
 *
 * New code must use `supplierCurrencyOptions`, which is the canonical supplier vocabulary.
 */
export const currencyOptions = (current: string | null | undefined): string[] =>
  optionsFor(LEGACY_PICKER_CURRENCIES, current);

/** Canonical picker VALUE for a (possibly legacy) stored currency: trim + uppercase, and a BLANK
 *  falls back to USD so a control is never left on a value none of its options carry.
 *
 *  Read that fallback narrowly: it applies to blank/absent only. An unsupported code is returned
 *  as itself — `ZZZ` stays `ZZZ` — because showing it as `USD` would misreport what is saved and
 *  invite a one-click overwrite of the operator's own data. */
export function currencyValue(current: string | null | undefined): string {
  return normalizeCurrency(current) || "USD";
}
