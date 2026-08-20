// PFR-E1-C — WHAT `Draft from booking` ACTUALLY DECIDED, AND THE ONE SENTENCE FOR EACH ANSWER.
//
// THE AMBIGUITY. `createDefaultHolds` returned a bare count, and returned 0 for two completely
// different decisions: "this reservation already has holds, so I seeded nothing" and "the booking
// snapshot names no hotel, so there was nothing to seed". The client could only test truthiness, so
// both printed "Nothing to draft — the booking does not name a hotel yet." On a retry after a
// reload, or against a stale payload, an operator was told their booking has no hotels while the
// hotels sat in the table in front of them. Nothing was written wrongly — the ambiguity is in the
// REPORT, and only the server can resolve it, because only the server knows which branch it took.
//
// THREE ANSWERS, and they are genuinely three, not two and a shrug:
//   seeded            — rows were inserted. `count` is how many, and it is always ≥ 1.
//   already_has_holds — the idempotency guard fired. Nothing was written, and that is correct.
//   no_hotel          — the snapshot has no hotel STAY to draft, so there was nothing to build.
//                       MANUAL-HOTEL-HOLD-01 narrowed what reaches this: a Manual stay whose name
//                       has not been typed yet is still a hotel slot and is now drafted, so this
//                       answer means the booking has no hotel slot at all — not merely no name.
//
// WHY A DISCRIMINATED UNION AND NOT A SECOND BOOLEAN. Two flags allow four states, two of which are
// nonsense ("seeded AND already had holds"). A union makes the impossible ones unrepresentable, and
// `kind` is what the client switches on — never a count, never a truthiness test.
//
// WHY THE COPY LIVES HERE. The sentence for each answer is part of the answer. Keeping it beside
// the union is what stops a fourth caller inventing a fourth wording, and it lets the mapping be
// EXECUTED in tests rather than string-matched in a component that cannot be imported.
//
// PURE. No React, no imports, no I/O. The server builds these values; the client reads them.

/** The three decisions `createDefaultHolds` can reach without throwing. */
export type DraftHoldsResult =
  | { kind: "seeded"; count: number }
  | { kind: "already_has_holds" }
  | { kind: "no_hotel" };

export type DraftHoldsKind = DraftHoldsResult["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mapping is total. */
export const DRAFT_HOLDS_KINDS: readonly DraftHoldsKind[] =
  Object.freeze(["seeded", "already_has_holds", "no_hotel"] as const);

/** UNCHANGED WORDING (PR #133 and earlier). The rows are a checklist of hotels to go and ask
 *  about, not held space, and that has to be said in the same breath as the count. */
export function draftHoldsSeededText(count: number): string {
  return `Drafted ${count} hold line(s) from the booking — each one still shows 0 rooms and is Waiting. `
    + `Enter the rooms, then confirm with the hotel.`;
}

/** UNCHANGED WORDING. Now reachable ONLY for the real no-hotel case, which is the whole slice. */
export const DRAFT_HOLDS_NO_HOTEL =
  "Nothing to draft — the booking does not name a hotel yet. Add a hold by hand below.";

/** NEW. Neutral, not a refusal: nothing failed and nothing was written, which is the right outcome.
 *  It names the state, says why nothing happened, and gives the one remedy for the case that
 *  produced this ticket — holds that exist but are not on screen yet. */
export const DRAFT_HOLDS_ALREADY =
  "This reservation already has hotel holds, so nothing was drafted. Reload the page if they are not visible.";

/** The tone the message box should wear. `already_has_holds` is amber for the same reason PR #133's
 *  pending sentence is: it is a "look at this", not a success and not a refusal. */
export type DraftHoldsTone = "success" | "notice";

/** THE mapping, total over the union. A `default` branch is deliberately absent: adding a fourth
 *  kind must fail to compile here rather than fall through to a wrong sentence at runtime. */
export function draftHoldsMessage(result: DraftHoldsResult): { text: string; tone: DraftHoldsTone } {
  switch (result.kind) {
    case "seeded": return { text: draftHoldsSeededText(result.count), tone: "success" };
    case "already_has_holds": return { text: DRAFT_HOLDS_ALREADY, tone: "notice" };
    case "no_hotel": return { text: DRAFT_HOLDS_NO_HOTEL, tone: "success" };
  }
}

/** How many rows this answer put on the record. Only `seeded` ever did — this is what PR #133's
 *  pending state must be fed, so that "already has holds" can never light it up. */
export function draftHoldsSeededCount(result: DraftHoldsResult): number {
  return result.kind === "seeded" ? result.count : 0;
}
