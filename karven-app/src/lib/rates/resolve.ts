// Rate "rules brain" — PURE functions, no DB/DOM. Fed candidate rows; returns the pick.
// Confirmed rule: among rates matching ALL params, the NEWEST created_at wins.
// Tested independently in resolve.test.ts.

export type RoomType = "sgl" | "dbl_twin" | "trpl" | "exb";
export type Market = "group" | "individual";
export type Board = "RO" | "BB" | "HB" | "FB";

export interface RateRow {
  id: string;
  market: Market;
  board: Board;
  currency: string;
  sgl: number;
  dbl_twin: number;        // double = twin (single contract rate)
  trpl: number | null;
  exb: number;
  valid_from: string;      // 'YYYY-MM-DD'
  valid_to: string;        // 'YYYY-MM-DD'
  active: boolean;
  created_at: string;      // ISO timestamp — newest wins
  contract_ref?: string | null;
}

export interface RateQuery {
  date: string;            // stay night 'YYYY-MM-DD'
  market: Market;
  board?: Board;           // optional; if set, must match exactly
}

export interface ResolvedRate {
  rate: RateRow | null;
  reason: string;
  warnings: string[];
  candidates: number;      // how many matched before newest-wins
}

const day = (s: string) => new Date(s.length <= 10 ? s + "T00:00:00Z" : s).getTime();
const within = (d: string, from: string, to: string) => day(d) >= day(from) && day(d) <= day(to);

/** Resolve the applicable hotel rate for a stay date + market (+ optional board). */
export function resolveRate(rates: RateRow[], q: RateQuery): ResolvedRate {
  const warnings: string[] = [];
  const matches = rates.filter(
    (r) =>
      r.active &&
      r.market === q.market &&
      (q.board ? r.board === q.board : true) &&
      within(q.date, r.valid_from, r.valid_to),
  );

  if (matches.length === 0) {
    warnings.push("no valid rate for this date/market — quote at risk (missing or expired)");
    return { rate: null, reason: "no active rate matches the date, market" + (q.board ? " and board" : ""), warnings, candidates: 0 };
  }

  // newest created_at wins; deterministic id tiebreaker so the priced rate is stable
  const sorted = [...matches].sort((a, b) => day(b.created_at) - day(a.created_at) || b.id.localeCompare(a.id));
  const pick = sorted[0];

  // ambiguity guard: identical newest timestamps
  if (sorted.length > 1 && day(sorted[1].created_at) === day(pick.created_at)) {
    warnings.push("two rates share the newest timestamp — pick is non-deterministic; review");
  }

  return {
    rate: pick,
    reason:
      matches.length === 1
        ? "single matching rate"
        : `newest of ${matches.length} matching rates (created ${pick.created_at.slice(0, 10)})`,
    warnings,
    candidates: matches.length,
  };
}

/** Map a contract rate to the pricing engine's hotel shape (per night, in rate currency).
 *  single = sgl ; suppl = dbl_twin − sgl ; exb = exb. Caller adds `name` and `nts`. */
export interface EngineHotelRate { cur: string; single: number; suppl: number; exb: number; }
export function rateToEngineHotel(r: RateRow): EngineHotelRate {
  return { cur: r.currency, single: r.sgl, suppl: r.dbl_twin - r.sgl, exb: r.exb };
}

/* ───────────────────────── stop-sale ───────────────────────── */
export interface StopSaleRow {
  room_type: RoomType | null;   // null = all room types
  market: Market | null;        // null = all markets
  date_from: string;
  date_to: string;
  active: boolean;
  reason?: string | null;
}

/** First stop-sale hit for a date (+ optional market/room), or null if sellable. */
export function stopSaleHit(
  stops: StopSaleRow[],
  q: { date: string; market?: Market; roomType?: RoomType },
): StopSaleRow | null {
  return (
    stops.find(
      (s) =>
        s.active &&
        within(q.date, s.date_from, s.date_to) &&
        (s.market == null || q.market == null || s.market === q.market) &&
        (s.room_type == null || q.roomType == null || s.room_type === q.roomType),
    ) ?? null
  );
}

/* ───────────────────────── allotment availability ───────────────────────── */
export interface AllotmentRow {
  qty: number;
  valid_from: string;
  valid_to: string;
  release_offset_days: number;
  status: "active" | "released" | "cancelled";
  room_type: RoomType;
  market: Market | null;
}
export interface MovementRow { stay_date: string; delta: number; }

export interface Availability {
  available: number;
  used: number;
  held: number;       // qty held for that night (0 if out of window / not active)
  released: boolean;  // auto-released because today passed the release date
  note: string;
}

const addDays = (s: string, n: number) => {
  const d = new Date(s + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.getTime();
};

/** Rooms still available from an allotment for a given stay night, as of `today`. */
export function allotmentAvailability(
  a: AllotmentRow,
  movements: MovementRow[],
  stayDate: string,
  today: string,
): Availability {
  if (a.status !== "active")
    return { available: 0, used: 0, held: 0, released: a.status === "released", note: `allotment ${a.status}` };
  if (!within(stayDate, a.valid_from, a.valid_to))
    return { available: 0, used: 0, held: 0, released: false, note: "date outside allotment window" };

  const releaseAt = addDays(stayDate, a.release_offset_days);
  if (day(today) > releaseAt)
    return { available: 0, used: 0, held: a.qty, released: true, note: `auto-released ${a.release_offset_days}d before stay` };

  const used = movements
    .filter((m) => day(m.stay_date) === day(stayDate))
    .reduce((s, m) => s + m.delta, 0);
  const available = Math.max(0, a.qty - used);
  return {
    available,
    used,
    held: a.qty,
    released: false,
    note: available === 0 ? "fully picked up" : `${available} of ${a.qty} free`,
  };
}
