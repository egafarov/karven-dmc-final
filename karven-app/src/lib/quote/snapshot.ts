// Typed snapshot of a quotation calculation + tolerant parser to load jsonb back
// into the editor. PURE. Tested in snapshot.test.ts.

import type { Line, Tier, Leader, FxTable } from "../pricing/engine";
import type { Market } from "../rates/resolve";

export interface SnapStay {
  hotelId: string; hotelName: string; nights: number; board: string;
  useManual: boolean; mCur: string; mSingle: number; mSuppl: number; mExb: number;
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
  };
}

/** Safely turn stored jsonb into editor state; null if it's not a usable snapshot. */
export function parseSnapshot(raw: unknown): QuotationSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.stays) || !Array.isArray(o.tiers)) return null;
  return {
    startDate: str(o.startDate, "2026-07-10"),
    market: o.market === "individual" ? "individual" : "group",
    stays: (o.stays as unknown[]).map(coerceStay),
    lines: Array.isArray(o.lines) ? (o.lines as Line[]) : [],
    fx: (o.fx && typeof o.fx === "object" ? (o.fx as FxTable) : { USD: 1 }),
    leaders: Array.isArray(o.leaders) ? (o.leaders as Leader[]) : [{ cost: null }],
    tiers: o.tiers as Tier[],
    overrides: (o.overrides && typeof o.overrides === "object" ? (o.overrides as Record<string, number>) : {}),
  };
}

/** Next version number for a quotation chain. */
export const nextVersion = (existing: number[]): number =>
  (existing.length ? Math.max(...existing) : 0) + 1;
