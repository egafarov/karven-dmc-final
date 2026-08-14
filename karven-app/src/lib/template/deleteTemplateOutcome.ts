// PFR-TPL1 — WHAT DELETING A PROGRAM TEMPLATE DECIDED, AND THE ONE SENTENCE AND TONE FOR IT.
//
// THE LAST ENTRY ON PR #142's DEBT LIST. That PR fixed the quotation screens and named two
// actions it deliberately left behind, both living in `app/quote/actions.ts` but belonging to
// other screens: `setReservationStatus` (taken by PR #143) and `deleteTemplate` — this one. Its
// four exits were all raw:
//   · `await actionContext()` — not caught at all, so a signed-out session threw;
//   · `throw new Error(error.message)` — the driver's own sentence, verbatim;
//   · `throw new Error("Not found or not permitted.")` — authored, but thrown;
//   · `revalidatePath("/templates")` — a cache hint that can throw AFTER the row is gone.
// and `TemplatesClient.del` ended `catch (e) { setMsg(e instanceof Error ? e.message : String(e)) }`.
// In a PRODUCTION build a sentence THROWN from a server action never reaches the browser at all:
// Next replaces it with its own generic page text plus a `digest`. That is the A-008 lesson this
// project has now re-learned five times, and the cure is always the same — the action ANSWERS.
//
// THE EVERYDAY REFUSAL NOBODY HAD AUTHORED. Migration 0049 declares
// `quotation.template_id uuid references public.program_template(id)` with NO `on delete` clause,
// so the reference is NO ACTION. `program_template_version.template_id` cascades and is therefore
// silent, but a quotation is not: the moment a template has been used — which is the entire point
// of the "Use →" button next to it — Postgres refuses the delete with SQLSTATE 23503 and a
// sentence naming an internal constraint. So the MOST-USED template is exactly the one whose
// deletion fails, and what an operator read was `update or delete on table "program_template"
// violates foreign key constraint …` (development) or framework text plus a digest (production).
// That case gets a real sentence here, and it is classified by CODE, never by matching prose.
//
// WHY A FIFTH SIBLING AND NOT A REUSE OF reservationWriteOutcome. Its SHAPE fits exactly — one
// success carrying nothing, plus refused/unconfirmed carrying a sentence. Its VOCABULARY does not:
// `saved` is the wrong word for a deletion (PR #144 made the same call and chose `discarded`), its
// constants are all `RESERVATION_*`, and it carries invoice-button helpers that have no meaning on
// a Templates screen. Importing `lib/reservation/*` into Templates would also put this screen at
// the mercy of the next reservation slice. The generalisation that PR #143's header promised "the
// moment a THIRD screen needs it" is now FIVE examples overdue, and it is real debt — but paying
// it means editing four modules and their pins inside a ticket whose scope is one broken button.
// What stops the five drifting apart in the meantime is `§tone agreement` in this module's test,
// which asserts kind-for-kind that all five map to the same three tones.
//
// PURE. No React, no I/O, no `next/*`. Everything here is executed in tests rather than read.

import { databaseAnswered } from "../quote/convertOutcome";
import { type ScreenTone } from "../ui/saveOutcome";

/** Every decision deleting a program template can reach without throwing. */
export type DeleteTemplateOutcome =
  | { kind: "deleted" }
  | { kind: "refused"; message: string }
  | { kind: "unconfirmed"; message: string };

export type DeleteTemplateKind = DeleteTemplateOutcome["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mappings are total. */
export const DELETE_TEMPLATE_KINDS: readonly DeleteTemplateKind[] =
  Object.freeze(["deleted", "refused", "unconfirmed"] as const);

export const templateDeleted = (): DeleteTemplateOutcome => ({ kind: "deleted" });
export const templateDeleteRefused = (message: string): DeleteTemplateOutcome =>
  ({ kind: "refused", message });
export const templateDeleteUnconfirmed = (message: string): DeleteTemplateOutcome =>
  ({ kind: "unconfirmed", message });

/** A returned value is only an outcome if it really is one. The screen receives `unknown` from an
 *  action whose types it cannot import across the server boundary, so this is what stops a stray
 *  string, a null, or a half-shaped object from being read as "the template is gone". A refusal
 *  with no `message` is rejected for the same reason: it would render as an empty red box. */
export function isDeleteTemplateOutcome(value: unknown): value is DeleteTemplateOutcome {
  if (!value || typeof value !== "object") return false;
  const v = value as { kind?: unknown; message?: unknown };
  if (v.kind === "deleted") return true;
  if (v.kind === "refused" || v.kind === "unconfirmed") return typeof v.message === "string";
  return false;
}

/* ─────────────────────────────────────────────────────────────────────────────
   THE SENTENCES. Each says WHAT HAPPENED, whether anything was deleted, and the one next move.
   None of them names a table, a column, a constraint, a policy, an error code or a framework.
   ────────────────────────────────────────────────────────────────────────── */

/** `actionContext` refuses deterministically and the table is never reached, so "nothing was
 *  deleted" is provable rather than assumed. It does NOT guess which of its reasons fired —
 *  "not signed in", "no profile" and "no office assigned" have the same two next moves. */
export const TEMPLATE_NOT_PERMITTED =
  "KARVEN could not confirm your account, so nothing was deleted. Sign in again — if it keeps "
  + "happening, ask your administrator.";

/** THE EVERYDAY ONE — 0049's `quotation.template_id` reference, refusing a delete that would
 *  orphan a quotation's origin.
 *
 *  It says WHY, because "could not delete" with no reason on the template an operator uses most is
 *  what generates the support call. It does NOT name the quotation: the foreign key is enforced by
 *  the database, which sees rows across every office, so a blocking quotation may be one this
 *  operator is not allowed to know exists. Naming a count would leak that; naming none does not.
 *
 *  The next move is honest rather than convenient. KARVEN has no archive flag on a template and no
 *  screen that lists "quotations built from this template", so any instruction to go and clear
 *  them would send an operator hunting for a control that does not exist — the mistake PR #142's
 *  impossible "set it to Won" made, and the one PFR-FD1's sentence rule exists to prevent. */
export const TEMPLATE_IN_USE =
  "This template has already been used to build at least one quotation, so KARVEN keeps it — "
  + "deleting it would cut those quotations off from where they came from. Nothing was deleted. "
  + "If it really must go, ask your administrator.";

/** THE STALE TAB. Zero rows back from a SUCCESSFUL delete: the row is gone, or RLS hides it. One
 *  sentence covers both on purpose, so a probe cannot learn which — and either way the honest
 *  instruction is the same one. This is also the pin against a FALSE SUCCESS: zero rows deleted
 *  must never be reported as a deletion. */
export const TEMPLATE_ALREADY_GONE =
  "This template was already deleted, or it is not yours to delete. Nothing was deleted now — "
  + "refresh the list to see what is there.";

/** The database ANSWERED with something this module has no sentence for. Safe to say nothing was
 *  deleted, because a Postgres SQLSTATE or a PostgREST code is proof the statement was processed
 *  and rejected. */
export const TEMPLATE_DELETE_REFUSED =
  "KARVEN could not delete this template, and nothing was deleted. Refresh the list and try "
  + "again, or ask your administrator.";

/** No answer came back. The one sentence here that must NOT claim an outcome. A delete is
 *  idempotent in the database — a second press cannot remove two templates — but it is NOT
 *  idempotent in an operator's head, and telling them "nothing was deleted" when the row may
 *  already be gone is how a screen loses their trust for good. */
export const TEMPLATE_DELETE_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether this template was deleted. Refresh the "
  + "list and look before you try again.";

/** The browser's own last resort, for a request that never reached — or never left — the server.
 *  It exists so the screen has something honest to print WITHOUT reading `.message` off anything,
 *  which is exactly where the raw database text and the framework digest both came from. */
export const TEMPLATE_DELETE_ACTION_UNCONFIRMED =
  "KARVEN did not get an answer from the server, so it cannot tell whether this template was "
  + "deleted. Refresh the list and look before you try again.";

/** Every sentence this module can put in front of an operator. Exported so the ban on database and
 *  framework text is executed over ALL of them, not over whichever ones a test remembered. */
export const DELETE_TEMPLATE_SENTENCES: readonly string[] = Object.freeze([
  TEMPLATE_NOT_PERMITTED, TEMPLATE_IN_USE, TEMPLATE_ALREADY_GONE, TEMPLATE_DELETE_REFUSED,
  TEMPLATE_DELETE_UNCONFIRMED, TEMPLATE_DELETE_ACTION_UNCONFIRMED,
]);

/* ─────────────────────────────────────────────────────────────────────────────
   THE CLASSIFIER — the only place a database answer becomes one of the sentences above.
   ────────────────────────────────────────────────────────────────────────── */

/** PostgreSQL's SQLSTATE for `foreign_key_violation`. Matched as a CODE and never as prose: the
 *  message that carries this code names the constraint and the table, which is precisely the text
 *  this slice exists to keep off the screen.
 *
 *  On a delete from `program_template` there is exactly one reference that can raise it —
 *  `quotation.template_id` from 0049, the only one declared without `on delete cascade`. A test
 *  reads that migration and asserts both halves of that claim, so a future migration that adds a
 *  second non-cascading reference fails the build here instead of quietly making TEMPLATE_IN_USE
 *  say something untrue. */
export const FK_VIOLATION_CODE = "23503";

/** A failed DELETE, classified. `databaseAnswered` is the same rule PR #142..#146 use and it is
 *  imported rather than restated: a Postgres SQLSTATE or a PostgREST code is proof the server
 *  processed the statement and decided, and its absence is proof of nothing.
 *
 *  The error object is read for its CODE and never for its MESSAGE. That is not a style choice —
 *  `error.message` is the exact door the raw PostgREST text walked through on this screen. */
export function deleteTemplateFailure(
  err: { code?: string | null } | null | undefined,
): DeleteTemplateOutcome {
  const code = typeof err?.code === "string" ? err.code.trim() : "";
  if (code === FK_VIOLATION_CODE) return templateDeleteRefused(TEMPLATE_IN_USE);
  return databaseAnswered(code)
    ? templateDeleteRefused(TEMPLATE_DELETE_REFUSED)
    : templateDeleteUnconfirmed(TEMPLATE_DELETE_UNCONFIRMED);
}

/* ─────────────────────────────────────────────────────────────────────────────
   WHAT THE SCREEN SHOWS AND DOES. One reaction, computed here, executed in tests.
   ────────────────────────────────────────────────────────────────────────── */

/** THE tone mapping, total over the union. A `default` branch is deliberately absent: a fourth
 *  kind must fail to compile here rather than silently render as a success. Kind for kind this is
 *  the same mapping the four sibling modules use, and a test asserts all five agree. */
export function deleteTemplateTone(outcome: DeleteTemplateOutcome): ScreenTone {
  switch (outcome.kind) {
    case "deleted": return "ok";
    case "refused": return "err";
    case "unconfirmed": return "warn";
  }
}

/** The whole of the screen's decision after a delete, as data. It never inspects an Error and
 *  never reads `.message` off anything.
 *
 *  `done` is TRUE only for a real, recognised `deleted`. Anything else — a refusal, a lost answer,
 *  or a shape this module does not recognise at all — leaves the row on the screen with a
 *  sentence beside it. That last case is not hypothetical: the action this replaced resolved with
 *  `undefined` on success, so a stale bundle handing one back must NOT be read as a deletion. */
export function deleteTemplateReaction(result: unknown): {
  done: boolean; message: string; tone: ScreenTone;
} {
  if (!isDeleteTemplateOutcome(result))
    return { done: false, message: TEMPLATE_DELETE_ACTION_UNCONFIRMED, tone: "warn" };
  if (result.kind === "deleted") return { done: true, message: "", tone: "ok" };
  return { done: false, message: result.message, tone: deleteTemplateTone(result) };
}
