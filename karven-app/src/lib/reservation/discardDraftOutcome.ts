// PFR-DD1 — WHAT A DIRECT-DRAFT DISCARD DECIDED, AND THE ONE SENTENCE AND TONE FOR IT.
//
// THE DEFECT (production smoke, 2026-08-11, reservation R-260810-73AB). Two tabs on the same
// draft. Tab B discards it — the draft is really gone. Tab A, now stale, presses "Discard draft"
// again. The 0074 RPC does exactly what it should: the row is not there, so it raises
// `Not found or not permitted.` and writes nothing. `discardDirectDraft` then did
// `throw new Error(error.message)` — and in a PRODUCTION Next build a sentence THROWN from a
// server action never reaches the browser. It is replaced by the framework's own page text plus a
// `digest`, and `DirectDraftBar.discard` printed that, verbatim, in red:
//   "An error occurred in the Server Components render... A digest property is included..."
// The bar never claimed a false success — that part was already right. What an operator was given
// was framework debugging text where a sentence about their draft belonged.
//
// THE CURE IS THE ONE PR #137..#143 ESTABLISHED: the action ANSWERS instead of throwing, the
// answer is a discriminated union, and the screen renders a sentence this module authored. A
// returned value survives the production boundary; a thrown one does not.
//
// THREE ANSWERS, the same three the rest of the app uses — with `discarded` in place of `saved`
// because this write's success is a DELETION and the bar's reaction to it is navigation, not a
// green box:
//   discarded    the database answered; the draft is gone; leave this page.
//   refused      the database DECIDED against it; nothing was deleted; a next move exists.
//   unconfirmed  no usable answer came back. Refresh and look before pressing anything again.
//
// AND ONE THING THE SIBLINGS DO NOT CARRY. A refusal here sometimes has a SECOND consequence:
// when the guard finds child rows (possibly cross-office rows this operator cannot even see), the
// right exit is no longer Discard but Cancel, and the bar swaps its button. Until this slice that
// was decided by sniffing the thrown text for the substring "Cancel it instead" — a coupling to
// prose that the very fix above would have silently broken, turning a real refusal into a dead
// end. It is a `offerCancel` boolean on the refusal now: carried, not guessed.
//
// WHY A THIRD SIBLING AND NOT THE GENERALISATION lib/reservation/reservationWriteOutcome PROMISED
// ("the right move the moment a THIRD screen needs it"). Honest answer: the promise is now due and
// this slice is not the place to pay it. The shape is shared; the PAYLOAD is not — this union
// carries `offerCancel` and has no `okText` because success shows no message at all. Folding all
// three together means editing the two modules PR #142 and PR #143 exist to protect, and their
// pins, inside a ticket whose scope is one broken button. What guards the three against drifting
// apart in the meantime is `§tone agreement` in this module's test, which asserts kind-for-kind
// that all three map to the same three tones. The generalisation is named debt, not forgotten.
//
// PURE. No React, no I/O, no `next/*`. Everything here is executed in tests rather than read.

import { databaseAnswered } from "../quote/convertOutcome";
import { type ScreenTone } from "../ui/saveOutcome";

/** Every decision a direct-draft discard can reach without throwing. */
export type DiscardDraftOutcome =
  | { kind: "discarded" }
  | { kind: "refused"; message: string; offerCancel: boolean }
  | { kind: "unconfirmed"; message: string };

export type DiscardDraftKind = DiscardDraftOutcome["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mappings are total. */
export const DISCARD_DRAFT_KINDS: readonly DiscardDraftKind[] =
  Object.freeze(["discarded", "refused", "unconfirmed"] as const);

export const discardDiscarded = (): DiscardDraftOutcome => ({ kind: "discarded" });
export const discardRefused = (message: string, offerCancel: boolean): DiscardDraftOutcome =>
  ({ kind: "refused", message, offerCancel });
export const discardUnconfirmed = (message: string): DiscardDraftOutcome =>
  ({ kind: "unconfirmed", message });

/** A returned value is only an outcome if it really is one. The bar receives `unknown` from an
 *  action whose types it cannot import across the server boundary, so this is what stops a stray
 *  string, a null, or a half-shaped object from being read as "the draft is gone". */
export function isDiscardDraftOutcome(value: unknown): value is DiscardDraftOutcome {
  if (!value || typeof value !== "object") return false;
  const v = value as { kind?: unknown; message?: unknown; offerCancel?: unknown };
  if (v.kind === "discarded") return true;
  if (v.kind === "unconfirmed") return typeof v.message === "string";
  if (v.kind === "refused") return typeof v.message === "string" && typeof v.offerCancel === "boolean";
  return false;
}

/* ─────────────────────────────────────────────────────────────────────────────
   THE SENTENCES. Each says WHAT HAPPENED, whether anything was deleted, and the one next move.
   None of them names a table, a column, a policy, an error code or a framework.
   ────────────────────────────────────────────────────────────────────────── */

/** `actionContext` refuses deterministically and the RPC is never reached, so "nothing was
 *  deleted" is provable rather than assumed. It does NOT guess which of its reasons fired. */
export const DISCARD_NOT_PERMITTED =
  "KARVEN could not confirm your account, so nothing was deleted. Sign in again — if it keeps "
  + "happening, ask your administrator.";

/** Authoring parity: finance may read a reservation and edit money on it, never delete a draft.
 *  The app blocks it up front and the 0074 RPC refuses it again — this sentence covers both. */
export const DISCARD_FINANCE_READ_ONLY =
  "Finance cannot delete a reservation draft, so nothing was deleted. Ask the office that owns "
  + "this booking to remove it.";

/** THE STALE TAB — the sentence this whole slice exists for. The row is not there any more, or it
 *  is there and not this operator's to delete; the RPC deliberately refuses both with one text so
 *  a probe cannot learn which, and this sentence keeps that property. Either way the honest
 *  instruction is the same one. */
export const DISCARD_ALREADY_GONE =
  "This draft was already deleted, or it is not yours to delete. Nothing was deleted now — "
  + "refresh the page to see the current list.";

/** Also a stale tab, one step earlier: somebody cancelled it instead of deleting it. */
export const DISCARD_ALREADY_CANCELLED =
  "This reservation is already cancelled, so there is nothing to delete. Refresh the page to see "
  + "where it is now.";

/** It was finalized (here or in another tab) while this bar was open. Deleting a live booking is
 *  not on offer at any point in this app — cancelling it is, and the bar swaps to that button. */
export const DISCARD_FINALIZED =
  "This reservation is no longer a draft, so it cannot be deleted. Nothing was deleted — cancel "
  + "it instead, which keeps its data and history.";

/** A quote-based reservation reached this action. The bar is only rendered for direct drafts, so
 *  this is a guard rather than an everyday message — but it is a decision and it gets a sentence. */
export const DISCARD_QUOTE_BASED =
  "This reservation came from a quotation, so it cannot be deleted. Nothing was deleted — cancel "
  + "it instead, which keeps its data and history.";

/** The emptiness guard fired. It is checked AS OWNER, so it can see rows this office cannot —
 *  which is exactly why the bar must offer the Cancel exit rather than leave a dead end. */
export const DISCARD_HAS_DATA =
  "This reservation already has services, travellers or financial data, so it cannot be deleted. "
  + "Nothing was deleted — cancel it instead, which keeps its data and history.";

/** The database ANSWERED with something this module has no sentence for. Safe to say nothing was
 *  deleted, because a coded answer is proof the statement was processed and rejected. */
export const DISCARD_REFUSED =
  "KARVEN could not delete this draft, and nothing was deleted. Refresh the page and try again, "
  + "or ask your administrator.";

/** No answer came back. The one sentence here that must NOT claim an outcome: a delete is not
 *  idempotent in the operator's head, and telling them "nothing was deleted" when the row may
 *  well be gone is how a screen loses their trust for good. */
export const DISCARD_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether this draft was deleted. Refresh the "
  + "page and look before you try again.";

/** The browser's own last resort, for a request that never reached — or never left — the server.
 *  It exists so the bar has something honest to print WITHOUT reading `.message` off anything,
 *  which is where the framework digest was coming from. */
export const DISCARD_ACTION_UNCONFIRMED =
  "KARVEN did not get an answer from the server, so it cannot tell whether this draft was "
  + "deleted. Refresh the page and look before you try again.";

/* ─────────────────────────────────────────────────────────────────────────────
   THE CLASSIFIER — the only place a database answer becomes one of the sentences above.
   ────────────────────────────────────────────────────────────────────────── */

/** The six sentences 0074's `discard_direct_draft_reservation` raises, spelled exactly as the
 *  migration spells them. They are MATCHED, never ECHOED: what leaves this module is always one
 *  of this file's own constants, so a driver string can never reach an operator even if one of
 *  these ever changed underneath us — an unrecognised answer falls through to the generic pair
 *  below. A test asserts each of these appears verbatim in 0074_direct_draft_discard.sql, so a
 *  reworded migration fails the build instead of quietly degrading every refusal to the generic
 *  one. Exact equality, deliberately: a substring test would let a longer database sentence that
 *  merely contains one of these decide the answer. */
const RAISED: ReadonlyArray<Readonly<{ raised: string; text: string; offerCancel: boolean }>> =
  Object.freeze([
    { raised: "Not found or not permitted.", text: DISCARD_ALREADY_GONE, offerCancel: false },
    { raised: "Finance is read-only for reservation authoring.", text: DISCARD_FINANCE_READ_ONLY, offerCancel: false },
    { raised: "This reservation is already cancelled.", text: DISCARD_ALREADY_CANCELLED, offerCancel: false },
    { raised: "Quote-based reservations cannot be discarded — cancel them instead.", text: DISCARD_QUOTE_BASED, offerCancel: true },
    { raised: "This reservation is finalized — cancel it instead of discarding.", text: DISCARD_FINALIZED, offerCancel: true },
    { raised: "This reservation already has operational or financial data. Cancel it instead.", text: DISCARD_HAS_DATA, offerCancel: true },
  ] as const);

/** The raised sentences, exported so the migration coupling can be pinned from a test rather than
 *  trusted. Reading order only — nothing renders these. */
export const DISCARD_RPC_SENTENCES: readonly string[] = Object.freeze(RAISED.map((r) => r.raised));

/** A failed discard, classified. `databaseAnswered` is the same rule PR #142/#143 use and it is
 *  imported rather than restated: a Postgres SQLSTATE or a PostgREST code is proof the server
 *  processed the statement and decided, and its absence is proof of nothing. */
export function discardDraftFailure(
  err: { code?: string | null; message?: string | null } | null | undefined,
): DiscardDraftOutcome {
  const raised = String(err?.message ?? "").trim();
  const known = RAISED.find((r) => r.raised === raised);
  if (known) return discardRefused(known.text, known.offerCancel);
  return databaseAnswered(err?.code)
    ? discardRefused(DISCARD_REFUSED, false)
    : discardUnconfirmed(DISCARD_UNCONFIRMED);
}

/* ─────────────────────────────────────────────────────────────────────────────
   WHAT THE BAR SHOWS AND DOES. One reaction, computed here, executed in tests.
   ────────────────────────────────────────────────────────────────────────── */

/** THE tone mapping, total over the union. A `default` branch is deliberately absent: a fourth
 *  kind must fail to compile here rather than silently render as a success. */
export function discardDraftTone(outcome: DiscardDraftOutcome): ScreenTone {
  switch (outcome.kind) {
    case "discarded": return "ok";
    case "refused": return "err";
    case "unconfirmed": return "warn";
  }
}

/** The whole of the bar's decision after a discard, as data. It never inspects an Error and never
 *  reads `.message` off anything — that is the door the framework digest came through.
 *
 *  `done` is TRUE only for a real, recognised `discarded`. Anything else — a refusal, a lost
 *  answer, or a shape this module does not recognise at all — leaves the operator on the page with
 *  a sentence, because navigating away is this screen's way of saying "it worked". */
export function discardDraftReaction(result: unknown): {
  done: boolean; message: string; tone: ScreenTone; offerCancel: boolean;
} {
  if (!isDiscardDraftOutcome(result))
    return { done: false, message: DISCARD_ACTION_UNCONFIRMED, tone: "warn", offerCancel: false };
  if (result.kind === "discarded") return { done: true, message: "", tone: "ok", offerCancel: false };
  return {
    done: false,
    message: result.message,
    tone: discardDraftTone(result),
    offerCancel: result.kind === "refused" && result.offerCancel,
  };
}
