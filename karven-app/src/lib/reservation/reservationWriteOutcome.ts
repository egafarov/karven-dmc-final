// PFR-RS1 — WHAT A RESERVATION-LIST WRITE DECIDED, AND THE ONE SENTENCE AND TONE FOR IT.
//
// THE DEFECT (discovery, 2026-08-11). PR #142 fixed the quotation screens and named this as the
// debt it deliberately left behind. `setReservationStatus` reported all four of its outcomes by
// throwing, and `ReservationsClient.run` ended `catch (e) { setMsg(e.message) }` — raw. Four
// sentences could reach an operator that way:
//   · `e1.message`  raw PostgREST/Postgres text from the status read;
//   · `error.message`  the same from the update;
//   · "Not found or not permitted."  authored, but thrown;
//   · `Invalid reservation transition ${from} → ${to}`  developer text carrying raw DATABASE
//     status values, on a screen that renders every other status through RESERVATION_LABEL.
// In a production build none of those is what arrives: a sentence THROWN from a server action is
// replaced by Next with its generic page text plus a `digest`.
//
// AND THE BOX WAS WORSE THAN THE QUOTATIONS ONE. It was not merely untoned — it was
// `role="status" aria-live="polite"`, so a refusal was announced to a screen reader as a polite
// status update, in the same neutral white as a success. "Nothing was changed" and
// "Status → Confirmed" were indistinguishable both visually and audibly.
//
// THREE ANSWERS, the same three words lib/ui/saveOutcome chose for this project, so an operator
// meets one vocabulary everywhere:
//   saved        the server answered; the change is on the record.
//   refused      the server DECIDED against it; nothing was changed; correct it and try again.
//   unconfirmed  no usable answer came back. It MAY be on the record. Refresh and look first.
//
// WHY THIS IS A SIBLING OF lib/quote/quotationWriteOutcome AND NOT A REUSE OF IT. The SHAPE is
// identical and deliberately so; the VOCABULARY is not. A reservation must never be told to
// "refresh the list to see where this quotation is now", and the two screens refuse for genuinely
// different reasons — a draft reservation is finalized by a button, not moved by a status list.
// Lifting the shape into one generic module is the right move the moment a THIRD screen needs it;
// doing it for the second would be an abstraction built on one example. What guards the two
// against drifting apart in the meantime is a test that asserts both tone mappings agree, kind for
// kind, rather than a comment asking the next reader to remember.
//
// PURE. No React, no I/O. The status vocabulary it imports is itself pure — and importing it is
// the point: a refusal must name a status the way the screen names it, never the way the database
// spells it.

import { type ReservationStatus, RESERVATION_LABEL } from "../quote/status";
// The tone vocabulary lives with the three write OUTCOMES it renders (lib/ui/saveOutcome), shared
// with the quotation screens so the app has one spelling of "amber".
import { type ScreenMessage, type ScreenTone, isDatabaseInternalMessage } from "../ui/saveOutcome";

/** Every decision a reservation-list write can reach without throwing. */
export type ReservationWriteOutcome =
  | { kind: "saved" }
  | { kind: "refused"; message: string }
  | { kind: "unconfirmed"; message: string };

export type ReservationWriteKind = ReservationWriteOutcome["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mappings are total. */
export const RESERVATION_WRITE_KINDS: readonly ReservationWriteKind[] =
  Object.freeze(["saved", "refused", "unconfirmed"] as const);

export const reservationSaved = (): ReservationWriteOutcome => ({ kind: "saved" });
export const reservationRefused = (message: string): ReservationWriteOutcome => ({ kind: "refused", message });
export const reservationUnconfirmed = (message: string): ReservationWriteOutcome => ({ kind: "unconfirmed", message });

/** A returned value is only an outcome if it really is one. The screen receives `unknown` from an
 *  action whose types it cannot import across the server boundary, so this is what stops a stray
 *  string or a null from being read as a decision. */
export function isReservationWriteOutcome(value: unknown): value is ReservationWriteOutcome {
  if (!value || typeof value !== "object") return false;
  const kind = (value as { kind?: unknown }).kind;
  if (kind === "saved") return true;
  if (kind !== "refused" && kind !== "unconfirmed") return false;
  return typeof (value as { message?: unknown }).message === "string";
}

/* ─────────────────────────────────────────────────────────────────────────────
   THE SENTENCES. Each says WHAT HAPPENED, whether anything was changed, and the one next move.
   None of them names a table, a column, a policy, a code or a framework.
   ────────────────────────────────────────────────────────────────────────── */

/** `actionContext` refuses deterministically and writes nothing. It does NOT guess which of its
 *  reasons fired — "not signed in" and "no office assigned" have the same two next moves. */
export const RESERVATION_NOT_PERMITTED =
  "KARVEN could not confirm your account, so nothing was changed. Sign in again — if it keeps "
  + "happening, ask your administrator.";

/** The pre-check READ failed. A read cannot have written anything, so "nothing was changed" is
 *  provable here rather than assumed — and the driver's own sentence is never echoed. */
export const RESERVATION_READ_FAILED =
  "KARVEN could not read this reservation, so nothing was changed. Refresh the list and try "
  + "again — if it keeps happening, ask your administrator.";

/** Zero rows back from a successful UPDATE: the row is gone, or RLS hides it. A decision. */
export const RESERVATION_NOT_FOUND =
  "KARVEN could not find this reservation, or it is not yours to change. Nothing was changed — "
  + "refresh the list and try again.";

/** The database ANSWERED and refused. Safe to say nothing was changed, because it said so. */
export const RESERVATION_WRITE_REFUSED =
  "KARVEN could not save this status change, and nothing was changed. Refresh the list and try "
  + "again, or ask your administrator.";

/** No answer came back. The one sentence here that must NOT claim an outcome. A status is
 *  idempotent, so a second press cannot duplicate anything — but telling an operator "nothing was
 *  changed" when the row may well have moved is how a screen loses their trust for good. */
export const RESERVATION_WRITE_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether this status change was saved. Refresh "
  + "the list and look before you try again.";

/** The browser's own last resort, for a failure that never reached — or never left — the server.
 *  It exists so the list has something honest to print WITHOUT reading `e.message`, which is
 *  where the raw database text and the framework digest were both coming from. */
export const RESERVATION_ACTION_UNCONFIRMED =
  "KARVEN did not get an answer from the server, so it cannot tell whether anything changed. "
  + "Refresh the list and look before you try again.";

/** THE IMPOSSIBLE INSTRUCTION, REFUSED BY NAME — the reservations twin of PR #142's manual-Won.
 *  `R_NEXT` in lib/quote/status gives a draft exactly one machine transition, `cancelled`, and its
 *  comment says why: "finalizing draft → option goes through the dedicated validated action
 *  (finalizeDirectReservation), never a bare status button". So a sentence that told an operator
 *  to move a draft forward from the status list would send them hunting for a control that does
 *  not exist. This one names the control that does. */
export const RESERVATION_DRAFT_IS_FINALIZED =
  "A draft reservation is finalized with the Finalize button on the reservation itself, not from "
  + "the status list — the only status this list can set on a draft is Cancelled. Nothing was "
  + "changed.";

/** A status this screen has no label for must never reach an operator as its database spelling —
 *  that is how `in_operation` ends up in front of a user. Anything unknown renders as a phrase. */
const label = (status: string): string =>
  RESERVATION_LABEL[status as ReservationStatus] ?? "in another state";

/** The transition the state machine refuses, in the OPERATOR's vocabulary, never the database's.
 *  It says where to look rather than what to type: the usual cause is that the row moved in
 *  another tab, or that somebody else confirmed it first. */
export function reservationTransitionRefusedText(from: string, to: string): string {
  if (from === "draft") return RESERVATION_DRAFT_IS_FINALIZED;
  return `A reservation that is ${label(from)} cannot be moved to ${label(to)}. Nothing was `
    + "changed — refresh the list to see where this one is now.";
}

/* ─────────────────────────────────────────────────────────────────────────────
   WHAT THE SCREEN SHOWS. One message, one tone, and the tone travels WITH the text.
   ────────────────────────────────────────────────────────────────────────── */

/** THE tone mapping, total over the union. A `default` branch is deliberately absent: a fourth
 *  kind must fail to compile here rather than silently render green. Kind for kind this is the
 *  same mapping lib/quote/quotationWriteOutcome uses, and a test asserts the two agree. */
export function reservationWriteTone(outcome: ReservationWriteOutcome): ScreenTone {
  switch (outcome.kind) {
    case "saved": return "ok";
    case "refused": return "err";
    case "unconfirmed": return "warn";
  }
}

/** THE text mapping, total over the union. `okText` is the SCREEN's own success sentence — the
 *  list has said `Status → Confirmed` since it existed, and it keeps saying it. */
export function reservationWriteMessage(outcome: ReservationWriteOutcome, okText: string): string {
  switch (outcome.kind) {
    case "saved": return okText;
    case "refused": return outcome.message;
    case "unconfirmed": return outcome.message;
  }
}

export function reservationWriteScreenMessage(outcome: ReservationWriteOutcome, okText: string): ScreenMessage {
  return { text: reservationWriteMessage(outcome, okText), tone: reservationWriteTone(outcome) };
}

/** Is this already a rendered message? Nothing on the reservations list builds one today; the
 *  guard exists so a future action can hand back its own sentence and tone the way conversion
 *  does on the quotations list, without this function having to learn about it. */
export function isScreenMessage(value: unknown): value is ScreenMessage {
  if (!value || typeof value !== "object") return false;
  const v = value as { text?: unknown; tone?: unknown };
  return typeof v.text === "string" && (v.tone === "ok" || v.tone === "warn" || v.tone === "err");
}

/** WHAT THE LIST SHOWS FOR ANY ACTION IT RUNS — the whole of `run`'s decision, pure and therefore
 *  EXECUTED in tests rather than read out of a "use client" file.
 *
 *  It never inspects an Error and never reads `.message` off anything. That is deliberate: the raw
 *  PostgREST text and the framework digest both arrived through exactly that door. */
export function reservationActionScreenMessage(result: unknown, okText: string): ScreenMessage {
  if (isScreenMessage(result)) return result;
  if (isReservationWriteOutcome(result)) return reservationWriteScreenMessage(result, okText);
  if (typeof result === "string" && result.trim()) return { text: result, tone: "ok" };
  return { text: okText, tone: "ok" };
}

/* ─────────────────────────────────────────────────────────────────────────────
   THE INVOICE BUTTON — the list's OTHER mutation, and the one place reading the error is right.
   ────────────────────────────────────────────────────────────────────────── */

/** Fragments no operator may ever read, on top of the database signs lib/ui/saveOutcome already
 *  knows. These are what a PRODUCTION Next build substitutes for a thrown sentence. */
const FRAMEWORK_SIGNS = [
  "digest", "server components", "application error", "client-side exception",
  "an error occurred in the", "omitted in production",
];

/** WHY THIS ONE READS THE ERROR, when nothing else on this screen does.
 *
 *  `createInvoiceForReservation` is the invoices module's action, and that module says in its own
 *  header why it carries no refusal marker: "InvoiceClient and ReservationsClient both do
 *  `setMsg(e instanceof Error ? e.message : String(e))`, so a marked sentence would be printed to
 *  the operator with the marker still on it… the distinction is carried by the WORDS — which is
 *  the only channel it actually has. Sanitising the TEXT is what this slice owns; the TONE is a
 *  later, UI-side slice." This is that later slice, for this screen.
 *
 *  So the sentence is genuinely the only channel, and discarding it would lose the four authored
 *  refusals an operator can act on — "Finalize the reservation before issuing an invoice." chief
 *  among them. Reading it is therefore justified; printing it unchecked is not. It passes only if
 *  it LOOKS authored: a bounded, punctuated sentence with no database or framework fingerprint.
 *  Anything else — including the generic page text a production build substitutes — becomes the
 *  neutral sentence below.
 *
 *  THE TONE IS ALWAYS AMBER, and that is not laziness. The invoice action deliberately does not
 *  mark its decisions, so this screen cannot prove which failures wrote nothing; and one of them
 *  (`LOST_ISSUE_INVOICE`) exists precisely because the invoice may already be on the record. Amber
 *  — "go and look before you press it again" — is the only claim that is true in every branch. */
const INVOICE_MESSAGE_MAX = 400;

export const INVOICE_OPEN_UNCONFIRMED =
  "KARVEN could not open the invoice, and it cannot tell whether one was created. Open Invoices "
  + "and look for this reservation before you try again.";

export function invoiceOpenFailureText(err: unknown): string {
  const raw = err instanceof Error ? String(err.message ?? "") : "";
  const text = raw.trim();
  if (!text || text.length > INVOICE_MESSAGE_MAX) return INVOICE_OPEN_UNCONFIRMED;
  if (!/[.!?]$/.test(text)) return INVOICE_OPEN_UNCONFIRMED;
  const low = text.toLowerCase();
  if (FRAMEWORK_SIGNS.some((s) => low.includes(s))) return INVOICE_OPEN_UNCONFIRMED;
  if (isDatabaseInternalMessage(text)) return INVOICE_OPEN_UNCONFIRMED;
  return text;
}

export function invoiceOpenFailureMessage(err: unknown): ScreenMessage {
  return { text: invoiceOpenFailureText(err), tone: "warn" };
}
