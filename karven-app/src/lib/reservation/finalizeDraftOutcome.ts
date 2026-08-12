// PFR-FD1 — WHAT FINALIZING A DIRECT DRAFT DECIDED, AND THE ONE SENTENCE AND TONE FOR IT.
//
// THE LAST RAW PATH ON THIS BAR. PR #143 fixed `cancelDraft`, PR #144 fixed `discard`, and both
// slices named `finalize` as the debt they were deliberately leaving behind. It reported ALL of
// its decisions by throwing — eleven authored sentences and two bare `error.message`s — and in a
// production build a sentence THROWN from a server action never reaches the browser: Next replaces
// it with its own page text plus a `digest`. `DirectDraftBar.finalize` printed that, in red.
//
// The authored ones are the worse half of that, not the better half. "A partner or company name is
// required — set it before finalizing." is a sentence an operator can ACT on; it was written
// carefully and then thrown away by the framework on every single production build. The eleven are
// re-homed here, where returning them is possible.
//
// NO NEW UNION. PR #144's module said the shape should be lifted into one place "the moment a
// THIRD screen needs it", and then declined to pay that debt because its own payload differed
// (`offerCancel`). Finalize's payload does NOT differ — it is exactly saved / refused /
// unconfirmed — so this module imports the union, its constructors, its guard and its tone
// mapping from lib/reservation/reservationWriteOutcome and adds only the VOCABULARY. That is the
// debt paid in the one direction that costs nothing: no fourth union, and not a line changed in
// the two modules PR #142 and PR #143 exist to protect.
//
// AND THE CLASSIFIER LIVES HERE, NOT IN THE ACTION. `quotationWriteFailure` and
// `reservationWriteFailure` are private consts inside a "use server" file, so no test can import
// them and the PR #143 revisor caught a pin that had drifted out of scope as a result. This one is
// an exported function in a pure module: it is EXECUTED in tests, and the scoping problem cannot
// recur.
//
// PURE. No React, no I/O, no `next/*`.

import { databaseAnswered } from "../quote/convertOutcome";
import { type ScreenTone } from "../ui/saveOutcome";
import {
  type ReservationWriteOutcome, isReservationWriteOutcome, reservationWriteTone,
  reservationRefused, reservationUnconfirmed,
} from "./reservationWriteOutcome";

/** Finalize answers over the SAME three kinds as every other reservation write. Re-exported as a
 *  name that reads correctly at the call site; it is the same type, deliberately. */
export type FinalizeDraftOutcome = ReservationWriteOutcome;

/* ─────────────────────────────────────────────────────────────────────────────
   THE SENTENCES. Each says WHAT HAPPENED, that nothing was changed, and the one next move.
   None of them names a table, a column, a policy, an error code or a framework.
   ────────────────────────────────────────────────────────────────────────── */

/** `actionContext` refuses deterministically and the reservation is never read, so "nothing was
 *  changed" is provable rather than assumed. It does NOT guess which of its reasons fired —
 *  "not signed in", "no profile" and "no office assigned" have the same two next moves. */
export const FINALIZE_NOT_PERMITTED =
  "KARVEN could not confirm your account, so nothing was changed. Sign in again — if it keeps "
  + "happening, ask your administrator.";

/** Authoring parity (S3/LEG-010): finance may edit money on a reservation, never author one. */
export const FINALIZE_FINANCE_READ_ONLY =
  "Finance cannot finalize a reservation draft, so nothing was changed. Ask the office that owns "
  + "this booking to finalize it.";

/** The pre-check READ failed. A read cannot have written anything, so "nothing was changed" is
 *  provable here rather than assumed — and the driver's own sentence is never echoed. */
export const FINALIZE_READ_FAILED =
  "KARVEN could not read this draft, so nothing was changed. Refresh the page and try again — if "
  + "it keeps happening, ask your administrator.";

/** A quote-based reservation reached this action. The bar is only rendered for direct drafts, so
 *  this is a guard rather than an everyday message — but it is a decision and it gets a sentence. */
export const FINALIZE_NOT_DIRECT =
  "Only a direct reservation is finalized this way, and this one came from a quotation. Nothing "
  + "was changed — refresh the page to see it as it is now.";

/** Stale tab: somebody cancelled it while this bar was open. Parity with the discard RPC, which
 *  says so too instead of silently no-opping. */
export const FINALIZE_ALREADY_CANCELLED =
  "This reservation is already cancelled, so it cannot be finalized. Nothing was changed — "
  + "refresh the page to see where it is now.";

/** PCL-01 — the booking must name WHO it is for, in whichever shape its author was allowed to
 *  use: a linked partner record, or a typed company name. One of the two, never neither. */
export const FINALIZE_PARTNER_REQUIRED =
  "A partner or company name is required before this draft can be finalized. Nothing was changed "
  + "— set it on the reservation and try again.";

/** The linked partner is not one this actor may use. The sentence says what to do about it and
 *  does NOT say whether the record exists — that is not this screen's business to reveal. */
export const FINALIZE_PARTNER_NOT_VISIBLE =
  "The partner on this draft is not one you can use, so nothing was changed. Link a partner from "
  + "your own office and try again.";

export const FINALIZE_DATES_REQUIRED =
  "Start and end dates are required before this draft can be finalized. Nothing was changed — set "
  + "both dates on the reservation and try again.";

export const FINALIZE_DATES_ORDER =
  "The end date is before the start date, so this draft cannot be finalized. Nothing was changed "
  + "— correct the dates and try again.";

export const FINALIZE_PAX_REQUIRED =
  "This draft needs at least one passenger before it can be finalized. Nothing was changed — set "
  + "the pax on the reservation and try again.";

/** The frozen snapshot's sale currency. It is set once, when the reservation is created, and there
 *  is no control for it on this screen — so the sentence has to end somewhere an operator can
 *  actually go. A first draft of it stopped at "must be USD or EUR", which explains the refusal and
 *  then abandons them; the test that every sentence names ONE next move caught it. */
export const FINALIZE_SALE_CURRENCY =
  "This draft has no valid sale currency, so it cannot be finalized. Nothing was changed — the "
  + "currency is frozen when a reservation is created and must be USD or EUR, so ask your "
  + "administrator to correct this one.";

/** Zero rows back from a successful UPDATE: the row moved, or RLS hides it. A decision. */
export const FINALIZE_NOT_FOUND =
  "KARVEN could not find this draft, or it is no longer yours to finalize. Nothing was changed — "
  + "refresh the page to see where it is now.";

/** The database ANSWERED and refused the write. Safe to say nothing was changed, because it said
 *  so — a Postgres or PostgREST code is proof the statement was processed and rejected. */
export const FINALIZE_WRITE_REFUSED =
  "KARVEN could not finalize this draft, and nothing was changed. Refresh the page and try again, "
  + "or ask your administrator.";

/** No answer came back. The one sentence here that must NOT claim an outcome: finalizing is
 *  guarded with `.eq(status,'draft')` so a second press cannot do anything twice — but telling an
 *  operator "nothing was changed" when the draft may already be an option is how a screen loses
 *  their trust for good. */
export const FINALIZE_WRITE_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether this draft was finalized. Refresh the "
  + "page and look before you try again.";

/** The browser's own last resort, for a request that never reached — or never left — the server.
 *  It exists so the bar has something honest to print WITHOUT reading `.message` off anything. */
export const FINALIZE_ACTION_UNCONFIRMED =
  "KARVEN did not get an answer from the server, so it cannot tell whether this draft was "
  + "finalized. Refresh the page and look before you try again.";

/** Every sentence this module can put in front of an operator, in the order the action can reach
 *  them. Exported so the ban on database and framework text is executed over ALL of them rather
 *  than over whichever ones a test remembered to list. */
export const FINALIZE_SENTENCES: readonly string[] = Object.freeze([
  FINALIZE_NOT_PERMITTED, FINALIZE_FINANCE_READ_ONLY, FINALIZE_READ_FAILED, FINALIZE_NOT_DIRECT,
  FINALIZE_ALREADY_CANCELLED, FINALIZE_PARTNER_REQUIRED, FINALIZE_PARTNER_NOT_VISIBLE,
  FINALIZE_DATES_REQUIRED, FINALIZE_DATES_ORDER, FINALIZE_PAX_REQUIRED, FINALIZE_SALE_CURRENCY,
  FINALIZE_NOT_FOUND, FINALIZE_WRITE_REFUSED, FINALIZE_WRITE_UNCONFIRMED,
  FINALIZE_ACTION_UNCONFIRMED,
]);

/* ─────────────────────────────────────────────────────────────────────────────
   THE CLASSIFIER — the only place a driver error becomes one of the sentences above.
   ────────────────────────────────────────────────────────────────────────── */

/** Did the database DECIDE against the write, or did we simply never hear back?
 *
 *  `databaseAnswered` is the same rule PR #142/#143/#144 use and it is IMPORTED rather than
 *  restated: a Postgres SQLSTATE or a PostgREST code is proof the server processed the statement
 *  and answered; its absence is proof of nothing and must be read as "unknown", never as "failed".
 *
 *  The error object is never read for its MESSAGE — only for its code. That is deliberate: the
 *  raw PostgREST text and the framework digest both arrived through the `.message` door. */
export function finalizeWriteFailure(
  err: { code?: string | null } | null | undefined,
): FinalizeDraftOutcome {
  return databaseAnswered(err?.code)
    ? reservationRefused(FINALIZE_WRITE_REFUSED)
    : reservationUnconfirmed(FINALIZE_WRITE_UNCONFIRMED);
}

/* ─────────────────────────────────────────────────────────────────────────────
   WHAT THE BAR SHOWS AND DOES. One reaction, computed here, executed in tests.
   ────────────────────────────────────────────────────────────────────────── */

/** The whole of the bar's decision after a finalize, as data. It never inspects an Error and never
 *  reads `.message` off anything.
 *
 *  `done` is TRUE only for a real, recognised `saved`. Anything else — a refusal, a lost answer,
 *  or a shape this module does not recognise at all — leaves the operator on the page with a
 *  sentence, because refreshing is this screen's way of saying "it worked". The unrecognised case
 *  matters more here than anywhere: the action this replaced returned `undefined` on success, so a
 *  stale bundle handing back `undefined` must NOT be read as "the draft is now an option". */
export function finalizeDraftReaction(result: unknown): {
  done: boolean; message: string; tone: ScreenTone;
} {
  if (!isReservationWriteOutcome(result))
    return { done: false, message: FINALIZE_ACTION_UNCONFIRMED, tone: "warn" };
  if (result.kind === "saved") return { done: true, message: "", tone: "ok" };
  return { done: false, message: result.message, tone: reservationWriteTone(result) };
}
