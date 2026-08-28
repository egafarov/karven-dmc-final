// QUOTEMULTIRES-UI-02 — the ONE reservation-status vocabulary, in a pure module.
//
// WHY THIS EXISTS. The operational cockpit (`app/reservations/ReservationsClient.tsx`) already
// owns the house treatment for a reservation status: seven pills, one per status in the database
// check constraint (migration 0074), labelled from `RESERVATION_LABEL`. That mapping lived as a
// `const badge` INSIDE a "use client" component, so no other screen could reach it and no test
// could execute it. The quotation pipeline needed the same vocabulary, and copying the colours by
// eye is how a second, silently diverging taxonomy gets born.
//
// So the mapping lives here, and `statusBadge.test.ts` asserts — by reading the cockpit's own
// source — that the two are still character-for-character the same. The cockpit itself is NOT
// edited by this slice: `reservationListRowClarity.test.ts` pins its `${badge(r.status)}` call
// verbatim, so pointing it at this module is a rename that belongs in its own slice, with that
// pin re-expressed rather than deleted.
//
// NO new status is invented here. The seven are exactly `RESERVATION_STATUSES`.

import { RESERVATION_LABEL, RESERVATION_STATUSES, type ReservationStatus } from "../quote/status";

/** The cockpit's pill classes, verbatim. Guarded against drift by `statusBadge.test.ts`. */
export const RESERVATION_BADGE_CLASS: Record<ReservationStatus, string> = {
  // draft = direct-reservation setup state — dashed outline so it never reads as a working booking
  draft: "border border-dashed border-amber-500 bg-amber-50 text-amber-800",
  option: "bg-amber-100 text-amber-800",
  confirmed: "bg-sky-100 text-sky-700",
  in_operation: "bg-violet-100 text-violet-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-red-100 text-red-700",
  archived: "bg-zinc-200 text-zinc-600",
};

/** A status the app does not know. Two screens (`reports`, the holds board) print the raw value
 *  in this case; that is a leak of a database token onto an operator's screen, and this module
 *  will not repeat it. An unknown status is reported as unknown, in words, and wears no status
 *  colour at all — claiming a colour would claim a meaning we do not have. */
export const RESERVATION_STATUS_UNKNOWN_LABEL = "Status unknown";
export const RESERVATION_BADGE_UNKNOWN_CLASS = "bg-slate-100 text-slate-600";

const KNOWN = new Set<string>(RESERVATION_STATUSES);

/** Is this one of the seven the database permits? */
export const isReservationStatus = (status: unknown): status is ReservationStatus =>
  typeof status === "string" && KNOWN.has(status);

/** The authored label, never the raw enum token. */
export const reservationStatusLabel = (status: unknown): string =>
  isReservationStatus(status) ? RESERVATION_LABEL[status] : RESERVATION_STATUS_UNKNOWN_LABEL;

/** The pill classes for that status. */
export const reservationBadgeClass = (status: unknown): string =>
  isReservationStatus(status) ? RESERVATION_BADGE_CLASS[status] : RESERVATION_BADGE_UNKNOWN_CLASS;
