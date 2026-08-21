// A-008 QUOTE-02 — what saving or recalculating a program TEMPLATE decided, and the sentence for it.
//
// THE LAST TWO A-008 THROWS IN `app/quote/actions.ts`. PR #168 converted the two quotation SAVE
// paths and deliberately left these behind: different screen, different tables, their own amber
// sentence, and one case the quotation paths do not have at all. This is that slice.
//
// THE DEFECT, for the fourth time. A sentence THROWN from a server action is replaced by Next in a
// production build with generic page text plus a `digest`, so `refuse()`'s `KARVEN_REFUSED:` marker
// never survives, `classifySaveError` finds nothing, and the builder paints AMBER — "the template
// may already exist, open Templates and check before pressing Save again" — over a blank name, over
// a template that is not yours, over a session that had already expired. None of those wrote
// anything, and every one of them could have said so.
//
// THE DATABASE HAS NOTHING TO SAY HERE, AND THE DERIVATION IS SHORTER THAN ANYWHERE ELSE.
// PR #167 established that a SQLSTATE allow-list must be re-derived per path; PR #168 re-derived it
// for `quotation` and found only SCREAMING_SNAKE tokens under a code that also means "RLS said no".
// Re-derived for `program_template` and `program_template_version` the answer is starker still:
//
//   · NEITHER TABLE HAS A SINGLE TRIGGER. Not an audit trigger, not a guard, not a stamper.
//   · Between them they carry exactly one CHECK — `market in ('group','individual')` (0023) —
//     whose violation message is PostgreSQL's own lowercase constraint text.
//   · Their RLS policies (0023 `program_template_write`, 0049 `ptv_write`) refuse with 42501 and
//     PostgreSQL's own row-level-security sentence.
//
// So there is no KARVEN-authored prose on this path AT ALL — nothing to allow-list, and nothing a
// shape gate could usefully admit. Every database message here is raw server text, and every one of
// them is neutralised.
//
// WHY `SaveResult` AND NOT THE `{ kind }` UNION OF `deleteTemplateOutcome` NEXT DOOR. That module
// serves the TEMPLATES screen; these two actions serve the QUOTE BUILDER, whose sibling handler
// `onSave` has spoken `SaveResult` since PR #168. Two different result shapes in two adjacent
// handlers of one component is precisely the drift this project keeps warning about, and
// `recalcTemplate` must carry a payload — the new version number — which the delete union has no
// arm for. The five-sibling generalisation those headers keep promising is still real debt; it is
// not paid inside a ticket whose scope is two actions.
//
// PURE: no React, no DB, no server runtime. Relative imports, because the tests import it directly
// and the `@/` alias does not resolve under vitest.
import { isDatabaseInternalMessage, DB_REFUSAL_TEXT } from "../ui/saveOutcome";
import { type SaveResult, deny } from "../ui/saveResult";
import { databaseAnswered } from "../quote/convertOutcome";

/** A refusal, narrowed out of the shared result so the helpers below can be typed honestly — the
 *  SAME shape `saveResult.ts` defines, narrowed rather than redefined, so it is assignable to
 *  `SaveResult<T>` for any T and both actions can simply return it. */
export type TemplateSaveRefusal = Extract<SaveResult<unknown>, { ok: false }>;

/** The shape a driver hands back. Structural: postgrest-js returns an object, not an Error. */
export interface DriverError { message?: string | null; code?: string | null }

/* ── THE AUTHORED SENTENCES ───────────────────────────────────────────────────────────────────
 * The first two are carried over WORD FOR WORD; this slice changes how they travel, not what they
 * say. The rest are new, and each replaces text that was never authored — a sanitised driver
 * message, or nothing at all. */

/** Verbatim. The screen's only client-side-checkable rule. */
export const TEMPLATE_NAME_REQUIRED = "Template name is required.";

/** Verbatim. Zero rows back from a SUCCESSFUL update: the template is gone, or RLS hides it. One
 *  sentence covers both deliberately, so a probe cannot learn which — and the next move is the
 *  same either way. This is also the pin against a FALSE SUCCESS: zero rows updated must never be
 *  reported as a recalculation. */
export const TEMPLATE_NOT_FOUND_OR_PERMITTED = "Template not found or not permitted.";

/** NEW. `recalcTemplate` reads the template row before it writes anything, and that read used to
 *  report itself with `refuse(safeDatabaseMessage(e0.message))` — a sanitised PostgREST sentence,
 *  which is not an authored sentence, only one that had been checked for the worst words. A read
 *  that runs before any update can promise plainly that nothing changed, so it does. */
export const TEMPLATE_SOURCE_UNREADABLE =
  "KARVEN could not open this template, so nothing was changed. Reload the template and try again — if it keeps happening, ask your administrator about your access to it.";

/** The database ANSWERED and refused. Nothing was written, and saying so is safe because it told
 *  us. Deliberately the app-wide neutral sentence rather than a new one: see the header — nothing
 *  either table can say is fit to show an operator, so one wording covers every coded refusal and
 *  no branch can leak a variant. */
export const TEMPLATE_SAVE_REFUSED = DB_REFUSAL_TEXT;

/** The sentence for the LOST-ANSWER throw. Deliberately NOT `DB_REFUSAL_TEXT`, which opens with
 *  "Nothing was written." — the one claim that is false precisely here. The builder substitutes its
 *  own amber sentence and never prints this; the Error OBJECT must still not carry a false claim,
 *  because `program_template` has NO unique constraint of any kind (0023 — name is a plain `text
 *  not null`), so a second press makes a second template, and on the recalc path a second version. */
export const TEMPLATE_SAVE_LOST_ANSWER =
  "KARVEN did not get an answer from the database. This template may or may not have been saved — open Templates in another tab and check before pressing Save again, because pressing twice can create two.";

/** THE ONE CASE THE QUOTATION PATHS DO NOT HAVE, and the reason this slice was held back.
 *
 *  `recalcTemplate` writes TWICE: it updates `program_template` (new snapshot, bumped version) and
 *  then appends the matching row to `program_template_version`. By the time the second write can
 *  fail, THE RECALCULATION IS ALREADY ON THE RECORD. Reporting that as a refusal would be a lie in
 *  the most expensive direction — the operator would recalculate again, and get a THIRD version.
 *
 *  So this is never classified by code. A SQLSTATE here would prove only that the history row
 *  failed, not that the template did; no SQLSTATE proves nothing at all. Both leave the same two
 *  facts — the template moved, the lineage may be short one row — and the same next move. It is
 *  thrown UNMARKED, which the builder reads as amber, which is exactly what it read before this
 *  slice. What changed is only that the Error no longer carries the driver's sentence. */
export const TEMPLATE_HISTORY_UNCONFIRMED =
  "The template was recalculated, but KARVEN did not get an answer when saving the new version to its history. Open Templates and check the version list before recalculating again — recalculating twice adds another version.";

/** When `actionContext` refuses but says nothing an operator can use. */
export const TEMPLATE_CONTEXT_REFUSED_FALLBACK =
  "KARVEN could not confirm who you are signed in as. Sign in again and reopen the quotation builder.";

/** Every sentence this module can put in front of an operator. Exported so the ban on database and
 *  framework text is executed over ALL of them, not over whichever ones a test remembered. */
export const TEMPLATE_SAVE_MESSAGES: readonly string[] = Object.freeze([
  TEMPLATE_NAME_REQUIRED, TEMPLATE_NOT_FOUND_OR_PERMITTED, TEMPLATE_SOURCE_UNREADABLE,
  TEMPLATE_SAVE_REFUSED, TEMPLATE_SAVE_LOST_ANSWER, TEMPLATE_HISTORY_UNCONFIRMED,
  TEMPLATE_CONTEXT_REFUSED_FALLBACK,
]);

/* ── THE JUDGEMENTS ───────────────────────────────────────────────────────────────────────── */

/** What an operator is told when the DATABASE is the one refusing.
 *
 *  TOTAL, and constant by derivation rather than by laziness: see the header. Neither template
 *  table has a trigger, so nothing KARVEN wrote can arrive here — only PostgreSQL's own constraint
 *  and row-level-security text. The error is READ and nothing in it is admitted, written this way
 *  rather than as a bare constant so that a future reader who wants to let some message through
 *  has to change a function the tests already point at, instead of quietly reintroducing
 *  `safeDatabaseMessage` at a call site where nobody is looking. */
export function templateDatabaseText(err?: DriverError | null): string {
  void err;
  return TEMPLATE_SAVE_REFUSED;
}

/** Did the database DECIDE, or did we simply never hear back?
 *
 *  `databaseAnswered` is IMPORTED, not restated — the same rule PR #142..#168 use, and the same one
 *  `deleteTemplateOutcome` next door reads. A second copy would eventually disagree with the first
 *  on the screen where the difference costs a duplicate template.
 *
 *  Returns `null` when there is no code, and null is the load-bearing half: it is the caller's
 *  instruction to THROW an unmarked lost-answer error so the builder says amber. */
export function classifyTemplateSaveError(err: DriverError | null | undefined): TemplateSaveRefusal | null {
  return databaseAnswered(err?.code)
    ? deny("WRITE_REFUSED", templateDatabaseText(err))
    : null;
}

/** The one input rule, out of `"use server"` so a test can run it. Unchanged: a name that is
 *  missing or only whitespace is refused, in the same sentence, before anything is read. */
export function checkTemplateName(name: unknown): TemplateSaveRefusal | null {
  return typeof name === "string" && name.trim()
    ? null
    : deny("INVALID_INPUT", TEMPLATE_NAME_REQUIRED);
}

/** `actionContext` refuses deterministically ("Not signed in.", "…no office assigned…") and writes
 *  nothing, so its sentence is a decision and must reach the builder red. Read here on the SERVER,
 *  where the throw crosses no boundary and the words are still intact — and sanitised, so that an
 *  unexpected failure inside the context builder cannot smuggle driver text onto the screen under
 *  the authority of a red refusal. */
export function templateContextRefusalText(err: unknown): string {
  // Only an Error is trusted to carry an authored sentence — `actionContext` throws nothing else.
  // Stringifying whatever turns up would let `0`, `null` or an object become a red refusal that
  // says "0" on the builder.
  if (!(err instanceof Error)) return TEMPLATE_CONTEXT_REFUSED_FALLBACK;
  const text = err.message.trim();
  return !text || isDatabaseInternalMessage(text) ? TEMPLATE_CONTEXT_REFUSED_FALLBACK : text;
}
