// PFR-E1-D — the cost-line drafter's three answers and their sentences, EXECUTED.
//
// The module is pure, so unlike the server action and the client component it can simply be run.
// Everything here is behaviour, not source text; the two ends that cannot be imported are pinned
// in app/reservations/draftCostLinesDiscriminationPfrE1D.test.ts.
import { describe, it, expect } from "vitest";
import {
  DRAFT_COST_LINES_KINDS, DRAFT_COST_LINES_ALREADY, DRAFT_COST_LINES_NONE_TO_DRAFT,
  draftCostLinesMessage, draftCostLinesSeededCount, draftCostLinesSeededText,
  draftCostLinesSkippedText, draftCostLinesSkippedCount,
  type DraftCostLinesResult,
} from "./draftCostLinesResult";

const VERIFY = "TABLE-VERIFY-SENTINEL.";

describe("PFR-E1-D · the union is exactly four answers", () => {
  it("A-008 COST-01 RESTATED — names all FOUR kinds, in reading order", () => {
    // This said three. The fourth is `refused`, and it is the last A-008 conversion in the app:
    // the drafter used to report a sign-in refusal and both fail-closed pre-check failures by
    // THROWING a `refuse()`-marked sentence, which a production build replaces with a digest —
    // so all three arrived as amber "the draft may have completed" over paths that wrote nothing.
    // The claim this test makes is unchanged in kind: the union is closed, and its size is pinned.
    expect(DRAFT_COST_LINES_KINDS)
      .toEqual(["seeded", "already_has_cost_lines", "no_cost_lines_to_draft", "refused"]);
  });
  it("is frozen, so a caller cannot append a fifth at runtime", () => {
    expect(Object.isFrozen(DRAFT_COST_LINES_KINDS)).toBe(true);
  });
  it("the mapping is TOTAL — every kind produces a non-empty sentence", () => {
    const sample: DraftCostLinesResult[] = [
      { kind: "seeded", count: 3, skipped: 0 }, { kind: "already_has_cost_lines" },
      { kind: "no_cost_lines_to_draft" }, { kind: "refused", message: "Not signed in." },
    ];
    expect(sample.map((r) => r.kind).sort()).toEqual([...DRAFT_COST_LINES_KINDS].sort());
    for (const r of sample) {
      const text = draftCostLinesMessage(r, VERIFY);
      expect(text, `${r.kind} must be worded`).toBeTruthy();
      expect(text.trim().length, `${r.kind} must not be blank`).toBeGreaterThan(13);
    }
  });
});

describe("PFR-E1-D · the two silent answers are DIFFERENT sentences", () => {
  // This is the entire defect. Both used to print the already-exists sentence.
  const already = draftCostLinesMessage({ kind: "already_has_cost_lines" }, VERIFY);
  const none = draftCostLinesMessage({ kind: "no_cost_lines_to_draft" }, VERIFY);

  it("an empty snapshot is NEVER told the cost lines already exist", () => {
    expect(none).not.toContain("already");
    expect(none).not.toBe(already);
  });
  it("the empty-snapshot sentence names the SOURCE, which is where the operator must go", () => {
    expect(none).toContain("the quotation this booking was built from");
    expect(none).toContain("no hotel stays and no service lines");
  });
  it("the already-exists sentence says nothing was written, not merely that rows exist", () => {
    expect(already).toContain("already has cost lines");
    expect(already).toContain("nothing was drafted");
  });
  it("neither sentence blames the operator or names a database", () => {
    for (const t of [already, none]) {
      expect(t).not.toMatch(/error|failed|invalid|null|undefined|PGRST|postgres|supabase/i);
    }
  });
});

describe("PFR-E1-D · seeded keeps the wording and the count it always had", () => {
  it("prints the count and the screen's own table-verify tail", () => {
    // REVISOR MINOR-3 RESTATED — the sentence is unchanged when nothing was skipped, which is the
    // ordinary case and the one this pin has always owned. The skipped clause is additive.
    expect(draftCostLinesMessage({ kind: "seeded", count: 7, skipped: 0 }, VERIFY))
      .toBe(`Drafted 7 cost line(s) from the quotation. ${VERIFY}`);
  });
  it("the count is the drafter's, not a constant", () => {
    for (const n of [1, 2, 12, 40]) expect(draftCostLinesSeededText(n, 0)).toBe(`Drafted ${n} cost line(s) from the quotation.`);
  });
});

/* REVISOR MINOR-3 (PR #141) — A SKIPPED CANDIDATE IS AN OUTCOME, NOT AN ABSENCE.
 *
 * The top-up rule drops a candidate whose CATEGORY already has rows on the reservation. It was
 * silent: "Drafted 3 cost line(s)" read identically whether the quotation had three lines to give
 * or seven, four of which were dropped by rule. The operator's next move differs completely
 * between those — go and add the missing service by hand, or nothing at all. */
describe("MINOR-3 · the answer says how many candidates the rule dropped", () => {
  it("names the number and the reason, appended to the count that was written", () => {
    expect(draftCostLinesSeededText(3, 4))
      .toBe("Drafted 3 cost line(s) from the quotation. 4 line(s) were skipped because their category already has rows.");
    expect(draftCostLinesSkippedText(4)).toBe("4 line(s) were skipped because their category already has rows.");
  });

  it("the clause appears ONLY when something was actually skipped", () => {
    for (const s of [0, -1, NaN]) {
      expect(draftCostLinesSeededText(3, s), `skipped=${s}`).toBe("Drafted 3 cost line(s) from the quotation.");
    }
  });

  it("the full message carries both the skipped clause and the screen's table sentence", () => {
    const t = draftCostLinesMessage({ kind: "seeded", count: 2, skipped: 5 }, VERIFY);
    expect(t).toContain("Drafted 2 cost line(s)");
    expect(t).toContain("5 line(s) were skipped");
    expect(t).toContain(VERIFY);
  });

  it("it reads as a RULE, not as a failure — this screen's amber means something else", () => {
    // wrapMoney paints amber for "the save may or may not have completed, go and look". A
    // skipped-by-rule candidate is the opposite: the server knows exactly what it did. Wording it
    // as a fault would send an operator to verify a certainty on the one screen where a false
    // maybe produces duplicate cost lines.
    const t = draftCostLinesSkippedText(4).toLowerCase();
    for (const alarm of ["error", "failed", "could not", "warning", "problem", "unable", "may have"])
      expect(t, `skipped is not a failure: "${alarm}"`).not.toContain(alarm);
    expect(t, "it names the rule that dropped them").toContain("category already has rows");
  });

  it("the skipped count is reported only by `seeded` — the silent answers report zero", () => {
    expect(draftCostLinesSkippedCount({ kind: "seeded", count: 2, skipped: 5 })).toBe(5);
    expect(draftCostLinesSkippedCount({ kind: "seeded", count: 2, skipped: 0 })).toBe(0);
    // already_has_cost_lines dropped EVERYTHING and says so in its own sentence; a number there
    // would put two counts of one event in front of the same operator.
    expect(draftCostLinesSkippedCount({ kind: "already_has_cost_lines" })).toBe(0);
    expect(draftCostLinesSkippedCount({ kind: "no_cost_lines_to_draft" })).toBe(0);
  });
});

describe("PFR-E1-D · the table-verify tail goes only where a row can appear", () => {
  it("seeded and already-exists both point at the table", () => {
    expect(draftCostLinesMessage({ kind: "seeded", count: 1, skipped: 0 }, VERIFY)).toContain(VERIFY);
    expect(draftCostLinesMessage({ kind: "already_has_cost_lines" }, VERIFY)).toContain(VERIFY);
  });
  it("the empty-snapshot answer does NOT — there is no row for the table to show", () => {
    expect(draftCostLinesMessage({ kind: "no_cost_lines_to_draft" }, VERIFY)).not.toContain(VERIFY);
    expect(draftCostLinesMessage({ kind: "no_cost_lines_to_draft" }, VERIFY)).toBe(DRAFT_COST_LINES_NONE_TO_DRAFT);
  });
  it("the tail is the CALLER's sentence — the module never invents its own copy of it", () => {
    const other = "A COMPLETELY DIFFERENT TAIL.";
    expect(draftCostLinesMessage({ kind: "already_has_cost_lines" }, other))
      .toBe(`${DRAFT_COST_LINES_ALREADY} ${other}`);
  });
});

describe("PFR-E1-D · only seeded ever put rows on the record", () => {
  it("reports the real count for seeded", () => {
    expect(draftCostLinesSeededCount({ kind: "seeded", count: 5, skipped: 0 })).toBe(5);
    expect(draftCostLinesSeededCount({ kind: "seeded", count: 5, skipped: 9 }), "skipped rows are not written rows").toBe(5);
  });
  it("reports zero for both silent answers — neither may light up a seeded count", () => {
    expect(draftCostLinesSeededCount({ kind: "already_has_cost_lines" })).toBe(0);
    expect(draftCostLinesSeededCount({ kind: "no_cost_lines_to_draft" })).toBe(0);
  });
});
