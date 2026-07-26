// S3b — PURE per-range HOTEL-cost basis, using ONLY existing engine/rate outputs.
// For a derived range, resolve each itinerary hotel's rate at the range's start date (the
// representative departure), map it to the engine hotel shape, and aggregate with the EXISTING
// `hotelAgg` — the pricing-engine math is NOT re-implemented or altered here. The result is the
// hotel-cost-per-person (USD, double/twin) BASIS that drives the ranges; it is NOT the final
// partner price (tiers / markup / single-supplement / per-range persistence = S3c-1).
// Hotels with no rate at the representative date are flagged (they drive the F4 hard-block).

import { type DateRange } from "./dateRange";
import { type RateRow, type Market, type Board, resolveRate, rateToEngineHotel } from "../rates/resolve";
import { type Hotel, type FxTable, hotelAgg } from "../pricing/engine";

export interface RangeStay {
  hotelId: string;
  hotelName: string;
  nights: number;
  board?: string | null;
}

export interface RangeHotelCost {
  range: DateRange;
  hotelDblPpUSD: number; // hotel double/twin cost per person (USD) via existing hotelAgg
  missing: string[];     // itinerary hotels with no rate at the representative date
}

const asBoard = (b?: string | null): Board | undefined => (b && b !== "any" ? (b as Board) : undefined);

/** Hotel-cost basis for one range at its START date (representative departure). PURE. */
export function rangeHotelCost(
  range: DateRange,
  stays: RangeStay[],
  ratesByHotel: Record<string, RateRow[]>,
  fx: FxTable,
  market: Market,
): RangeHotelCost {
  const hotels: Hotel[] = [];
  const missing: string[] = [];
  for (const s of stays) {
    if (!s.hotelId) continue;
    const res = resolveRate(ratesByHotel[s.hotelId] ?? [], { date: range.start, market, board: asBoard(s.board) });
    if (!res.rate) { missing.push(s.hotelName); continue; }
    const eh = rateToEngineHotel(res.rate);
    hotels.push({ name: s.hotelName, cur: eh.cur, nts: s.nights, single: eh.single, suppl: eh.suppl, exb: eh.exb });
  }
  return { range, hotelDblPpUSD: hotelAgg(hotels, fx).dblpp, missing };
}

/** Cost basis for every range plus the delta vs the FIRST range (for the preview display). */
export function rangeHotelCosts(
  ranges: DateRange[],
  stays: RangeStay[],
  ratesByHotel: Record<string, RateRow[]>,
  fx: FxTable,
  market: Market,
): Array<RangeHotelCost & { deltaVsFirstUSD: number }> {
  const costs = ranges.map((r) => rangeHotelCost(r, stays, ratesByHotel, fx, market));
  const base = costs.length ? costs[0].hotelDblPpUSD : 0;
  return costs.map((c) => ({ ...c, deltaVsFirstUSD: c.hotelDblPpUSD - base }));
}
