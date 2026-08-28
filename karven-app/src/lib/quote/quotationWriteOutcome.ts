// PFR-AH4 — WHAT A QUOTATION-LIST WRITE DECIDED, AND THE ONE SENTENCE AND TONE FOR IT.
//
// THE DEFECT (discovery, 2026-08-11). PR #138/#139 taught CONVERSION to answer instead of throw.
// The two other mutations on the same screen never learned it. `setQuotationStatus` and
// `setQuotationDates` reported every outcome by throwing, and `QuotationsClient.run` ended with
// `catch (e) { setMsg(e.message) }` — raw — into a single neutral white box. Four sentences could
// reach an operator that way:
//   · `e1.message`  raw PostgREST/Postgres text from the status read;
//   · `error.message`  the same from the update;
//   · "Not found or not permitted."  authored, but thrown;
//   · `Invalid quotation transition ${from} → ${to}`  developer text carrying raw DATABASE status
//     values, in a screen where every other status is rendered through QUOTATION_LABEL.
// And in a production build none of those is what actually arrives: a sentence THROWN from a
// server action is replaced by Next with its generic page text plus a `digest` (the A-008 lesson,
// re-learned in production by PFR-AH2). So the operator read framework text.
//
// THE SECOND DEFECT, and it is the ergonomic one: the box had NO TONE. A refusal and a success
// rendered identically — same border, same colour, same weight. "Nothing was changed" and
// "Status → Sent" were indistinguishable at a glance, on the screen where an operator moves a
// dozen quotations in a row.
//
// THREE ANSWERS, and the vocabulary is deliberately the one lib/ui/saveOutcome already chose for
// this project, so an operator meets the same three ideas on every screen:
//   saved        the server answered; the change is on the record.
//   refused      the server DECIDED against it; nothing was changed; correct it and try again.
//   unconfirmed  no usable answer came back. It MAY be on the record. Refresh and look first.
//
// `unconfirmed` is never the default here the way it is for a money row — these writes cannot
// duplicate anything, a status is idempotent — but it still exists, because claiming "nothing was
// changed" when we never heard back is a lie in the direction that makes an operator stop
// trusting the screen.
//
// PURE. No React, no I/O. The only import is the status vocabulary, which is itself pure — and
// importing it is the point: the refusal sentence must name a status the way the rest of the
// screen names it, never the way the database spells it.

import { type QuotationStatus, QUOTATION_LABEL } from "./status";
// The tone vocabulary lives with the three write OUTCOMES it renders (lib/ui/saveOutcome), so the
// quotations list uses the same three words the builder and the reservation panel already use.
import { type ScreenMessage, type ScreenTone } from "../ui/saveOutcome";

/** Every decision a quotation-list write can reach without throwing. */
export type QuotationWriteOutcome =
  | { kind: "saved" }
  | { kind: "refused"; message: string }
  | { kind: "unconfirmed"; message: string };

export type QuotationWriteKind = QuotationWriteOutcome["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mappings are total. */
export const QUOTATION_WRITE_KINDS: readonly QuotationWriteKind[] =
  Object.freeze(["saved", "refused", "unconfirmed"] as const);

export const quotationSaved = (): QuotationWriteOutcome => ({ kind: "saved" });
export const quotationRefused = (message: string): QuotationWriteOutcome => ({ kind: "refused", message });
export const quotationUnconfirmed = (message: string): QuotationWriteOutcome => ({ kind: "unconfirmed", message });

/** A returned value is only an outcome if it really is one. The screen receives `unknown` from an
 *  action it cannot import types across, so this is what stops a stray string or a null from being
 *  read as a decision. */
export function isQuotationWriteOutcome(value: unknown): value is QuotationWriteOutcome {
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

/** `actionContext` refuses deterministically and writes nothing, so this may safely say so. It
 *  does NOT guess which of its reasons fired — "not signed in" and "no office assigned" have the
 *  same two next moves, and naming the wrong one is worse than naming neither. */
export const QUOTATION_NOT_PERMITTED =
  "KARVEN could not confirm your account, so nothing was changed. Sign in again — if it keeps "
  + "happening, ask your administrator.";

/** The pre-check READ failed. A read cannot have written anything, so "nothing was changed" is
 *  provable here rather than assumed. */
export const QUOTATION_READ_FAILED =
  "KARVEN could not read this quotation, so nothing was changed. Refresh the list and try again — "
  + "if it keeps happening, ask your administrator.";

/** Zero rows back from a successful UPDATE: the row is gone, or RLS hides it. A decision, and the
 *  operator's next move is to look at a list that reflects reality. */
export const QUOTATION_NOT_FOUND =
  "KARVEN could not find this quotation, or it is not yours to change. Nothing was changed — "
  + "refresh the list and try again.";

/** The database ANSWERED and refused the write. Safe to say nothing was changed, because it said
 *  so. Never echoes the database's own words. */
export const QUOTATION_WRITE_REFUSED =
  "KARVEN could not save this change, and nothing was changed. Check the value and try again, or "
  + "ask your administrator.";

/** No answer came back. The one sentence here that must NOT claim an outcome. It says to LOOK,
 *  because looking is free and guessing is not. */
export const QUOTATION_WRITE_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether this change was saved. Refresh the "
  + "list and look before you try again.";

/** The browser's own last resort, for a failure that never reached — or never left — the server.
 *  It exists so the list screen has something honest to print WITHOUT ever reading `e.message`,
 *  which is where the framework text and the digest were coming from. */
export const QUOTATION_ACTION_UNCONFIRMED =
  "KARVEN did not get an answer from the server, so it cannot tell whether anything changed. "
  + "Refresh the list and look before you try again.";

/** THE IMPOSSIBLE INSTRUCTION, REFUSED BY NAME. `Q_NEXT` in lib/quote/status lists no source
 *  status with `won` as a target — the comment there reads "won is reached only via convert, not
 *  manual" — so the status list never offers it and `isValidQuotationTransition` rejects a forced
 *  call. A sentence that said "set it to Won" would send an operator hunting for a control that
 *  does not exist, which is the same defect class PR #139 had to remove from the conversion copy.
 *  This one names the control that DOES exist. */
export const QUOTATION_WON_ONLY_BY_CONVERT =
  "Won is only reached by converting this quotation into a reservation — use Convert on this row. "
  + "Nothing was changed, and the status list cannot set Won.";

/** QUOTEUNPRICED01 — the quotation still has a hotel night nobody priced, so it must not be sent.
 *
 *  It refuses ABOVE the update, which is the only write in that action, so "nothing was changed"
 *  is a fact here rather than a hope. The wording is deliberately the same sentence the conversion
 *  path uses (CONVERT_UNPRICED_NIGHTS) with the tail this contract owns: an operator who meets the
 *  refusal on both buttons must not have to work out whether they are two different problems.
 *  The two are held identical by test, not by a shared import — convertOutcome is pinned to one
 *  type-only import so none of its sentences can be swapped at runtime. */
export const QUOTATION_UNPRICED_NIGHTS =
  "This quotation has unpriced hotel nights. Price every night before sending or converting it. "
  + "Nothing was changed.";

/** A status this screen does not have a label for must never reach an operator as its database
 *  spelling — that is how `follow_up` and `in_operation` end up in front of a customer-facing
 *  user. Anything unknown renders as a neutral phrase instead. */
const label = (status: string): string =>
  QUOTATION_LABEL[status as QuotationStatus] ?? "in another state";

/** The transition the state machine refuses. Built from the OPERATOR-facing labels, never from
 *  the raw statuses, and it says where to look rather than what to type — the usual reason a
 *  transition is refused is that the row moved in another tab. */
export function quotationTransitionRefusedText(from: string, to: string): string {
  if (to === "won") return QUOTATION_WON_ONLY_BY_CONVERT;
  return `A quotation that is ${label(from)} cannot be moved to ${label(to)}. Nothing was changed — `
    + "refresh the list to see where this one is now.";
}

/* ─────────────────────────────────────────────────────────────────────────────
   WHAT THE SCREEN SHOWS. One message, one tone, and the tone is part of the message.
   ────────────────────────────────────────────────────────────────────────── */

/** THE tone mapping, total over the union. A `default` branch is deliberately absent: a fourth
 *  kind must fail to compile here rather than silently render green. */
export function quotationWriteTone(outcome: QuotationWriteOutcome): ScreenTone {
  switch (outcome.kind) {
    case "saved": return "ok";
    case "refused": return "err";
    case "unconfirmed": return "warn";
  }
}

/** THE text mapping, total over the union. `okText` is the SCREEN's own success sentence, passed
 *  in rather than copied here — the same shape PFR-E1-D and PFR-AH2 used, so the list keeps sole
 *  ownership of its wording. */
export function quotationWriteMessage(outcome: QuotationWriteOutcome, okText: string): string {
  switch (outcome.kind) {
    case "saved": return okText;
    case "refused": return outcome.message;
    case "unconfirmed": return outcome.message;
  }
}

export function quotationWriteScreenMessage(outcome: QuotationWriteOutcome, okText: string): ScreenMessage {
  return { text: quotationWriteMessage(outcome, okText), tone: quotationWriteTone(outcome) };
}

/** Is this already a rendered message? The conversion path builds one itself, because its answer
 *  is a different union with its own eight sentences. */
export function isScreenMessage(value: unknown): value is ScreenMessage {
  if (!value || typeof value !== "object") return false;
  const v = value as { text?: unknown; tone?: unknown };
  return typeof v.text === "string" && (v.tone === "ok" || v.tone === "warn" || v.tone === "err");
}

/** WHAT THE LIST SCREEN SHOWS FOR ANY ACTION IT RUNS — the whole of `run`'s decision, pure and
 *  therefore executed in tests rather than read out of a "use client" file.
 *
 *  Three shapes reach it, and the order matters:
 *    · a ScreenMessage      — conversion, which already chose its own sentence and tone;
 *    · a QuotationWriteOutcome — status and dates, mapped here;
 *    · anything else        — an action that resolves to nothing in particular, which is a
 *                            SUCCESS by construction: every failure on this screen is now either
 *                            a returned outcome or a thrown error the caller catches separately.
 *
 *  It never inspects an Error and never reads `.message` off anything. That is deliberate: the
 *  raw text and the framework digest both arrived through exactly that door. */
export function quotationActionScreenMessage(result: unknown, okText: string): ScreenMessage {
  if (isScreenMessage(result)) return result;
  if (isQuotationWriteOutcome(result)) return quotationWriteScreenMessage(result, okText);
  if (typeof result === "string" && result.trim()) return { text: result, tone: "ok" };
  return { text: okText, tone: "ok" };
}
