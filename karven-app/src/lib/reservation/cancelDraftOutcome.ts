// PFR-DD2 — WHAT CANCELLING A DIRECT DRAFT DECIDED, AND THE ONE SENTENCE AND TONE FOR IT.
//
// THE LAST UNTONED PATH ON THIS BAR, and it has been named as debt in writing three times.
// PR #143 converted `setReservationStatus` to answer, and its ticket forbade touching this bar's
// colours; PR #144 wrote "`cancelDraft` still writes 'err' on every path — named debt, not an
// oversight" into `DirectDraftBar` and pinned it; PR #145 carried the same pin forward rather than
// dropping it. This is that debt, paid.
//
// WHAT WAS WRONG. `cancelDraft` unwrapped the outcome by hand:
//
//   const out = await setReservationStatus(props.reservationId, "cancelled");
//   if (isReservationWriteOutcome(out) && out.kind !== "saved") { setMsg(out.message); setMsgTone("err"); return; }
//   router.refresh();
//   } catch { setMsg(RESERVATION_ACTION_UNCONFIRMED); setMsgTone("err"); }
//
// Three separate defects, in increasing order of seriousness:
//
//   1. An `unconfirmed` answer was painted RED. Red on this bar means "the server decided against
//      you", and for an answer that never came back that is a claim nobody can stand behind. The
//      operator was told the cancellation was refused when KARVEN had no idea whether it landed.
//   2. The browser's own catch printed `RESERVATION_ACTION_UNCONFIRMED` — a sentence whose entire
//      content is "it cannot tell whether anything changed" — in the colour that means "it can".
//      The words and the colour contradicted each other.
//   3. THE ONE NOBODY HAD NAMED: `isReservationWriteOutcome(out) && …` means an answer this app
//      does NOT recognise falls straight through to `router.refresh()` — a SILENT SUCCESS. A stale
//      bundle, a proxy that swallows the payload, or a future change to the action's shape would
//      all be read as "cancelled", and the bar would refresh as proof. Both sibling handlers
//      (`finalize`, `discard`) already treat an unrecognised shape as amber; only this one trusted
//      it. That is fixed here too, and it is the reason this is not a pure colour change.
//
// NO NEW UNION, AND NOT ONE LINE CHANGED IN A SHARED MODULE. Exactly the shape PFR-FD1 chose: the
// union, its guard and its tone mapping are IMPORTED from lib/reservation/reservationWriteOutcome,
// and this file adds only the VOCABULARY and the reaction. `reservationWriteOutcome` also serves
// the reservations LIST, so adding a bar-shaped helper to it would put a screen this slice does
// not own at risk for no gain.
//
// WHY THE LOST-ANSWER SENTENCE IS SUBSTITUTED AND THE REFUSAL IS NOT. A refusal from the server is
// SPECIFIC — "a reservation that is confirmed cannot be moved to cancelled", "KARVEN could not
// find this reservation" — and throwing that away for a generic sentence would destroy the most
// useful thing the server said, so refusals pass through untouched. The server's ONE lost-answer
// sentence is generic by nature and ends "Refresh the list and look before you try again", which
// is written for the reservations LIST screen. This bar is on reservation DETAIL: there is no list
// on screen to refresh, and sending an operator to refresh a thing they are not looking at is the
// same defect PR #142 fixed by removing an instruction to use a control that does not exist. So
// the bar says where to actually go. `§coupling` in this module's test asserts that the status
// action still has exactly ONE unconfirmed exit, so this substitution cannot silently hide a
// second, more specific sentence if one is ever added.
//
// PURE. No React, no I/O, no `next/*`. Everything here is executed in tests rather than read.

import { type ScreenTone } from "../ui/saveOutcome";
import {
  type ReservationWriteOutcome, isReservationWriteOutcome, reservationWriteTone,
} from "./reservationWriteOutcome";

/** Cancelling answers over the SAME three kinds as every other reservation write. Re-exported as a
 *  name that reads correctly at the call site; it is the same type, deliberately. */
export type CancelDraftOutcome = ReservationWriteOutcome;

/* ─────────────────────────────────────────────────────────────────────────────
   THE TWO SENTENCES THIS BAR OWNS. Both are lost-answer sentences, and both therefore have one
   job the decided sentences do not: they must claim NOTHING about what happened.
   ────────────────────────────────────────────────────────────────────────── */

/** The server answered, but with no usable code — so it does not know either. It must not say
 *  "nothing was changed": the reservation may well be cancelled already, and cancelling is
 *  terminal, so an operator who believes "nothing happened" will go looking for a way to undo a
 *  thing they think did not occur. "Go and look" is the only true instruction. */
export const CANCEL_WRITE_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether this reservation was cancelled. Open "
  + "the reservations list and check its status before you try again.";

/** The browser's own last resort, for a request that never reached — or never left — the server,
 *  and for an answer in a shape this app does not recognise. It exists so the bar has something
 *  honest to print WITHOUT reading `.message` off anything — that door is where the raw PostgREST
 *  text and the production `digest` both arrived. */
export const CANCEL_ACTION_UNCONFIRMED =
  "KARVEN did not get an answer from the server, so it cannot tell whether this reservation was "
  + "cancelled. Open the reservations list and check its status before you try again.";

/** Every sentence this module can put in front of an operator. Exported so the ban on database and
 *  framework text is executed over ALL of them, not over whichever ones a test remembered. */
export const CANCEL_SENTENCES: readonly string[] =
  Object.freeze([CANCEL_WRITE_UNCONFIRMED, CANCEL_ACTION_UNCONFIRMED]);

/* ─────────────────────────────────────────────────────────────────────────────
   WHAT THE BAR SHOWS AND DOES. One reaction, computed here, executed in tests.
   ────────────────────────────────────────────────────────────────────────── */

/** The whole of the bar's decision after a cancel, as data. It never inspects an Error and never
 *  reads `.message` off anything.
 *
 *  `done` is TRUE only for a real, recognised `saved`. Anything else — a refusal, a lost answer,
 *  or a shape this module does not recognise at all — leaves the operator on the page with a
 *  sentence, because refreshing is this screen's way of saying "it worked".
 *
 *  The switch is total over the union and has NO `default`: a fourth kind must fail to compile
 *  here rather than fall through to whichever branch happens to be last. Every tone comes from the
 *  shared `reservationWriteTone`, so this bar cannot drift into spelling "amber" its own way. */
export function cancelDraftReaction(result: unknown): {
  done: boolean; message: string; tone: ScreenTone;
} {
  if (!isReservationWriteOutcome(result))
    return { done: false, message: CANCEL_ACTION_UNCONFIRMED, tone: "warn" };
  switch (result.kind) {
    case "saved":
      return { done: true, message: "", tone: reservationWriteTone(result) };
    // The server's own lost-answer sentence is written for the LIST screen; this bar says where an
    // operator standing on reservation detail can actually go. See the header.
    case "unconfirmed":
      return { done: false, message: CANCEL_WRITE_UNCONFIRMED, tone: reservationWriteTone(result) };
    // A DECIDED refusal is the one thing the server knows better than this module does. Passed
    // through word for word — PR #143 authored these, and they name the real reason.
    case "refused":
      return { done: false, message: result.message, tone: reservationWriteTone(result) };
  }
}
