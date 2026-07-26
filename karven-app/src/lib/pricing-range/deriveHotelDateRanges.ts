// S3b — PURE derivation of "as-is" technical date ranges from HOTEL rate breaks only.
//
// Over the sales-itinerary VALIDITY window, partition the window at every hotel rate
// boundary (a season's validFrom, or the day AFTER a season's validTo) that falls strictly
// inside the window. Within each resulting technical range every itinerary hotel's applicable
// rate is constant, so the total hotel cost is constant (the partner price does not change).
//
// HOTEL-ONLY: transport / guide / museum / restaurant NEVER create a split — in the pricing
// engine they are fixed-price lines (date-agnostic), only hotels vary by date.
// NO auto-merge (operator merges adjacent ranges separately). Persists NOTHING; writes NO
// snapshot; recomputes NO engine math (callers price each range with the existing engine).
//
// Per range it flags any itinerary hotel with NO rate window covering that range → the caller
// HARD-BLOCKS the partner price until corrected (F4). Blackout is NOT considered here (F5:
// shown separately, never splits ranges).

import { type DateRange, dayAfter, dayBefore, isDateStr, isValidRange, rangeContains } from "./dateRange";

/** One date-versioned rate window for an itinerary hotel (already filtered to the offer's
 *  market/board upstream). Mirrors hotel_rate.valid_from / valid_to. */
export interface HotelRateWindow {
  validFrom: string; // 'YYYY-MM-DD' inclusive
  validTo: string;   // 'YYYY-MM-DD' inclusive
}

/** An itinerary hotel plus the rate windows relevant to it. */
export interface ItineraryHotelRates {
  hotelId: string;
  hotelName: string;
  nights: number;              // stay length (informational only)
  windows: HotelRateWindow[];  // its date-versioned rate validity windows
}

export interface TechnicalRange extends DateRange {
  /** itinerary hotels with NO single rate window covering this whole range (missing/expired). */
  hotelsMissingRate: string[];
  /** true iff every itinerary hotel has a rate window covering the whole range. */
  covered: boolean;
}

export interface DerivedRanges {
  window: DateRange;
  ranges: TechnicalRange[];
  /** true iff there is >=1 range and EVERY range is covered by every hotel (no F4 hard-block). */
  fullyCovered: boolean;
  /** distinct hotel names missing a rate somewhere in the window (drives the hard-block banner). */
  missingRateHotels: string[];
  /** false only when the window itself is invalid. */
  ok: boolean;
}

/** Distinct in-window cut dates from hotel rate boundaries (season start, or day-after end). */
function cutsWithinWindow(hotels: ItineraryHotelRates[], window: DateRange): string[] {
  const cuts = new Set<string>();
  for (const h of hotels) {
    for (const w of h.windows) {
      if (!isDateStr(w.validFrom) || !isDateStr(w.validTo) || w.validFrom > w.validTo) continue;
      if (w.validFrom > window.start && w.validFrom <= window.end) cuts.add(w.validFrom);
      const after = dayAfter(w.validTo);
      if (after && after > window.start && after <= window.end) cuts.add(after);
    }
  }
  return [...cuts].sort();
}

/** Partition [window.start, window.end] at the sorted in-window cut dates ('[]', adjacent). */
function partition(window: DateRange, cuts: string[]): DateRange[] {
  const starts = [window.start, ...cuts];
  const ranges: DateRange[] = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = i + 1 < starts.length ? dayBefore(starts[i + 1]) : window.end;
    if (end && start <= end) ranges.push({ start, end });
  }
  return ranges;
}

/** Derive the "as-is" technical hotel-rate-break ranges over the validity window. */
export function deriveHotelDateRanges(hotels: ItineraryHotelRates[], window: DateRange): DerivedRanges {
  if (!isValidRange(window)) {
    return { window, ranges: [], fullyCovered: false, missingRateHotels: [], ok: false };
  }
  const cuts = cutsWithinWindow(hotels, window);
  const parts = partition(window, cuts);
  const missingSet = new Set<string>();
  const ranges: TechnicalRange[] = parts.map((r) => {
    const missing: string[] = [];
    for (const h of hotels) {
      const covered = h.windows.some(
        (w) => isValidRange({ start: w.validFrom, end: w.validTo }) &&
          rangeContains({ start: w.validFrom, end: w.validTo }, r),
      );
      if (!covered) { missing.push(h.hotelName); missingSet.add(h.hotelName); }
    }
    return { ...r, hotelsMissingRate: missing, covered: missing.length === 0 };
  });
  return {
    window,
    ranges,
    fullyCovered: ranges.length > 0 && ranges.every((r) => r.covered),
    missingRateHotels: [...missingSet].sort(),
    ok: true,
  };
}
