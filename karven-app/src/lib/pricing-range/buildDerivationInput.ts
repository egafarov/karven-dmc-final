// S3b — PURE mapping from the quote builder's available data to the derivation input.
// Groups the offer's active hotel rates (matching market + stay board) by itinerary hotel,
// and derives a DEFAULT preview window from the tour start + the offer validity days.
// The operator can adjust the preview window locally (nothing is persisted). PURE.

import { type DateRange, addDaysStr, isDateStr } from "./dateRange";
import { type ItineraryHotelRates, type HotelRateWindow } from "./deriveHotelDateRanges";

export interface StayLike {
  hotelId: string;
  hotelName: string;
  nights: number;
  board?: string | null; // 'any' | Board
}

export interface RateLike {
  supplierId: string; // hotel id (hotel_rate.supplier_id)
  market: string;
  board: string;
  active: boolean;
  validFrom: string;
  validTo: string;
}

/** Group active rates (matching market + stay board) by itinerary hotel. Stays without a real
 *  hotelId (manual / placeholder rows) are skipped — they cannot contribute rate breaks. */
export function buildItineraryHotelRates(stays: StayLike[], rates: RateLike[], market: string): ItineraryHotelRates[] {
  const out: ItineraryHotelRates[] = [];
  for (const s of stays) {
    if (!s.hotelId) continue;
    const board = s.board && s.board !== "any" ? s.board : null;
    const windows: HotelRateWindow[] = rates
      .filter(
        (r) =>
          r.active && r.supplierId === s.hotelId && r.market === market &&
          (board ? r.board === board : true) && isDateStr(r.validFrom) && isDateStr(r.validTo),
      )
      .map((r) => ({ validFrom: r.validFrom, validTo: r.validTo }));
    out.push({ hotelId: s.hotelId, hotelName: s.hotelName, nights: s.nights, windows });
  }
  return out;
}

/** Default preview window = [tour start, tour start + validity days]. The operator may adjust it
 *  locally in the preview (nothing persisted). Null when the start date is missing/invalid. */
export function defaultValidityWindow(startDate: string | null | undefined, validityDays: number): DateRange | null {
  if (!isDateStr(startDate)) return null;
  const days = Number.isFinite(validityDays) && validityDays > 0 ? Math.floor(validityDays) : 0;
  const end = addDaysStr(startDate as string, days) ?? (startDate as string);
  return { start: startDate as string, end };
}
