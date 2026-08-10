// PFR-E1-D — the cost-line drafter's three answers and their sentences, EXECUTED.
//
// The module is pure, so unlike the server action and the client component it can simply be run.
// Everything here is behaviour, not source text; the two ends that cannot be imported are pinned
// in app/reservations/draftCostLinesDiscriminationPfrE1D.test.ts.
import { describe, it, expect } from "vitest";
import {
  DRAFT_COST_LINES_KINDS, DRAFT_COST_LINES_ALREADY, DRAFT_COST_LINES_NONE_TO_DRAFT,
  draftCostLinesMessage, draftCostLinesSeededCount, draftCostLinesSeededText,
  type DraftCostLinesResult,
} from "./draftCostLinesResult";

const VERIFY = "TABLE-VERIFY-SENTINEL.";

describe("PFR-E1-D · the union is exactly three answers", () => {
  it("names all three kinds, in reading order", () => {
    expect(DRAFT_COST_LINES_KINDS).toEqual(["seeded", "already_has_cost_lines", "no_cost_lines_to_draft"]);
  });
  it("is frozen, so a caller cannot append a fourth at runtime", () => {
    expect(Object.isFrozen(DRAFT_COST_LINES_KINDS)).toBe(true);
  });
  it("the mapping is TOTAL — every kind produces a non-empty sentence", () => {
    const sample: DraftCostLinesResult[] = [
      { kind: "seeded", count: 3 }, { kind: "already_has_cost_lines" }, { kind: "no_cost_lines_to_draft" },
    ];
    expect(sample.map((r) => r.kind).sort()).toEqual([...DRAFT_COST_LINES_KINDS].sort());
    for (const r of sample) {
      const text = draftCostLinesMessage(r, VERIFY);
      expect(text, `${r.kind} must be worded`).toBeTruthy();
      expect(text.trim().length, `${r.kind} must not be blank`).toBeGreaterThan(20);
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
    expect(draftCostLinesMessage({ kind: "seeded", count: 7 }, VERIFY))
      .toBe(`Drafted 7 cost line(s) from the quotation. ${VERIFY}`);
  });
  it("the count is the drafter's, not a constant", () => {
    for (const n of [1, 2, 12, 40]) expect(draftCostLinesSeededText(n)).toBe(`Drafted ${n} cost line(s) from the quotation.`);
  });
});

describe("PFR-E1-D · the table-verify tail goes only where a row can appear", () => {
  it("seeded and already-exists both point at the table", () => {
    expect(draftCostLinesMessage({ kind: "seeded", count: 1 }, VERIFY)).toContain(VERIFY);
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
    expect(draftCostLinesSeededCount({ kind: "seeded", count: 5 })).toBe(5);
  });
  it("reports zero for both silent answers — neither may light up a seeded count", () => {
    expect(draftCostLinesSeededCount({ kind: "already_has_cost_lines" })).toBe(0);
    expect(draftCostLinesSeededCount({ kind: "no_cost_lines_to_draft" })).toBe(0);
  });
});
