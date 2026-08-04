// A-005 (alpha) — THE OPERATIONAL HEADER SAVES, AND NOW IT SAYS SO.
//
// Alpha: type a Route / Arrival flight / Departure flight, reload, the values are blank, and
// nothing on screen ever said why. Persistence was never missing — `reservation.snapshot` (JSONB)
// is the store, `mergeHeaderIntoSnapshot` is the merge, and both are unit-tested. What was missing
// was every word about it. `ReservationHeader.save()` ended in a bare `catch { }` whose comment
// claimed the failure was "surfaced via unchanged UI"; nothing surfaced it anywhere.
//
// WHY THESE SENTENCES ARE **RETURNED** AND NOT **THROWN**.
// A thrown server-action message does not reach the browser in production — Next replaces it with
// a generic sentence plus a digest. This repo already recorded that
// (optionalActionsSanitized.test.ts, and the HONEST LIMIT note in dayActions.ts), and it is why
// optionalActions.ts deliberately carries no refusal marker: marking a throw "would promise a red
// the app has never delivered". A ticket that requires "a safe authored message, not raw DB text"
// therefore cannot be satisfied by throwing. A RETURN VALUE is ordinary serialized data and
// survives intact — the shape PR #109 already used for `syncInvoicePaidStatus`.
//
// THE CONTRACT, and it is deliberately two-valued rather than a tone enum:
//   return null    the snapshot write is on the record.
//   return string  the server DECIDED against it. Nothing was written. RED. The sentence says
//                  what to do, and never contains Postgres text.
//   throw          no usable answer came back (dropped socket, masked framework error, a 503 from
//                  a render). AMBER. The value MAY already be saved, so the caller must not say
//                  "nothing was written" and must not say "try again".
// The caller cannot get the tone wrong, because it is carried by the control flow rather than by
// a field somebody has to remember to set.
//
// PURE: no React, no DB, no server runtime. Tested in headerSave.test.ts, which is also why these
// sentences live here and not in the "use server" module — vitest cannot load a "use server" file,
// and a sentence nobody can execute a test against is a sentence that quietly rots.

/** The reservation row could not be read. The UPDATE had not been attempted, so nothing is on the
 *  record whatever went wrong, and a retry costs the operator nothing. */
export const HEADER_READ_FAILED =
  "KARVEN could not open this reservation. Nothing was changed. Reload the page and try again.";

/** The UPDATE matched zero rows, or the row could not be read at all. The server ANSWERED — it
 *  matched nothing this user may update. Worth naming precisely, because the reservation is
 *  plainly visible on screen and the operator will not otherwise believe the refusal: reading a
 *  reservation and updating one are governed by two DIFFERENT policies (0053 `auth_can_see_office`
 *  for select, 0074 `auth_can_manage_office` for update), so "I can see it" genuinely does not
 *  imply "I may edit it". "Try again" would be useless here; naming who can help is the only
 *  action actually available to them. */
export const HEADER_NOT_PERMITTED =
  "You can open this reservation but you are not allowed to change its header. Nothing was saved. " +
  "Ask an administrator, or someone in the office that owns this booking, to make the change.";

/** The existing status rule, unchanged in wording and in effect. */
export const HEADER_LOCKED_STATUS =
  "Header fields cannot be edited on a cancelled or archived reservation. Nothing was saved.";

/** The AMBER sentence, chosen by the browser when the action threw. Says neither "nothing was
 *  saved" nor "try again": re-typing this field cannot duplicate money the way a second cost line
 *  can, but claiming the save definitely failed is still a statement this code cannot support, and
 *  the operator can settle it in one reload. */
export const HEADER_SAVE_UNCONFIRMED =
  "KARVEN did not get an answer and cannot confirm whether this change was saved. " +
  "Reload the reservation and check the field before entering it again.";

/** The green line. Short on purpose — it sits next to the field that just saved. */
export const HEADER_SAVED = "Saved.";

/** The three fields this header may write. Anything else is ignored server-side. */
export const HEADER_FIELDS = ["route", "flightsArrival", "flightsDeparture"] as const;
export type HeaderField = (typeof HEADER_FIELDS)[number];
