// M5 build layer — turn an itinerary of hotel stays into the pricing engine's Hotel[].
// Rule (confirmed by owner): each NIGHT is priced by whichever rate-period its date
// falls into (newest-wins on overlap). Multi-currency. Manual fallback when the
// catalogue has no rate. PURE — no DB/DOM. Tested in build.test.ts.

import type { Hotel } from "../pricing/engine";
import {
  type RateRow, type StopSaleRow, type Market, type Board,
  resolveRate, rateToEngineHotel, stopSaleHit,
} from "../rates/resolve";

export interface Stay {
  hotelId: string;        // supplier id; "" = manual-only stay
  hotelName: string;
  checkIn: string;        // 'YYYY-MM-DD'
  nights: number;
  board?: Board;          // optional board preference
  manual?: { cur: string; single: number; suppl: number; exb: number }; // fallback
}

export interface QuoteContext {
  market: Market;
  ratesByHotel: Record<string, RateRow[]>;
  stopsByHotel: Record<string, StopSaleRow[]>;
}

export type NightSource = "catalogue" | "manual" | "none";
export interface NightLine {
  stayIndex: number;
  date: string;
  hotelName: string;
  source: NightSource;
  rateRef: string | null;
  cur: string;
  single: number;
  suppl: number;
  exb: number;
  stopped: boolean;
}

export interface BuiltQuote {
  hotels: Hotel[];       // one engine row per night (nts=1) → feeds hotelAgg directly
  nights: NightLine[];   // per-night detail for the UI
  warnings: string[];
}

/** QUOTEUNPRICED01 — the single value that MEANS "this night carries no price". Named once so
 *  that a future rename of the source cannot leave a stale string literal guarding a write. */
export const UNPRICED_NIGHT_SOURCE = "none" as const;

/** QUOTEUNPRICED01 — is THIS ONE NIGHT ROW unpriced? THE definition, in one place.
 *  Deliberately typed `unknown`: the same rule now has to judge two different kinds of row — a
 *  freshly built `NightLine` in memory, and a plain object parsed back out of a saved snapshot —
 *  and duplicating the test for the second kind is exactly how a send gate and a screen badge
 *  end up disagreeing about the same night. It answers only on evidence: a row with no `source`
 *  key at all (written before the field existed) is NOT unpriced, it is unknown, and this
 *  predicate does not upgrade silence into a refusal. */
export const isUnpricedNightRow = (row: unknown): boolean =>
  !!row && typeof row === "object" && (row as { source?: unknown }).source === UNPRICED_NIGHT_SOURCE;

/** D0 — the nights the engine priced at 0 because NO rate and no manual price covered them.
 *  Read off the STRUCTURED per-night `source`, never off the warning text: a warning is prose that
 *  someone will reword one day, and a price guard that a reword can silently switch off is not a
 *  guard. Returns the dates, so a caller can name them instead of saying "something is wrong". */
export function unpricedNights(built: BuiltQuote): string[] {
  return built.nights.filter(isUnpricedNightRow).map((n) => n.date);
}

export const addDaysStr = (s: string, n: number): string => {
  const d = new Date(s + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** QUOTEMANUALNONE01 — is this stay an UNFINISHED ROW rather than a manual price?
 *
 *  D0's rule, in its own words, is that "a manual price is NOT an unpriced night — it is a real
 *  price the operator typed". A row created by `+ Add stay` arrives carrying a manual block that
 *  nobody typed: no catalogue hotel, no name, all three figures zero. Priced as manual it cost 0
 *  in silence, raised no warning, and never reached `unpricedNights` — so the screen could report
 *  "Every night priced from the catalogue — no warnings" over a night nobody had priced.
 *
 *  A NAMED manual stay at zero is deliberately left alone. Naming a hotel and leaving the price
 *  at zero is something the operator said; an untouched row is not. All three conditions must
 *  hold together — no selected hotel, no name after trim, nothing but zeros. */
export function isBlankManualStay(stay: Stay): boolean {
  if (stay.hotelId) return false;                          // a catalogue hotel is selected
  if (String(stay.hotelName ?? "").trim() !== "") return false; // the operator named something
  const m = stay.manual;
  if (!m) return true;                                     // no manual block at all
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return n(m.single) === 0 && n(m.suppl) === 0 && n(m.exb) === 0;
}

/** Resolve every night of every stay into engine hotel rows + warnings. */
export function buildQuoteHotels(stays: Stay[], ctx: QuoteContext): BuiltQuote {
  const hotels: Hotel[] = [];
  const nights: NightLine[] = [];
  const warnings: string[] = [];

  stays.forEach((stay, si) => {
    const rates = ctx.ratesByHotel[stay.hotelId] ?? [];
    const stops = ctx.stopsByHotel[stay.hotelId] ?? [];
    const usedRateIds = new Set<string>();
    const label = stay.hotelName || `hotel ${si + 1}`;
    const blank = isBlankManualStay(stay); // QUOTEMANUALNONE01 — an unfinished row, not a price

    for (let i = 0; i < Math.max(0, Math.floor(stay.nights)); i++) {
      const date = addDaysStr(stay.checkIn, i);
      let single = 0, suppl = 0, exb = 0, cur = "USD";
      let source: NightSource = "none";
      let rateRef: string | null = null;

      const res = stay.hotelId
        ? resolveRate(rates, { date, market: ctx.market, board: stay.board })
        : { rate: null, reason: "manual stay", warnings: [], candidates: 0 };

      if (res.rate) {
        const eh = rateToEngineHotel(res.rate);
        single = eh.single; suppl = eh.suppl; exb = eh.exb; cur = eh.cur;
        source = "catalogue";
        rateRef = res.rate.contract_ref ?? res.rate.id;
        usedRateIds.add(res.rate.id);
      } else if (stay.manual && !blank) {
        ({ single, suppl, exb, cur } = stay.manual);
        source = "manual";
        if (stay.hotelId) warnings.push(`${label}: no catalogue rate on ${date} — using manual price`);
      } else {
        source = "none";
        warnings.push(blank
          ? `${label}: no hotel chosen and no price typed for ${date} — not priced yet`
          : `${label}: no rate for ${date} (missing/expired) — priced at 0`);
      }

      const stop = stopSaleHit(stops, { date, market: ctx.market });
      const stopped = !!stop;
      if (stopped) warnings.push(`${label}: STOP-SALE on ${date}${stop?.reason ? ` (${stop.reason})` : ""}`);

      hotels.push({ name: `${label} · ${date}`, cur, nts: 1, single, suppl, exb });
      nights.push({ stayIndex: si, date, hotelName: label, source, rateRef, cur, single, suppl, exb, stopped });
    }

    if (usedRateIds.size > 1)
      warnings.push(`${label}: rate changes mid-stay (${usedRateIds.size} different rates across the nights)`);
  });

  return { hotels, nights, warnings };
}
