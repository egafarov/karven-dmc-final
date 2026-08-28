// A-008 QUOTE-01 — the quotation BUILDER's save vocabulary, and the rule that decides which answer.
//
// WHY THIS FILE EXISTS. The same two reasons as costWriteOutcome / serviceLineWriteOutcome, plus a
// third that is specific to this path and is the reason the design here is stricter, not looser.
//
// 1. TRANSPORT. `saveQuotation` and `saveQuotationVersion` reported every refusal by THROWING a
//    `refuse()`-marked sentence. In a production build Next replaces a thrown server-action message
//    with generic page text plus a `digest`, so the marker never survives, `classifySaveError`
//    finds nothing, and the builder paints AMBER — "the quotation may already be saved, go and
//    check the list" — over a Finance role that was refused before anything was read.
//
// 2. EXECUTABILITY. The rules that decide WHICH refusal lived inside `"use server"`, where a test
//    can only match them as strings. They live here now, and the tests CALL them.
//
// 3. THE DATABASE HAS NOTHING SAYABLE HERE, and this is the finding that shaped the module.
//    PR #167 taught that a SQLSTATE allow-list must be re-derived per path. Re-derived for the
//    `quotation` INSERT, the answer is that there is nothing to allow:
//
//      · 0068 `quotation_tiers_guard`  raises FINANCE_QUOTATION_AUTHORING_FORBIDDEN and
//        FINANCE_QUOTATION_TIERS_FORBIDDEN, both `using errcode = 'insufficient_privilege'` → 42501.
//      · 0080 `assert_partner_binding_visible` raises
//        "PARTNER_BINDING_NOT_VISIBLE: a partner outside your offices cannot be attached to this
//        record", also 42501.
//      · 0032 / 0033 / 0059 stamp columns on this table and raise nothing.
//
//    All three are SCREAMING_SNAKE TOKENS, not operator prose — and 42501 is ALSO the code
//    PostgreSQL uses for a plain row-level-security denial. So on this path the code separates
//    nothing and the message is never sayable. A `{P0001, 23514}` list carried over from the cost
//    sheet or the service lines would have been meaningless here.
//
//    That is not theoretical. `safeDatabaseMessage` passes anything it does not recognise as
//    internals, and "PARTNER_BINDING_NOT_VISIBLE: …" is not in its list — so before this slice an
//    operator could be shown that token verbatim as the reason their quotation would not save.
//
// PURE: no React, no DB, no server runtime. Relative imports because tests import it directly and
// the `@/` alias does not resolve under vitest.
import { isDatabaseInternalMessage, DB_REFUSAL_TEXT } from "../ui/saveOutcome";
import { type SaveResult, deny } from "../ui/saveResult";
import { databaseAnswered } from "./convertOutcome";

/** A refusal, narrowed out of the shared result so the helpers below can be typed honestly. The
 *  SAME shape `saveResult.ts` defines — narrowed, not redefined — so it is assignable to
 *  `SaveResult<T>` for any T and both save actions can simply return it. */
export type QuotationSaveRefusal = Extract<SaveResult<unknown>, { ok: false }>;

/** The shape a driver hands back. Structural on purpose: postgrest-js returns an object, not an
 *  Error, and this module must judge it without importing the driver. */
export interface DriverError { message?: string | null; code?: string | null }

/* ── THE AUTHORED SENTENCES ───────────────────────────────────────────────────────────────────
 * The first four are carried over WORD FOR WORD from actions.ts; this slice changes how they
 * travel, not what they say. The last three are NEW, and each replaces text that was never
 * authored at all — a sanitised driver message, or nothing. */

/** S3 / LEG-010: Finance is read-only for quotation authoring. Verbatim. */
export const QUOTATION_FINANCE_READ_ONLY = "Finance is read-only for quotation authoring.";

/** Verbatim. Said by both save paths for the same condition, deliberately in one wording. */
export const QUOTATION_PARTNER_NOT_FOUND = "Partner not found or not visible.";

/** Verbatim. No cross-office attach. */
export const QUOTATION_PARTNER_OTHER_OFFICE = "That partner belongs to another office.";

/** NEW. `saveQuotationVersion` reads the source quotation before it writes anything, and that read
 *  used to report itself with `refuse(safeDatabaseMessage(e0.message))` — a sanitised PostgREST
 *  sentence, which is not an authored sentence, only one that had been checked for the worst
 *  words. A read that runs before any insert can promise plainly that nothing was saved, so it
 *  does, and it names the one recovery that works. */
export const QUOTATION_SOURCE_UNREADABLE =
  "KARVEN could not open the quotation you are recalculating, so nothing was saved. Reload the quotation and try again.";

/** QUOTEUNPRICED01 ADDENDUM — saving a quotation AS SENT with a hotel night nobody priced.
 *
 *  THE HOLE THIS CLOSES. PR #201 gated the pipeline's Send and the conversion, and both gates
 *  hold. Neither was the only way a quotation reaches status `sent`: the builder's own Status
 *  dropdown offers Sent, and both save actions wrote it — stamping `sent_at` — without ever
 *  asking whether the nights were priced. A gate with a second door is not a gate.
 *
 *  IT REFUSES THE STATUS, NOT THE SAVE, and that distinction is the whole sentence. Saving an
 *  unfinished quotation stays ordinary work, so the wording names the one move that works: put the
 *  status back to Draft and the same Save succeeds with the work intact. Anything vaguer would
 *  read as "your quotation cannot be saved", which is false and is how an operator loses an hour.
 *
 *  It opens with the SAME sentence the pipeline and the conversion use, so somebody who meets this
 *  refusal on three different controls does not have to work out whether they are three different
 *  problems. The three are held identical by an EXECUTED test rather than by a shared constant:
 *  lib/quote/convertOutcome is pinned to a single type-only import so that none of its wording can
 *  be swapped at runtime, and one shared string would have spent that guarantee. The tail is this
 *  path's own — nothing was SAVED, which is a different claim from "changed" or "created". */
export const QUOTATION_UNPRICED_NIGHTS_SAVE =
  "This quotation has unpriced hotel nights. Price every night before sending or converting it. "
  + "Set the status back to Draft to save it as work in progress. Nothing was saved.";

/** The database ANSWERED and refused. Nothing was written, and saying so is safe because it told
 *  us. Deliberately the app-wide neutral sentence rather than a new one: see the header — nothing
 *  the database can say on this path is fit to show an operator, so the same words are used for
 *  every coded refusal and no branch can leak a variant. */
export const QUOTATION_SAVE_REFUSED = DB_REFUSAL_TEXT;

/** The sentence for the LOST-ANSWER throw. Deliberately NOT `DB_REFUSAL_TEXT`, which opens with
 *  "Nothing was written." — the one claim that is false precisely here. The builder substitutes
 *  its own amber sentence and never prints this; the Error OBJECT must still not carry a false
 *  claim, because `quotation` has NO unique constraint of any kind — a second Save makes a second
 *  row, and a second version, which is the duplicate W3-002 documented in production. */
export const QUOTATION_SAVE_LOST_ANSWER =
  "KARVEN did not get an answer from the database. This quotation may or may not have been saved — open Quotations in another tab and check the list before pressing Save again, because pressing twice can create two rows.";

/** When `actionContext` or the sale-range approval refuses but says nothing an operator can use. */
export const QUOTATION_CONTEXT_REFUSED_FALLBACK =
  "KARVEN could not confirm who you are signed in as. Sign in again and reopen the quotation builder.";

/** Every sentence this module can put in front of an operator. */
export const QUOTATION_SAVE_MESSAGES: readonly string[] = [
  QUOTATION_FINANCE_READ_ONLY, QUOTATION_PARTNER_NOT_FOUND, QUOTATION_PARTNER_OTHER_OFFICE,
  QUOTATION_SOURCE_UNREADABLE, QUOTATION_SAVE_REFUSED, QUOTATION_CONTEXT_REFUSED_FALLBACK,
  QUOTATION_UNPRICED_NIGHTS_SAVE,
] as const;

/* ── THE JUDGEMENTS ───────────────────────────────────────────────────────────────────────── */

/** What an operator is told when the DATABASE is the one refusing.
 *
 *  TOTAL, and constant by derivation rather than by laziness: see the header. Every message the
 *  triggers on `quotation` can raise is a SCREAMING_SNAKE token, and the only other thing that
 *  arrives on this path is PostgreSQL's own RLS text. Neither is sayable, so this function admits
 *  nothing at all — it takes the driver error only so that a future reader who wants to admit
 *  something has to change a function that a test is already pointing at, rather than quietly
 *  reintroducing `safeDatabaseMessage` at the call site. */
export function quotationDatabaseText(err?: DriverError | null): string {
  // The error IS read, and nothing in it is admitted — that is the derivation, expressed as code.
  // Written this way rather than as a bare constant so that a future reader who wants to let some
  // message through has to change a function the tests are already pointing at, instead of
  // reintroducing `safeDatabaseMessage` at a call site where nobody is looking.
  void err;
  return QUOTATION_SAVE_REFUSED;
}

/** Did the database DECIDE, or did we simply never hear back?
 *
 *  `databaseAnswered` is IMPORTED, not restated: "is there a SQLSTATE" is one question with one
 *  answer, it is already pure and already executed by `convertOutcome`'s tests, and this very file
 *  is the module conversion reads it from. A second copy would eventually disagree with the first
 *  on the screen where the difference costs a duplicate quotation.
 *
 *  Returns `null` when there is no code — and null is the load-bearing half: it is the caller's
 *  instruction to THROW an unmarked lost-answer error so the builder says amber. */
export function classifyQuotationSaveError(err: DriverError | null | undefined): QuotationSaveRefusal | null {
  return databaseAnswered(err?.code)
    ? deny("WRITE_REFUSED", quotationDatabaseText(err))
    : null;
}

/** The Finance gate, out of `"use server"` so a test can run it over every role.
 *  The RULE is untouched — `finance` and only `finance` is refused, in the same sentence. */
export function checkQuotationAuthor(role: unknown): QuotationSaveRefusal | null {
  return role === "finance"
    ? deny("NOT_PERMITTED", QUOTATION_FINANCE_READ_ONLY)
    : null;
}

/** `actionContext` and `assertCanApproveSaleRanges` refuse deterministically and write nothing, so
 *  their sentences are DECISIONS and must reach the builder red. Read here on the SERVER, where
 *  the throw crosses no boundary and the words are still intact — and sanitised, so an unexpected
 *  failure inside either cannot smuggle driver text onto the screen under the authority of a red
 *  refusal.
 *
 *  Marking them at their own definitions was never an option and still is not: both are shared by
 *  every screen in the app, most of which print `e.message` raw. Handling them at THIS call site
 *  is what keeps the blast radius to the two save paths this slice owns. */
export function quotationContextRefusalText(err: unknown): string {
  // Only an Error is trusted to carry an authored sentence — neither helper throws anything else.
  // Stringifying whatever turns up would let `0`, `null` or an object become a red refusal that
  // says "0" on the builder.
  if (!(err instanceof Error)) return QUOTATION_CONTEXT_REFUSED_FALLBACK;
  const text = err.message.trim();
  return !text || isDatabaseInternalMessage(text) ? QUOTATION_CONTEXT_REFUSED_FALLBACK : text;
}
