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

/** ADDENDUM (Revisor MAJOR) — the DECIDED database refusal, authored end to end.
 *
 *  This path used to return `safeDatabaseMessage(eu.message)`. That helper is a HEURISTIC: it
 *  masks a fixed list of Postgres fragments and passes everything else through so our own
 *  `raise`d sentences survive. Run against realistic operational failures it lets ten of twelve
 *  through verbatim — "canceling statement due to statement timeout", "sorry, too many clients
 *  already", "server closed the connection unexpectedly", "current transaction is aborted…",
 *  "could not extend file …: No space left on device". None of those is anything an operator can
 *  act on, and the PR that introduced this path claimed the opposite of what it did.
 *
 *  The heuristic is only worth its risk where an AUTHORED message is actually reachable. On THIS
 *  statement it is not: the sole `raise` reachable from an UPDATE of public.reservation is
 *  `RESERVATION_RETURN_HOME_MIXED_UPDATE` (0070), which is gated on `return_home_date` changing —
 *  a snapshot-only update cannot reach it — and is a machine token rather than an operator
 *  sentence anyway. 0037's archived-edit lock does not cover this table. So nothing is lost by
 *  authoring the sentence outright, and the guarantee stops depending on a word list. */
export const HEADER_SAVE_REFUSED =
  "KARVEN could not save this change. Nothing was saved. " +
  "Reload the reservation and check the field before entering it again.";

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

/** ADDENDUM (Revisor MINOR-2) — the operator-facing name of each field.
 *
 *  The three inputs share ONE message region, so "Saved." on its own did not say WHAT was saved.
 *  That is worst exactly where it matters: saves are queued, so tabbing quickly through all three
 *  produces three messages in the same box in sequence, and an unlabelled refusal among them left
 *  the operator unable to tell which value had not landed — with the failed field still showing
 *  their typed text, because local state is deliberately not rolled back.
 *
 *  The wording matches each field's visible <Cell> label and its `aria-label`, so the message and
 *  the box it refers to cannot be read as two different things. */
export const HEADER_FIELD_LABEL: Readonly<Record<HeaderField, string>> = {
  route: "Route",
  flightsArrival: "Arrival flight",
  flightsDeparture: "Departure flight",
};

/** `Route: Saved.` — one place builds this, so a tone can never be labelled inconsistently.
 *  An unknown key degrades to the bare sentence rather than printing a raw state name at an
 *  operator: a wrong label is worse than none. */
export function headerFieldMessage(field: HeaderField, message: string): string {
  const label = HEADER_FIELD_LABEL[field];
  return label ? `${label}: ${message}` : message;
}
