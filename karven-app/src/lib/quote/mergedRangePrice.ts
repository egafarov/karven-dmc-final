// D0 (owner decision A, 2026-07-29) — the frozen partner price of a MERGED commercial date range.
//
// A commercial range may cover several hotel-rate periods. Before D0 the frozen price came from the
// range's START date, so merging a cheap period with a later expensive one silently sold the
// expensive dates at the cheap price — a margin loss no screen ever showed. The owner's rule:
//
//     a merged range is sold at the HIGHEST price inside its span.
//
// Never the first date's price. Never an average. No threshold — any difference at all, however
// small, resolves upward.
//
// PURE, and deliberately NOT a pricing formula: this module computes no price. It only PICKS among
// per-departure price sets the caller already produced with the EXISTING pricing engine, so the
// engine, the tiers, the markup and the FX snapshot stay exactly as they were.

import { type SaleRangeResult } from "./saleRanges";

/** Pick, per pax tier, the highest-selling candidate departure inside a merged range.
 *
 *  `candidates[c][i]` is what the existing engine returns for tier `i` at candidate departure `c`.
 *  The caller passes EVERY departure inside the range, in date order — not one representative date
 *  per hotel-rate period: a stay can cross a rate boundary on a later night, so a price step can
 *  land on a date that is nobody's period start. One candidate = a range with a single departure,
 *  and its numbers are returned unchanged.
 *
 *  Each tier is resolved on its own row, so DIFFERENT tiers may win on DIFFERENT dates. Any screen
 *  that names "the" winning date must say which tier it is naming.
 *
 *  `sell` and `sellLocal` always come from the SAME candidate, so the two currencies can never be
 *  taken from different dates. Ties keep the EARLIEST candidate, so merging equally-priced periods
 *  reproduces exactly the figure the quote showed before the merge. A candidate whose tier row is
 *  missing, or whose `pax` disagrees with the first candidate, is skipped for that tier — one
 *  tier's price is never allowed to leak into another. */
export function highestPerTier(candidates: SaleRangeResult[][]): SaleRangeResult[] {
  if (candidates.length === 0) return [];
  const base = candidates[0] ?? [];
  if (candidates.length === 1) return base.map((r) => ({ ...r }));
  return base.map((baseRow, i) => {
    let best = baseRow;
    for (let c = 1; c < candidates.length; c++) {
      const row = candidates[c]?.[i];
      if (!row || row.pax !== baseRow.pax) continue;
      // Tie on USD? Then the sale-currency figure breaks it upward: `sell` is a rounded conversion
      // of `sellLocal`, so two departures can round to the same USD cent while the EUR partner is
      // billed a cent more on one of them. Never freeze the lower one.
      if (row.sell > best.sell) best = row;
      else if (row.sell === best.sell && (row.sellLocal ?? -Infinity) > (best.sellLocal ?? -Infinity)) best = row;
    }
    return { ...best };
  });
}

/** Does a merged span really carry more than one price for some tier? Disclosure only — the
 *  operator is told which dates set the price BEFORE approving, never after. */
export function tierPricesDiffer(candidates: SaleRangeResult[][]): boolean {
  if (candidates.length < 2) return false;
  const base = candidates[0] ?? [];
  return base.some((baseRow, i) =>
    candidates.some((c, k) => k > 0 && !!c?.[i] && c[i].pax === baseRow.pax && c[i].sell !== baseRow.sell));
}
