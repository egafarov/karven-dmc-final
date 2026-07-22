// Direct reservations (created WITHOUT a quotation) — PURE helpers, no DB.
// Tested in direct.test.ts.
//
// v1 source rule (owner decision, DIRECT_RESERVATIONS_DECISION_PASS 2026-07-22):
// a reservation is DIRECT when `quotation_id` IS NULL. This helper is the SINGLE
// source of truth for that rule — never scatter raw `quotation_id === null`
// checks through the codebase (source-pinned in directReservationBackend.test.ts).
// When a `source_type` column is introduced later, only this function changes.
//
// Fail-safe semantics: `undefined` (column not selected) is NOT treated as direct —
// a caller that forgot to select `quotation_id` falls back to the existing
// quote-revenue path instead of silently switching revenue sources.

export function isDirectReservation(r: { quotation_id?: unknown } | null | undefined): boolean {
  if (!r) return false;
  return r.quotation_id === null;
}

/* ---- service-line money (sale side) ---- */
// Mirrors the pl.ts money conventions: fx is units-per-USD; every line is rounded
// to USD cents FIRST, then summed (round-then-sum — the ALPHA-003 basis that makes
// totals reconcile to the penny with the P&L / AP figures).

export const SERVICE_LINE_CATEGORIES = [
  "hotel", "transport", "guide", "restaurant", "entrance",
  "gala", "entertainment", "av_equipment", "decor", "photography", "permit", "other",
] as const;
export type ServiceLineCategory = (typeof SERVICE_LINE_CATEGORIES)[number];

/** MICE-specific service categories map into the existing reservation_cost category set. */
export const serviceCategoryToCostCategory = (c: string): string =>
  (["hotel", "transport", "guide", "restaurant", "entrance"] as readonly string[]).includes(c) ? c : "other";

export interface ServiceLineMoney {
  sell_qty: number | null;
  sell_unit_price: number | null;
  status?: string | null;
}

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Sale total of one line in the reservation's sale currency (qty × unit price). */
export const lineSellTotal = (l: Pick<ServiceLineMoney, "sell_qty" | "sell_unit_price">): number =>
  round2((Number(l.sell_qty) || 0) * (Number(l.sell_unit_price) || 0));

/** Direct-reservation revenue (USD): Σ of ACTIVE service-line sale totals, each line
 *  converted from the reservation's frozen sale currency at the frozen FX and rounded
 *  to cents before summing. Cancelled lines are excluded. Unknown currency → as-USD
 *  (same tolerance as pl.ts costLineUSD). */
export function serviceLinesRevenueUSD(
  lines: ServiceLineMoney[] | null | undefined,
  saleCurrency: string,
  fx: Record<string, number>,
): number {
  const raw = fx?.[saleCurrency];
  const rate = Number.isFinite(raw) && (raw as number) > 0 ? (raw as number) : 1; // 0/NaN never divides (no Infinity revenue)
  const sum = (lines ?? [])
    .filter((l) => l.status !== "cancelled")
    .reduce((s, l) => s + round2(lineSellTotal(l) / rate), 0);
  return round2(sum);
}
