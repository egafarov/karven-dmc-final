// Hotel-hold display vocabulary — PURE, no React, no DB, no server action. Tested in holdDisplay.test.ts.
// S3e-3 keeps every operator-facing word for a hold in ONE place, so the table, the badges and the
// tests cannot drift apart. It adds NO rule: what binds, what is active and how many rooms stand
// still comes from holds.ts, and the clock still comes from option.ts.
import { holdBinds, heldRooms, type Hold } from "./holds";
import { optionReleaseStatus, type OptionRelease } from "./option";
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

/** Same warning window as the reservation-level option deadline, on purpose. */
export const HOLD_DUE_SOON_DAYS = 4;

/** Per-hold clock. Only a BINDING hold that carries a date has one: a Waiting, Released or
 *  Cancelled row holds no space, so counting days on it would invent urgency that does not exist.
 *
 *  It is the OPTION clock, so the RESERVATION's own status decides whether it runs at all — which is
 *  why that status is the first argument here, exactly as it is in `optionReleaseStatus`, and why it
 *  is passed straight through rather than assumed. On a confirmed booking the rooms are already ours
 *  and the release date is spent history; on a cancelled or archived one the whole line is history.
 *  Hard-coding "option" here printed "⛔ Overdue" beside those lines while the reservation-level
 *  chips, which apply this very test, stayed correctly silent.
 *
 *  This CLASSIFIES ONLY. Nothing here releases, cancels or edits a hold, and an overdue hold stays
 *  exactly as it is until a person acts on it — an expired deadline is a warning, never an action.
 *  The reservation-level clock is reused verbatim so the two surfaces cannot disagree by a day. */
export function holdDeadlineStatus(
  reservationStatus: string,
  h: Hold,
  today: string,
  warnDays = HOLD_DUE_SOON_DAYS,
): OptionRelease {
  if (!holdBinds(h) || !h.release_date) return { state: "none", daysLeft: null };
  return optionReleaseStatus(reservationStatus, h.release_date, today, warnDays);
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

/** The default a screen offers for a new hold — re-exported so a picker needs one import. */
export { HOLD_DEFAULT_ROOM_TYPE };

/** Ordered options for a room-type picker, in the 0078 CHECK order. Built from the same two
 *  constants the label function reads, so a picker can never offer a value the server refuses. */
export const HOLD_ROOM_TYPE_OPTIONS: ReadonlyArray<{ value: HoldRoomType; label: string }> =
  Object.freeze(HOLD_ROOM_TYPES.map((v) => Object.freeze({ value: v, label: HOLD_ROOM_TYPE_LABELS[v] })));
