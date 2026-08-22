// PFR-E1-D — WHAT `Draft from quotation` ACTUALLY DECIDED, AND THE ONE SENTENCE FOR EACH ANSWER.
//
// THE AMBIGUITY. `createDefaultCostLines` returned a bare count and returned 0 for two completely
// different decisions: "this reservation already has cost lines, so I seeded nothing" and "the
// frozen quotation snapshot has no stays and no service lines, so there was nothing to build".
// The client could only test truthiness, so BOTH printed "Cost lines already exist on this
// reservation." An operator drafting from an empty snapshot was told the sheet was already
// populated, looked at an empty Supplier cost lines table, and concluded the screen had lost their
// money. Nothing was ever written wrongly — the ambiguity is in the REPORT, and only the server can
// resolve it, because only the server knows which branch it took.
//
// This is the cost-sheet twin of lib/reservation/draftHoldsResult.ts (PR #134). Same disease, same
// cure; PFR-E1-C deliberately left this one alone and registered it as its own ticket, which is
// this one.
//
// THREE ANSWERS, and they are genuinely three, not two and a shrug:
//   seeded                  — rows were inserted. `count` is how many, and it is always >= 1.
//   already_has_cost_lines  — the idempotency guard fired. Nothing was written, and that is right.
//   no_cost_lines_to_draft  — the snapshot held no stays and no service lines, so there was
//                             nothing to cost. NOT the same statement as "they already exist".
//
// WHY A DISCRIMINATED UNION AND NOT A SECOND BOOLEAN. Two flags allow four states, two of which are
// nonsense ("seeded AND already had cost lines"). A union makes the impossible ones unrepresentable,
// and `kind` is what the client switches on — never a count, never a truthiness test.
//
// WHERE THIS DELIBERATELY DIVERGES FROM THE HOLDS TWIN. draftHoldsResult also returns a TONE, and
// paints `already_has_holds` amber. This module returns no tone, on purpose. On the cost screen
// amber already has a fixed, load-bearing meaning set by `wrapMoney`: "the save may have completed,
// we do not know, go and look". `already_has_cost_lines` is the opposite of that — the server knows
// exactly what happened and knows nothing was written. Painting it amber would tell an operator to
// go and verify an outcome that is certain, on the one screen where a false maybe is what produces
// duplicate cost lines. All three answers therefore keep the neutral tone the drafter has today.
//
// WHY THE TABLE-VERIFY TAIL IS PASSED IN. That sentence is owned by the reservation screen and is
// printed under every cost mutation; copying it here would be a second source for operator copy.
// It is passed as an argument instead, so this module keeps the one decision that IS its own — on
// which answers the tail even makes sense. It does not make sense on `no_cost_lines_to_draft`:
// there is nothing for the table to show, so telling someone to watch it for a row that was never
// built is noise on a money screen.
//
// PURE. No React, no imports, no I/O. The server builds these values; the client reads them.

/** The decisions `createDefaultCostLines` can reach without throwing.
 *
 *  A-008 COST-01 — a FOURTH was added, and it is the last A-008 conversion in the app. Three of
 *  this action's failures were reported by THROWING a `refuse()`-marked sentence: the sign-in
 *  refusal, the reservation read that runs before any write, and the idempotency probe that also
 *  runs before any write. A marker rides inside a thrown message, and a production build replaces
 *  a thrown server-action message with generic page text plus a digest — marker and all. So all
 *  three arrived as AMBER: "the draft may have completed, go and look", said over paths that had
 *  written nothing and, in the probe's case, over the fail-closed guard whose entire purpose is
 *  to prove nothing was written.
 *
 *  It is a fourth KIND rather than a parallel contract because the two callers already switch on
 *  `kind`, and because the answer genuinely belongs in the same vocabulary: it is one more thing
 *  the drafter can decide. */
export type DraftCostLinesResult =
  /** `count` rows were written. `skipped` is how many candidates the top-up rule dropped because
   *  their category was already on the reservation — a DECIDED outcome, not a failure, and one the
   *  count alone hid completely (Revisor MINOR-3, PR #141). */
  | { kind: "seeded"; count: number; skipped: number }
  | { kind: "already_has_cost_lines" }
  | { kind: "no_cost_lines_to_draft" }
  /** The server DECIDED against drafting and nothing was written — a sign-in refusal, a read that
   *  failed before any write, a database that said no with a code. `message` is authored by
   *  lib/reservation/costWriteOutcome, which has already put it through `safeDatabaseMessage`, so
   *  no driver text can arrive here. UNLIKE the other three this one is RED, and the screen paints
   *  it by re-throwing it in the BROWSER, where a marker still survives.
   *
   *  A LOST answer is deliberately NOT modelled here. It is thrown, unmarked, because "we do not
   *  know" is not a decision — and on this screen amber already means exactly that. */
  | { kind: "refused"; message: string };

export type DraftCostLinesKind = DraftCostLinesResult["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mapping is total. */
export const DRAFT_COST_LINES_KINDS: readonly DraftCostLinesKind[] =
  Object.freeze(["seeded", "already_has_cost_lines", "no_cost_lines_to_draft", "refused"] as const);

/** UNCHANGED WORDING (the success path this screen has printed since the drafter existed). The
 *  count is the point: it is what the operator counts against the Supplier cost lines table. */
export function draftCostLinesSeededText(count: number, skipped: number): string {
  const drafted = `Drafted ${count} cost line(s) from the quotation.`;
  return skipped > 0 ? `${drafted} ${draftCostLinesSkippedText(skipped)}` : drafted;
}

/** REVISOR MINOR-3 (PR #141). The top-up rule drops a candidate whose CATEGORY already has rows on
 *  this reservation, and until now it did so silently: the operator read "Drafted 3 cost line(s)"
 *  and had no way to tell that four restaurant lines from the same quotation were never written.
 *  Those two situations need different next moves — go and add the missing service by hand, versus
 *  nothing to do — so the answer has to name the difference.
 *
 *  DELIBERATELY NEUTRAL, and appended to the success sentence rather than given a tone of its own.
 *  On this screen amber means "the save may or may not have completed, go and look" (`wrapMoney`),
 *  and skipped-by-rule is the opposite of that: the server knows exactly what it did and knows the
 *  rows it skipped are already there. Painting it as a warning would send an operator to verify a
 *  certainty on the one screen where a false maybe produces duplicate cost lines. It names the
 *  RULE, not a fault, because nothing went wrong. */
export function draftCostLinesSkippedText(skipped: number): string {
  return `${skipped} line(s) were skipped because their category already has rows.`;
}

/** NEW. Neutral, not a refusal: nothing failed and nothing was written, which is the right outcome
 *  for a second press. It replaces the old sentence that also fired for the empty-snapshot case. */
export const DRAFT_COST_LINES_ALREADY =
  "This reservation already has cost lines, so nothing was drafted.";

/** NEW, and the whole reason for this slice. It names the SOURCE, because that is where the
 *  operator has to go to fix it, and it offers the one remedy available on this screen. */
export const DRAFT_COST_LINES_NONE_TO_DRAFT =
  "Nothing to draft — the quotation this booking was built from has no hotel stays and no service "
  + "lines to cost. Add the cost lines by hand below.";

/** THE mapping, total over the union. A `default` branch is deliberately absent: adding a fourth
 *  kind must fail to compile here rather than fall through to a wrong sentence at runtime.
 *
 *  `tableVerify` is the screen's own "watch the table above" sentence. It is appended only to the
 *  two answers where a row can actually appear — see the header for why `no_cost_lines_to_draft`
 *  does not get it. */
export function draftCostLinesMessage(result: DraftCostLinesResult, tableVerify: string): string {
  switch (result.kind) {
    case "seeded": return `${draftCostLinesSeededText(result.count, result.skipped)} ${tableVerify}`;
    case "already_has_cost_lines": return `${DRAFT_COST_LINES_ALREADY} ${tableVerify}`;
    case "no_cost_lines_to_draft": return DRAFT_COST_LINES_NONE_TO_DRAFT;
    // A-008 COST-01. No `tableVerify`: nothing was written, so telling an operator to watch the
    // table for a row that does not exist is the same noise `no_cost_lines_to_draft` avoids. The
    // sentence arrives already authored and already sanitised (costWriteOutcome); the FALLBACK is
    // the floor for a shape that carries no usable one, and it says the two things that matter —
    // nothing was drafted, and the sheet can still be filled by hand.
    case "refused": return draftCostLinesRefusedText(result.message);
  }
}

/** A-008 COST-01 — the floor under a refusal whose sentence is missing or blank. This module has
 *  no imports by design, so it cannot sanitise; it does not need to, because every `refused` this
 *  app produces is authored in lib/reservation/costWriteOutcome, which routes the database's own
 *  words through `safeDatabaseMessage` before they get here. What this guards is the empty case. */
export const DRAFT_COST_LINES_REFUSED_FALLBACK =
  "Nothing was drafted — KARVEN could not draft the cost lines for this reservation. "
  + "Add the cost lines by hand below, or ask your administrator.";

export function draftCostLinesRefusedText(message: unknown): string {
  const text = typeof message === "string" ? message.trim() : "";
  return text ? text : DRAFT_COST_LINES_REFUSED_FALLBACK;
}

/** A-008 COST-01 — TOTAL GUARD. An action that stops answering, or answers with a shape this
 *  module does not recognise, must NOT be read as any of the four decisions: on a money screen the
 *  cheap mistake is amber ("go and look"), and the expensive one is a confident sentence about
 *  rows that may or may not exist. The client asks this before it reads `kind` at all. */
export function isDraftCostLinesResult(value: unknown): value is DraftCostLinesResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const kind = (value as { kind?: unknown }).kind;
  if (typeof kind !== "string" || !(DRAFT_COST_LINES_KINDS as readonly string[]).includes(kind)) return false;
  if (kind === "refused") {
    const m = (value as { message?: unknown }).message;
    return typeof m === "string" && m.trim().length > 0;
  }
  if (kind !== "seeded") return true;
  const { count, skipped } = value as { count?: unknown; skipped?: unknown };
  return Number.isInteger(count) && (count as number) >= 1
    && Number.isInteger(skipped) && (skipped as number) >= 0;
}

/** How many rows this answer put on the record. Only `seeded` ever did. */
export function draftCostLinesSeededCount(result: DraftCostLinesResult): number {
  return result.kind === "seeded" ? result.count : 0;
}

/** How many candidates this answer dropped by the top-up rule. `already_has_cost_lines` reports 0
 *  deliberately: it dropped everything, and it says so in its own sentence — reporting a number
 *  there would put two different counts of the same event in front of one operator. */
export function draftCostLinesSkippedCount(result: DraftCostLinesResult): number {
  return result.kind === "seeded" ? result.skipped : 0;
}
