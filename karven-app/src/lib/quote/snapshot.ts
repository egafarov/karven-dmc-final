// Typed snapshot of a quotation calculation + tolerant parser to load jsonb back
// into the editor. PURE. Tested in snapshot.test.ts.

import type { Line, Tier, Leader, FxTable, VehKey } from "../pricing/engine";
import { VEH_CAP } from "../pricing/engine";
import { isPaxTiersOrigin, type PaxTiersOrigin } from "../pricing/paxTiers";
import type { Market } from "../rates/resolve";
import { coerceAlts, coerceOrSimilar, type HotelAlt } from "./hotelOptions";
import { parseTourDuration, type TourDuration } from "./duration";
import { coerceSaleRanges, type SaleRanges } from "./saleRanges";

export interface SnapStay {
  hotelId: string; hotelName: string; nights: number; board: string;
  useManual: boolean; mCur: string; mSingle: number; mSuppl: number; mExb: number;
  // P0-1 hotel options — commercial layer only (never priced; lead fields above drive pricing).
  alts: HotelAlt[];      // 0–2 alternates ("or similar" equivalents)
  orSimilar: boolean;    // print "or similar" on the Sales Itinerary (default true)
}
export interface QuotationSnapshot {
  startDate: string;
  market: Market;
  stays: SnapStay[];
  lines: Line[];
  fx: FxTable;
  leaders: Leader[];
  tiers: Tier[];
  overrides: Record<string, number>;
  // CORE-2B B1 — authoritative, programme-derived tour duration carried in the snapshot.
  // Purely additive & optional: absent/malformed parses to undefined; no behaviour wiring here.
  tourDuration?: TourDuration;
  // S3 / LEG-009 — EXPLICIT origin of the snapshot's tiers: "global" | "partner" (inherited,
  // unedited) or "quotation" (explicit override). Purely additive & optional: absent/malformed
  // parses to undefined (legacy snapshots stay authored-as-saved; a Partner change never
  // rewrites them). Origin is never INFERRED from row equality with the inherited setup.
  tiersOrigin?: PaxTiersOrigin;
  // S3c-1 — approved commercial date ranges + frozen per-range partner prices. Purely additive &
  // optional: absent/malformed parses to undefined (legacy quotes render the single price table).
  // Persisted ONLY on an owner-office (Admin/Master) approval; see lib/quote/saleRanges.ts.
  saleRanges?: SaleRanges;
}

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);

function coerceStay(raw: unknown): SnapStay {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    hotelId: str(o.hotelId),
    hotelName: str(o.hotelName, "Hotel"),
    nights: Math.max(0, Math.floor(num(o.nights, 1))),
    board: str(o.board, "any"),
    useManual: Boolean(o.useManual),
    mCur: str(o.mCur, "USD"),
    mSingle: num(o.mSingle),
    mSuppl: num(o.mSuppl),
    mExb: num(o.mExb),
    // P0-1: must be carried through the editor round-trip — coerceStay previously
    // rebuilt stays with a fixed field list, which would silently DROP the options
    // on save → reopen → save. Old snapshots default to [] / true (unchanged look).
    alts: coerceAlts(o.alts),
    orSimilar: coerceOrSimilar(o.orSimilar),
  };
}

const isVeh = (v: unknown): v is VehKey => typeof v === "string" && v in VEH_CAP;
function coerceTier(raw: unknown): Tier {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    pax: Math.max(0, Math.floor(num(o.pax, 0))),
    veh: isVeh(o.veh) ? o.veh : "bus",
    pct: num(o.pct, 0),
    pp: num(o.pp, 0),
    ...(typeof o.note === "string" ? { note: o.note } : {}),
  };
}
function coerceLine(raw: unknown): Line {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    name: str(o.name, "Service"),
    cat: str(o.cat, "other"),
    scope: o.scope === "grp" ? "grp" : "pp",
    units: num(o.units, 0),
    price: num(o.price, 0),
    cur: str(o.cur, "USD"),
    foc: Boolean(o.foc),
  };
}
const coerceLeader = (raw: unknown): Leader => {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { cost: typeof o.cost === "number" && Number.isFinite(o.cost) ? o.cost : null };
};

/** Safely turn stored jsonb into editor state; null if it's not a usable snapshot.
 *  Every element is coerced (not just stays) so a garbage stored tier/line can never
 *  reach the pricing engine and produce NaN. */
export function parseSnapshot(raw: unknown): QuotationSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.stays) || !Array.isArray(o.tiers)) return null;
  // Additive: carry an explicit authoritative duration when present; absent/malformed → omitted.
  const tourDuration = parseTourDuration(raw);
  const tiersOrigin = isPaxTiersOrigin(o.tiersOrigin) ? o.tiersOrigin : undefined;
  // Additive: carry approved commercial date ranges when present; absent/malformed → omitted
  // (treated like `overrides` — operator merges/labels/approval are preserved across a recalc).
  const saleRanges = coerceSaleRanges(o.saleRanges);
  return {
    // Q-SD addendum: NO invented fallback. This is the READER for stored jsonb, and it used to
    // hand back the literal 2026-07-10 for any snapshot that had no startDate key - the same
    // invented date the builder used to seed, arriving by a second route. A stored quotation
    // that never recorded a start date has no start date, and the builder now says so out loud
    // instead of opening on a July day nobody chose. `str` already defaults to "".
    startDate: str(o.startDate),
    market: o.market === "individual" ? "individual" : "group",
    stays: (o.stays as unknown[]).map(coerceStay),
    lines: Array.isArray(o.lines) ? (o.lines as unknown[]).map(coerceLine) : [],
    fx: (o.fx && typeof o.fx === "object" ? (o.fx as FxTable) : { USD: 1 }),
    leaders: Array.isArray(o.leaders) ? (o.leaders as unknown[]).map(coerceLeader) : [{ cost: null }],
    tiers: (o.tiers as unknown[]).map(coerceTier),
    overrides: (o.overrides && typeof o.overrides === "object" ? (o.overrides as Record<string, number>) : {}),
    ...(tourDuration ? { tourDuration } : {}),
    ...(tiersOrigin ? { tiersOrigin } : {}),
    ...(saleRanges ? { saleRanges } : {}),
  };
}

/** Next version number for a quotation chain (ignores non-finite versions). */
export const nextVersion = (existing: number[]): number => {
  const valid = existing.filter((v) => Number.isFinite(v));
  return (valid.length ? Math.max(...valid) : 0) + 1;
};

/** True if any night in a stored snapshot is under a stop-sale (used to block convert). */
export function snapshotHasStopSale(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const nights = (raw as Record<string, unknown>).nights;
  return Array.isArray(nights) && nights.some((n) => n && typeof n === "object" && (n as Record<string, unknown>).stopped === true);
}
