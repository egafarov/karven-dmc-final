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

/** The three decisions `createDefaultCostLines` can reach without throwing. */
export type DraftCostLinesResult =
  | { kind: "seeded"; count: number }
  | { kind: "already_has_cost_lines" }
  | { kind: "no_cost_lines_to_draft" };

export type DraftCostLinesKind = DraftCostLinesResult["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mapping is total. */
export const DRAFT_COST_LINES_KINDS: readonly DraftCostLinesKind[] =
  Object.freeze(["seeded", "already_has_cost_lines", "no_cost_lines_to_draft"] as const);

/** UNCHANGED WORDING (the success path this screen has printed since the drafter existed). The
 *  count is the point: it is what the operator counts against the Supplier cost lines table. */
export function draftCostLinesSeededText(count: number): string {
  return `Drafted ${count} cost line(s) from the quotation.`;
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
    case "seeded": return `${draftCostLinesSeededText(result.count)} ${tableVerify}`;
    case "already_has_cost_lines": return `${DRAFT_COST_LINES_ALREADY} ${tableVerify}`;
    case "no_cost_lines_to_draft": return DRAFT_COST_LINES_NONE_TO_DRAFT;
  }
}

/** How many rows this answer put on the record. Only `seeded` ever did. */
export function draftCostLinesSeededCount(result: DraftCostLinesResult): number {
  return result.kind === "seeded" ? result.count : 0;
}
