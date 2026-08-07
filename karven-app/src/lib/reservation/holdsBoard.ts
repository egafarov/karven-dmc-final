// Cross-reservation holds board — PURE model, no DB, no React. Tested in holdsBoard.test.ts.
// S3e-6: one internal operations view of every LIVE hold line the user may see, so staff stop
// opening reservations one by one to find the deadline that is about to burn.
//
// READ-ONLY BY DESIGN (first slice, owner-approved shape): the board offers no actions — it
// links to the reservation, where the S3e-3 workflow (and its role gates) does the acting.
// Nothing here auto-releases, auto-cancels or escalates; a person reads and decides.
//
// Row scope: ACTIVE hold lines only (requested / held — released and cancelled lines are
// history and stay on their reservation screen). The RESERVATION status is carried on every
// row and NOT filtered: a still-held line on a cancelled or archived reservation is exactly
// the row an operator must notice, so hiding it would defeat the board.
//
// The clock is the SAME per-hold clock the detail screen uses (holdDeadlineStatus): it runs
// only for LIVE reservations (option / confirmed / in_operation — S3e-4b) and only on BINDING
// dated lines — a Waiting line shows its date without a countdown, because an unconfirmed ask
// binds nothing.

import { heldRooms, holdIsActive, holdBinds, holdNamesDeadline, type Hold } from "./holds";
import { holdDeadlineStatus, holdRoomTypeLabel, holdStatusLabel } from "./holdDisplay";
import { holdDeadlineActionable } from "./holdAlerts";
import type { OptionRelease } from "./option";

export interface HoldsBoardHold extends Hold {
  id?: string | null;
  reservation_id?: string | null;
  hotel_name?: string | null;
  room_type?: string | null;
  /** DR-1 — 0078's stay columns. Optional so a legacy caller that has not widened its select
   *  still type-checks and simply shows no stay, rather than failing to compile. */
  check_in?: string | null;
  check_out?: string | null;
}

export interface HoldsBoardReservation {
  id: string;
  code: string;
  title?: string | null;
  partner_name?: string | null;
  status: string;
  /** Needed for the clock: a tour already under way has nothing left to release (S3e-4b). */
  start_date?: string | null;
  office_id?: string | null;
}

export interface HoldsBoardRow {
  holdId: string;
  reservationId: string;
  code: string;
  title: string;
  partner: string;
  resStatus: string;
  hotel: string;
  roomTypeLabel: string;
  /** Held lines: rooms still standing (net of released). Waiting lines: rooms asked for. */
  rooms: number;
  holdState: "held" | "requested";
  holdStatusLabel: string;
  releaseDate: string | null;
  /** DR-1 — the stay this line covers. Distinct from releaseDate on purpose: one is when the
   *  group sleeps there, the other is when the rooms go back if nobody confirms. */
  checkIn: string | null;
  checkOut: string | null;
  clock: OptionRelease;
  /** A HELD line on a LIVE reservation (option / confirmed / in_operation) with NO release
   *  date anywhere on the line — the riskiest state there is (rooms stand, nothing counts
   *  down), per the S3e-3/S3e-4 doctrine that "the riskiest state must not look like the
   *  calmest one". */
  noDeadline: boolean;
  officeId: string | null;
  officeCode: string;
}

/** Overdue first, then the dateless held lines on a live reservation (an unknown is riskier
 *  than a known future date), then due soon, then dated, then the rest. */
const urgencyRank = (r: Pick<HoldsBoardRow, "clock" | "noDeadline">): number =>
  r.clock.state === "overdue" ? 0
    : r.noDeadline ? 1
      : r.clock.state === "due_soon" ? 2
        : r.clock.state === "ok" ? 3
          : 4;

/** Join + classify + sort by urgency. Rows whose reservation is missing from the map are
 *  DROPPED (RLS hid the reservation → the hold is not this user's to see). */
export function buildHoldsBoard(
  holds: HoldsBoardHold[],
  reservations: HoldsBoardReservation[],
  officeCodeById: ReadonlyMap<string, string>,
  today: string,
): HoldsBoardRow[] {
  const resById = new Map(reservations.map((r) => [r.id, r]));
  const rows: HoldsBoardRow[] = [];
  for (const h of holds ?? []) {
    if (!holdIsActive(h)) continue;
    const rid = h.reservation_id ?? null;
    const res = rid ? resById.get(rid) : undefined;
    if (!res || !h.id) continue;
    const binds = holdBinds(h);
    rows.push({
      holdId: h.id,
      reservationId: res.id,
      code: res.code,
      title: (res.title ?? "").trim(),
      partner: (res.partner_name ?? "").trim() || "—",
      resStatus: res.status,
      hotel: (h.hotel_name ?? "").trim() || "Hotel not named",
      roomTypeLabel: holdRoomTypeLabel(h.room_type),
      rooms: binds ? heldRooms(h) : Number(h.rooms) || 0,
      holdState: binds ? "held" : "requested",
      holdStatusLabel: holdStatusLabel(h),
      releaseDate: h.release_date ?? null,
      checkIn: h.check_in ?? null,
      checkOut: h.check_out ?? null,
      clock: holdDeadlineStatus(res.status, h, today, undefined, res.start_date),
      // S3e-4b: "held, but nobody wrote down until when" is a live gap on a confirmed group
      // exactly as it is on an option — and it stops being actionable at the same moment the
      // clock does, so both use the one `holdDeadlineActionable` test.
      // HOLD-SEED-0-ROOMS[A]: the test is holdNamesDeadline, not holdBinds. "Held, but nobody wrote
      // down until when" is only a gap on a row that WOULD name a deadline — a line standing on zero
      // rooms names none, so a missing date on it is not a gap to chase. Same reading as the clock
      // one line above and as deriveOptionRelease, so the board cannot disagree with the card.
      noDeadline: holdNamesDeadline(h) && holdDeadlineActionable(res.status, res.start_date, today) && !h.release_date,
      officeId: res.office_id ?? null,
      officeCode: (res.office_id && officeCodeById.get(res.office_id)) || "—",
    });
  }
  return rows.sort((a, b) =>
    urgencyRank(a) - urgencyRank(b)
    || (a.clock.daysLeft ?? Number.MAX_SAFE_INTEGER) - (b.clock.daysLeft ?? Number.MAX_SAFE_INTEGER)
    || (a.releaseDate ?? "9999-99-99").localeCompare(b.releaseDate ?? "9999-99-99")
    || a.code.localeCompare(b.code),
  );
}

export type HoldsBoardView = "all" | "overdue" | "due_soon" | "no_deadline" | "held" | "requested";

export interface HoldsBoardFilter {
  view: HoldsBoardView;
  office: string; // office CODE, "" = all
  q: string;      // matches code / partner / hotel / title, case-insensitive
}

export function filterHoldsBoard(rows: HoldsBoardRow[], f: HoldsBoardFilter): HoldsBoardRow[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.view === "overdue" && r.clock.state !== "overdue") return false;
    if (f.view === "due_soon" && r.clock.state !== "due_soon") return false;
    if (f.view === "no_deadline" && !r.noDeadline) return false;
    if (f.view === "held" && r.holdState !== "held") return false;
    if (f.view === "requested" && r.holdState !== "requested") return false;
    if (f.office && r.officeCode !== f.office) return false;
    if (q && !(r.code.toLowerCase().includes(q) || r.partner.toLowerCase().includes(q)
      || r.hotel.toLowerCase().includes(q) || r.title.toLowerCase().includes(q))) return false;
    return true;
  });
}

/** Reservation statuses that make a still-HELD line SUSPECT — the tour is closed but the
 *  line still says rooms stand at a hotel. Only a BINDING (held) line earns the marker: a
 *  Waiting ask holds nothing, and the vocabulary doctrine forbids describing it as held.
 *  The board marks these; a person decides. */
export const CLOSED_RES_STATUSES: readonly string[] = Object.freeze(["completed", "cancelled", "archived"]);
export const CLOSED_STILL_HELD_TEXT = "tour closed — rooms held";
export const holdOnClosedReservation = (r: Pick<HoldsBoardRow, "resStatus" | "holdState">): boolean =>
  r.holdState === "held" && CLOSED_RES_STATUSES.includes(r.resStatus);
