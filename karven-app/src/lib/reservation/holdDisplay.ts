// Hotel-hold display vocabulary — PURE, no React, no DB, no server action. Tested in holdDisplay.test.ts.
// S3e-3 keeps every operator-facing word for a hold in ONE place, so the table, the badges and the
// tests cannot drift apart. It adds NO rule: what binds, what is active and how many rooms stand
// still comes from holds.ts, and the clock still comes from option.ts.
import { holdBinds, holdNamesDeadline, heldRooms, type Hold } from "./holds";
import { releaseCountdown, type OptionRelease } from "./option";
import { holdDeadlineActionable } from "./holdAlerts";
import {
  HOLD_ROOM_TYPES, HOLD_DEFAULT_ROOM_TYPE, HOLD_STATUSES, HOLD_DEFAULT_STATUS,
  type HoldRoomType, type HoldStatus,
} from "./holdGuards";

/** Rooms still standing on a hold — re-exported so a screen needs one import, not two. */
export { heldRooms };

/** Room types as an operator says them to a hotel. Keys mirror the 0078 CHECK constraint. */
export const HOLD_ROOM_TYPE_LABELS: Readonly<Record<HoldRoomType, string>> = Object.freeze({
  sngl: "SNG",
  dbl: "DBL",
  twn: "TWN",
  dbl_exb: "DBL+EXB",
  trpl: "TRPL",
  other: "Other",
});

/** Label for a stored room_type. Empty/absent reads as the default ("Other"), but an unrecognised
 *  value is shown AS IT IS rather than folded into "Other": odd data must stay visible. */
export function holdRoomTypeLabel(x: unknown): string {
  const s = String(x ?? "").trim().toLowerCase();
  if (s === "") return HOLD_ROOM_TYPE_LABELS[HOLD_DEFAULT_ROOM_TYPE];
  if ((HOLD_ROOM_TYPES as readonly string[]).includes(s)) return HOLD_ROOM_TYPE_LABELS[s as HoldRoomType];
  return String(x).trim();
}

/** The value a room-type PICKER must stand on. Unlike the label this always resolves to something
 *  the server accepts, so a legacy NULL — or anything the 0078 CHECK could not have produced —
 *  opens on "Other" rather than on whichever option happens to be first. A read-only row keeps
 *  using holdRoomTypeLabel, which still shows odd data as it is instead of hiding it. */
export function holdRoomTypeValue(x: unknown): HoldRoomType {
  const s = String(x ?? "").trim().toLowerCase();
  return (HOLD_ROOM_TYPES as readonly string[]).includes(s) ? (s as HoldRoomType) : HOLD_DEFAULT_ROOM_TYPE;
}

/** The four lifecycle words. "Requested / Waiting" carries both names on purpose: the operator
 *  asked the hotel (requested) and is still waiting for the answer — one state, two habits. */
export const HOLD_STATUS_LABELS: Readonly<Record<HoldStatus, string>> = Object.freeze({
  requested: "Requested / Waiting",
  held: "Held",
  released: "Released",
  cancelled: "Cancelled",
});

/** Visual family of a status. Kept as a token, not a CSS class, so lib/ stays free of styling. */
export type HoldTone = "waiting" | "held" | "closed";
export const HOLD_STATUS_TONES: Readonly<Record<HoldStatus, HoldTone>> = Object.freeze({
  requested: "waiting",
  held: "held",
  released: "closed",
  cancelled: "closed",
});

/** The lifecycle value a row really has. `status` is the source of truth wherever it is present —
 *  holdActions DERIVES `confirmed` from it and refuses to write the two into disagreement — so the
 *  legacy boolean is read only for pre-0078 rows that never received a status. */
export function holdStatusOf(h: Pick<Hold, "status" | "confirmed">): HoldStatus {
  const s = String(h.status ?? "").trim().toLowerCase();
  if ((HOLD_STATUSES as readonly string[]).includes(s)) return s as HoldStatus;
  return h.confirmed === true ? "held" : HOLD_DEFAULT_STATUS;
}

export function holdStatusLabel(h: Pick<Hold, "status" | "confirmed">): string {
  return HOLD_STATUS_LABELS[holdStatusOf(h)];
}

export function holdStatusTone(h: Pick<Hold, "status" | "confirmed">): HoldTone {
  return HOLD_STATUS_TONES[holdStatusOf(h)];
}

/** Whether a hold currently binds the reservation deadline — re-exported for the same reason. */
export { holdBinds };

/** Whether a hold NAMES a deadline — binding AND still standing on rooms. Re-exported alongside
 *  holdBinds so a screen takes both readings from one import and cannot pick a third. Use this one
 *  for anything that shows a DATE or a CLOCK; holdBinds stays the lifecycle answer. */
export { holdNamesDeadline };

/** Same warning window as the reservation-level option deadline, on purpose. */
export const HOLD_DUE_SOON_DAYS = 4;

/** Per-hold clock. Only a hold that NAMES a deadline gets one: a Waiting, Released or Cancelled
 *  row holds no space, so counting days on it would invent urgency that does not exist.
 *
 *  HOLD-SEED-0-ROOMS[A] widened that same sentence to its logical end. A row can read "Held" and
 *  still stand on ZERO rooms — seeded at 0 and confirmed, or released room-by-room to nothing while
 *  nobody flipped the status — and it holds no space either. The gate is therefore
 *  holdNamesDeadline (binding AND rooms still standing), the SAME reading deriveOptionRelease uses,
 *  so the row chip and the reservation deadline above it cannot tell two different stories: this
 *  clock going quiet and that date disappearing are now one decision, not two.
 *
 *  The RESERVATION's own status decides whether it runs at all — which is why that status is the
 *  first argument here, and why it is passed straight through rather than assumed. On a cancelled,
 *  archived or completed one the whole line is history: hard-coding "option" here once printed
 *  "⛔ Overdue" beside those lines while the reservation-level chips stayed correctly silent.
 *
 *  DECISION REVERSED — S3e-4b, owner 2026-07-29. This comment used to also read "on a confirmed
 *  booking the rooms are already ours and the release date is spent history", and the gate excluded
 *  `confirmed`. The owner overruled that: a confirmed or in-operation group very often still sits on
 *  a hotel block whose unnamed rooms carry a real release date, so silence there hid a live deadline.
 *  The gate is now HOLD_ALERT_STATUSES (option / confirmed / in_operation) — one list, shared with
 *  the reservation-level classifier, so the two surfaces still cannot disagree. What did NOT change:
 *  only a BINDING (hotel-confirmed) hold ever gets a clock — a Waiting line is still just an ask and
 *  still shows its date without a countdown.
 *
 *  This CLASSIFIES ONLY. Nothing here releases, cancels or edits a hold, and an overdue hold stays
 *  exactly as it is until a person acts on it — an expired deadline is a warning, never an action.
 *  The reservation-level clock is reused verbatim so the two surfaces cannot disagree by a day. */
export function holdDeadlineStatus(
  reservationStatus: string,
  h: Hold,
  today: string,
  warnDays = HOLD_DUE_SOON_DAYS,
  /** Tour start — once the group is in the hotel the date is behind us and stops counting down. */
  startDate?: string | null,
): OptionRelease {
  if (!holdNamesDeadline(h) || !h.release_date) return { state: "none", daysLeft: null };
  if (!holdDeadlineActionable(reservationStatus, startDate, today)) return { state: "none", daysLeft: null };
  return releaseCountdown(h.release_date, today, warnDays);
}

/** Partial release in words, or null when nothing was given back. A hold that no longer binds is
 *  never described as "still held", however many rooms its own count shows. */
export function holdRoomsCaption(h: Hold): string | null {
  const back = Math.max(0, Number(h.rooms_released) || 0);
  if (back <= 0) return null;
  const total = Number(h.rooms) || 0;
  return holdBinds(h)
    ? `${heldRooms(h)} of ${total} still held · ${back} given back`
    : `${back} of ${total} given back`;
}

/** The smallest number of rooms worth asking a hotel for. Zero is not a small hold — it is a line
 *  that LOOKS like a hold in the table and holds nothing at the hotel. */
export const HOLD_ROOMS_MIN = 1;

/** A rooms box, read: either a usable count or the one sentence to show instead. Never both, so a
 *  caller cannot accidentally use the number from a refused input. */
export type RoomsInput = { rooms: number; problem: null } | { rooms: null; problem: string };

/** What an operator typed in a rooms box, read as a room count — or refused, in words.
 *
 *  The screens used to read this as `parseInt(x) || 0`, which is three traps in one expression: an
 *  EMPTY box is NaN and falls through to 0, "abc" does the same, and "3 rooms" quietly becomes 3.
 *  Zero then travelled to the server looking like a decision somebody made, so an untouched field
 *  could create a hold that holds nothing — or wipe an allotment that was already standing.
 *
 *  Whole digits only: no sign, no decimal point, no exponent, no separators. A room count is a
 *  counting number, and anything else is a typo to be shown, not a value to be rounded. Numbers past
 *  the safe-integer range are refused for the same reason — they cannot make the trip intact.
 *
 *  `kept` is the number the hold still carries, and naming it is what makes the refusal safe to
 *  trust: the operator is told not only that nothing was written, but what is standing there now.
 *  Omit it for a NEW hold, where there is no previous number and nothing was created. */
export function readRoomsInput(raw: unknown, kept?: number | null): RoomsInput {
  const s = String(raw ?? "").trim();
  const n = /^\d+$/.test(s) ? Number(s) : NaN;
  if (Number.isSafeInteger(n) && n >= HOLD_ROOMS_MIN) return { rooms: n, problem: null };
  const head =
    s === "" ? "Rooms is empty — type how many rooms, at least 1."
      : Number.isSafeInteger(n) ? "A hold needs at least 1 room."
        : "Rooms must be a whole number, at least 1.";
  const tail = kept === undefined || kept === null
    ? "The hold was not created."
    : `Nothing was saved — the hold still has ${kept}.`;
  return { rooms: null, problem: `${head} ${tail}` };
}

/** The default a screen offers for a new hold — re-exported so a picker needs one import. */
export { HOLD_DEFAULT_ROOM_TYPE };

/** Ordered options for a room-type picker, in the 0078 CHECK order. Built from the same two
 *  constants the label function reads, so a picker can never offer a value the server refuses. */
export const HOLD_ROOM_TYPE_OPTIONS: ReadonlyArray<{ value: HoldRoomType; label: string }> =
  Object.freeze(HOLD_ROOM_TYPES.map((v) => Object.freeze({ value: v, label: HOLD_ROOM_TYPE_LABELS[v] })));
