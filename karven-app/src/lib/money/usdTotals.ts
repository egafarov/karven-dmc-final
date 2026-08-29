// MONEYCURR-02 (PR A of 3) — a USD total that never lies about what it contains.
// PURE: no I/O, no React, no storage. Not wired into any screen, total or export by this PR.
//
// WHY THIS EXISTS. KARVEN's money aggregates convert with `amount / (fx[currency] ?? 1)`. That
// `?? 1` is the defect: an amount whose currency has no rate is divided by one — counted at
// FACE VALUE as though it were dollars. `zzz 30.00` enters a P&L as $30.00, and so does a
// perfectly good AZN cost line on a reservation whose frozen FX carries no rate for it. The
// tolerance was documented and asserted by tests, which is why it survived: it had been written
// down as a rule.
//
// THE RULE HERE. A row is translatable or it is not. There is no third answer and no invented
// rate:
//
//   translatable    the currency has a finite, positive rate (USD is 1 by definition, not by
//                   lookup). Converted, and counted in the USD figure.
//   untranslatable  everything else — an unknown code, and equally a supported currency whose
//                   rate is missing, zero, negative, NaN or infinite. The amount is NOT
//                   converted, NOT guessed and NOT dropped: it is carried out whole, at face
//                   value, in a bucket of its own currency, and counted.
//
// So a total is either complete, or it says so and shows exactly what it is missing.
//
// This module is the model only. PR B migrates the real conversion paths onto it; the inventory
// of those paths is pinned in `usdTotalsInventoryMoneyCurr02.test.ts`.

import { normalizeCurrency } from "./currencies";

export type FxTable = Record<string, number>;
export interface MoneyRow { amount: number; currency: string }

/** Face-value money in one currency that could not be converted. */
export interface UntranslatedBucket {
  /** The currency as stored, normalised for display only (trim + uppercase). */
  currency: string;
  /** Face value — the number as entered, in that currency. NOT dollars. */
  amount: number;
  /** How many rows are behind it. */
  rows: number;
}

export interface UsdTotal {
  /** Dollars. Contains ONLY the rows that could be converted. */
  usd: number;
  /** How many rows are inside `usd`. */
  translatedRows: number;
  /** One entry per untranslatable currency, ordered by currency A→Z so it never wobbles. */
  buckets: UntranslatedBucket[];
  /** How many rows are outside `usd`. Zero exactly when the total is complete. */
  untranslatedRows: number;
  /** True when every row reached `usd`. False means the figure is partial and must say so. */
  complete: boolean;
}

/** KARVEN's money rounding: 2 decimals, epsilon-corrected — the same basis the P&L helpers and
 *  the cost sheet already use, so this model cannot disagree with them by a cent. */
const round2 = (x: number): number => Math.round((x + Number.EPSILON) * 100) / 100;

/** USD is the base. Its rate is 1 by definition, never by lookup, so a total can still be
 *  complete on a reservation whose snapshot carries no FX table at all. */
export const USD = "USD";

/** Bucket label for a row whose currency is blank or absent. Authored words, never an empty
 *  cell and never a raw `null` — an amount with no currency at all is still money on a screen. */
export const UNKNOWN_CURRENCY_LABEL = "(no currency)";

/**
 * The rate for one currency, or `null` when there is none to be had.
 *
 * A rate must be finite and greater than zero. Zero, negatives, NaN and Infinity are not rates:
 * dividing by them yields Infinity, -0 or NaN, which is how a total stops being merely wrong and
 * starts being unreadable. They are all untranslatable, exactly like an unknown code.
 */
export function rateFor(currency: unknown, fx: FxTable | null | undefined): number | null {
  const ccy = normalizeCurrency(currency);
  if (ccy === USD) return 1;
  const raw = fx?.[ccy];
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : null;
}

/**
 * One row in dollars, or `null` when it cannot be converted.
 *
 * The `null` is the point. The path this replaces returned the amount itself, valued as dollars.
 * Every caller must now decide what an unconvertible amount means for them, and the type makes
 * forgetting a compile error rather than a quietly wrong number.
 */
export function rowUSD(row: MoneyRow, fx: FxTable | null | undefined): number | null {
  const rate = rateFor(row?.currency, fx);
  if (rate === null) return null;
  return round2((Number(row?.amount) || 0) / rate);
}

/** The empty total — complete, because nothing failed to convert. Frozen: a shared constant that
 *  a caller could mutate would be a bug that travels. */
const NO_BUCKETS: UntranslatedBucket[] = [];
Object.freeze(NO_BUCKETS);

export const EMPTY_USD_TOTAL: UsdTotal = Object.freeze({
  usd: 0, translatedRows: 0, buckets: NO_BUCKETS, untranslatedRows: 0, complete: true,
});

const bucketsFrom = (held: Map<string, { amount: number; rows: number }>): UntranslatedBucket[] =>
  [...held.entries()]
    .map(([currency, b]) => ({ currency, amount: round2(b.amount), rows: b.rows }))
    // Currency A→Z. Deterministic on purpose: a total that reorders itself between two renders
    // of the same data is a total nobody can reconcile.
    .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));

/**
 * Sum rows into dollars, carrying whatever could not be converted out in buckets.
 * Neither `rows` nor `fx` is read more than once per row and neither is written to.
 */
export function usdTotal(
  rows: readonly MoneyRow[] | null | undefined,
  fx: FxTable | null | undefined,
): UsdTotal {
  let usd = 0;
  let translatedRows = 0;
  let untranslatedRows = 0;
  const held = new Map<string, { amount: number; rows: number }>();

  for (const row of rows ?? []) {
    const converted = rowUSD(row, fx);
    if (converted !== null) {
      usd += converted;
      translatedRows++;
      continue;
    }
    const ccy = normalizeCurrency(row?.currency) || UNKNOWN_CURRENCY_LABEL;
    const bucket = held.get(ccy) ?? { amount: 0, rows: 0 };
    bucket.amount += Number(row?.amount) || 0;
    bucket.rows++;
    held.set(ccy, bucket);
    untranslatedRows++;
  }

  const buckets = bucketsFrom(held);
  return { usd: round2(usd), translatedRows, buckets, untranslatedRows, complete: buckets.length === 0 };
}

/** Add totals together — for the places money arrives from several reads (costs + payments + …).
 *  Buckets of the same currency merge; the inputs are not touched. */
export function mergeUsdTotals(...totals: readonly UsdTotal[]): UsdTotal {
  const held = new Map<string, { amount: number; rows: number }>();
  let usd = 0, translatedRows = 0, untranslatedRows = 0;
  for (const t of totals) {
    usd += t.usd;
    translatedRows += t.translatedRows;
    untranslatedRows += t.untranslatedRows;
    for (const b of t.buckets) {
      const e = held.get(b.currency) ?? { amount: 0, rows: 0 };
      e.amount += b.amount; e.rows += b.rows;
      held.set(b.currency, e);
    }
  }
  const buckets = bucketsFrom(held);
  return { usd: round2(usd), translatedRows, buckets, untranslatedRows, complete: buckets.length === 0 };
}

/** "ZZZ 30.00, ABC 80.00" — the buckets spelled out, each in its own currency. */
export const spellBuckets = (buckets: readonly UntranslatedBucket[]): string =>
  buckets.map((b) => `${b.currency} ${b.amount.toFixed(2)}`).join(", ");

/**
 * The sentence to show beside a partial total, or `null` when the total is complete.
 * Authored English: it names the amounts, the count, and WHY they sit outside the figure.
 * PR A defines it; no screen renders it yet.
 */
export function untranslatedWarning(total: UsdTotal): string | null {
  if (total.complete) return null;
  const n = total.untranslatedRows;
  const many = total.buckets.length !== 1;
  return `${n === 1 ? "1 amount is" : `${n} amounts are`} not included in the USD total: `
    + `${spellBuckets(total.buckets)}. There is no exchange rate on file for `
    + `${many ? "those currencies" : "that currency"}, so ${n === 1 ? "it has" : "they have"} `
    + `been left at face value rather than counted as dollars.`;
}

/** A short mark for a table cell or an export column; "" when the total is complete. */
export const untranslatedNote = (total: UsdTotal): string =>
  total.complete ? "" : `+ ${spellBuckets(total.buckets)} not converted`;
