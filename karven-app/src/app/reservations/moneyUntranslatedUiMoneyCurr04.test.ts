/**
 * MONEYCURR-04 — WHAT THE SCREENS ACTUALLY PRINT.
 *
 * The pure model is proved behaviourally in lib/money/untranslatedTotalsMoneyCurr04.test.ts. This
 * file guards the last two feet of the journey: the cells, totals and warnings that a person reads.
 *
 * WHY SOURCE PINS AND NOT A RENDER. `ReservationDetailClient` is a 2,600-line "use client"
 * component wired to server actions, and the repo runs vitest with `environment: "node"` and no
 * jsdom. Rendering it is not available here, and a test that cannot run is worth nothing. Every
 * assertion below therefore reads the file and pins the exact expression a defect would have to
 * change — which is the same technique the repo already uses for its finance-gating guards.
 *
 * THIS FILE EXISTS BECAUSE THE MUTATION GATE ASKED FOR IT. Five mutations survived the first run:
 * printing a cost-line cell at face value again, folding an untranslatable commission back into the
 * commission total, dropping a per-office bucket, and deleting the report's warning. Every one of
 * them changed a screen and broke no test. The gate caught the tests, not the code — which is what
 * it is for, and the honest response is more pins rather than a quieter gate.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const read = (rel: string): string => readFileSync(resolve(SRC, rel), "utf8").replace(/\r\n/g, "\n");
/** CODE ONLY. Each migrated file quotes the expression it removed, in a comment, so a reviewer can
 *  see what changed — and a naive scan would then report the defect as present in the file that
 *  fixed it. Line comments are stripped before block comments; the reverse order leaves a `//`
 *  inside a block comment to be matched again. */
const code = (rel: string): string => read(rel).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const CLIENT = () => read("app/reservations/[id]/ReservationDetailClient.tsx");
const REPORTS = () => read("app/reports/page.tsx");
const OPTIONALS = () => read("app/optionals/OptionalsClient.tsx");

describe("MONEYCURR-04 §ui — a USD cell that cannot be converted says so", () => {
  it("there is ONE cell helper, and its refusal is words rather than a number", () => {
    const c = CLIENT();
    expect(c).toContain('const NOT_TRANSLATED_CELL = "Not translated";');
    expect(c).toContain("const v = rowUSD({ amount, currency }, props.fx);");
    // The refusal branch. Pinned whole: a mutation that prints the amount instead has to delete
    // this expression, and deleting it is exactly the defect returning.
    expect(c).toContain('? <span className="text-amber-700" title={`No exchange rate on file for ${String(currency || "").trim().toUpperCase() || "this currency"}.`}>{NOT_TRANSLATED_CELL}</span>');
    expect(c).toContain('return v === null');
    // …and the cell must never fall back to the face value it was handed.
    expect(c).not.toContain("? <>{amount.toLocaleString");
  });

  it("all three money cells go through it — saved cost line, UNSAVED draft, and commission", () => {
    const c = CLIENT();
    // A draft that promises a dollar figure which disappears on save is worse than no figure.
    expect(c).toContain("{usdCell(Number(l.amount), l.currency)}");
    expect(c).toContain("{usdCell(parseFloat(costDraft.amount) || 0, costDraft.currency)}");
    expect(c).toContain("{usdCell(Number(c.amount), c.currency)}");
    // Three CALL SITES exactly. The definition reads `const usdCell = (amount…`, so it is not a
    // call and is not counted; a fourth call would be a money cell nobody reviewed.
    expect((c.match(/usdCell\(/g) ?? []).length).toBe(3);
    // None of the three may go back to dividing by the raw table. Checked on the CODE: the file
    // quotes the old expression in a comment on purpose, and that quotation is the record of what
    // was removed rather than an instance of it.
    expect(code("app/reservations/[id]/ReservationDetailClient.tsx")).not.toMatch(/props\.fx\[[^\]]+\]\s*\?\?\s*1/);
    // …and the quotation is still there, so the reasoning survives the next reader.
    expect(c).toContain("props.fx[p.currency] ?? 1");
  });
});

describe("MONEYCURR-04 §ui — totals show only translated money, and say what they left out", () => {
  it("the cost and commission totals read the TRANSLATED figure and nothing else", () => {
    const c = CLIENT();
    expect(c).toContain("const costTotal = sumCostUSD(activeLines, props.fx);");
    expect(c).toContain("const costUSD = costTotal.usd;");
    expect(c).toContain("const commUSD = commTotal.usd;");
    // The exact shape of the defect this pin exists for: adding the buckets back into the total.
    for (const total of ["costUSD", "commUSD", "totalPaidSup"]) {
      expect(c, `${total} must not re-absorb its buckets`)
        .not.toMatch(new RegExp(`const ${total} = [^;\\n]*buckets`));
    }
    // The supplier-payment total was the fourth `?? 1` in this file; it now comes from the model.
    expect(c).toContain("const totalPaidSup = supPaidTotal.usd;");
  });

  it("every total that left money out prints the amber line beside it", () => {
    const c = CLIENT();
    // One converter, one wording function — so no panel can invent its own sentence.
    expect(c).toContain("const asGap = asGapRaw;");
    expect(c).toContain("const gapLine = (g: UsdTotal) => (g.complete ? null : (");
    for (const call of [
      "{gapLine(costTotal)}",        // cost table footer
      "{gapLine(commTotal)}",        // commissions header total
      "{gapLine(asGap(o))}",         // AP by office — each office's own
      "{gapLine(asGap(b))}",         // supplier balances AND guide floats — each key's own
      "{gapLine(asGap(reconT))}",    // cost-sheet reconciliation totals
      "{gapLine(asGap(optTotals))}", // optional tours & extras
    ]) expect(c, call).toContain(call);
  });

  it("a guide float is never called SETTLED while an entry could not be valued", () => {
    // "0.00 ✓ settled" beside an unconvertible entry tells a guide to go home while the company is
    // still owed. The completeness check comes FIRST, ahead of the zero test.
    expect(CLIENT()).toContain('{!b.complete ? " — not settled" : Math.abs(b.heldUSD) < 0.01 ? " ✓ settled" : " — to settle"}');
  });

  it("a profit built on an incomplete cost total renames itself and explains", () => {
    const c = CLIENT();
    expect(c).toContain("const pl = reservationPL(props.revenueUSD, costUSD, commUSD + optProfitUSD, plGap.complete);");
    expect(c).toContain(': !pl.complete');
    expect(c).toContain('<Stat label="Incomplete profit"');
    expect(c).toContain("{untranslatedWarning(plGap)}");
    // The warning is CONDITIONAL on the gap, not on anything else — a mutation that hard-codes the
    // condition false is the way this sentence disappears without a test noticing.
    expect(c).toContain("{!plGap.complete && (");
  });
});

describe("MONEYCURR-04 §ui — the report says it too", () => {
  it("the reports page prints the warning, guarded by the gap and by the finance role", () => {
    const p = REPORTS();
    expect(p).toContain("{canP && !gapVisible.complete && (");
    expect(p).toContain("{untranslatedWarning(gapVisible)}");
    // Adjacency: the guard and the sentence must belong to each other. A mutation that replaces the
    // condition with `false` leaves the call in the file, which is why the call alone is not enough.
    const guard = p.indexOf("{canP && !gapVisible.complete && (");
    const sentence = p.indexOf("{untranslatedWarning(gapVisible)}");
    expect(guard).toBeGreaterThan(-1);
    expect(sentence).toBeGreaterThan(guard);
    expect(sentence - guard).toBeLessThan(400); // same JSX block, not two unrelated places
  });

  it("the two reasons a revenue can be missing keep their own counts and their own sentences", () => {
    const p = REPORTS();
    expect(p).toContain("const tierUnavailableCount = visible.filter((r) => r.revenue === null && !r.revenueUntranslated).length;");
    expect(p).toContain("const revenueUntranslatedCount = visible.filter((r) => r.revenueUntranslated).length;");
    expect(p).toContain("{unavailableNotice(tierUnavailableCount)}");
    expect(p).toContain("no revenue because their sale currency has no exchange rate on file");
    // REVTIER's sentence must never be handed a count that includes currency failures.
    expect(p).not.toContain("{unavailableNotice(Tv.unavailableCount)}");
  });

  it("each report row's cost cell carries its own mark, and the CSV its own cells", () => {
    const p = REPORTS();
    expect(p).toContain("{!r.moneyComplete && <span");
    expect(p).toContain("{untranslatedNote(gapOf(r))}");
    // Finance-gated exactly like the money it describes.
    expect(p).toContain("untranslatedRows: r.untranslatedRows, untranslatedAmounts: spellBuckets(r.buckets),");
    // Anchored on the EXPORT ROW's own spelling. `untranslatedRows: r.untranslatedRows` also
    // appears in the page's gap converter further up, and anchoring on the first hit would have
    // checked the wrong expression — a pin that passes for the wrong reason.
    const spread = p.indexOf("untranslatedAmounts: spellBuckets(r.buckets)");
    expect(spread).toBeGreaterThan(-1);
    const gate = p.lastIndexOf("...(canP ? {", spread);
    expect(gate, "the export row's untranslated cells sit INSIDE the canP spread").toBeGreaterThan(-1);
    expect(p.slice(gate, spread)).not.toContain("} : {})");
  });
});

describe("MONEYCURR-04 §ui — the optional catalogue shows no margin it cannot stand behind", () => {
  it("a null margin prints words, and the negative-margin warning does not fire on it", () => {
    const o = OPTIONALS();
    expect(o).toContain('{pl.net === null ? "Not translated" : usd(pl.net)}');
    expect(o).toContain("{pl.net !== null && pl.net < 0 &&");
    expect(o).toContain('<Stat label="Net profit pp" v="Not translated"');
    expect(o).toContain("{!pl.complete && (");
    expect(o).toContain("no reference rate on file for");
  });
});
