import { describe, it, expect } from "vitest";
import {
  mergeAdjacentSpan, labelRange, isAdjacentChain, toCommercialRanges, MergeError, type CommercialRange,
} from "./mergeAdjacent";

const three: CommercialRange[] = [
  { start: "2026-06-01", end: "2026-06-30" },
  { start: "2026-07-01", end: "2026-07-31" },
  { start: "2026-08-01", end: "2026-08-31" },
];

describe("S3b mergeAdjacent - operator adjacent-range merge (simplify for the offer)", () => {
  it("merges adjacent technical ranges 2+3 -> 2 commercial ranges", () => {
    const out = mergeAdjacentSpan(three, 1, 2);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ start: "2026-06-01", end: "2026-06-30" });
    expect(out[1]).toEqual({ start: "2026-07-01", end: "2026-08-31" });
  });

  it("merges all three into one", () => {
    expect(mergeAdjacentSpan(three, 0, 2, "Whole summer")).toEqual([
      { start: "2026-06-01", end: "2026-08-31", label: "Whole summer" },
    ]);
  });

  it("carries an optional operator label but NEVER invents one", () => {
    expect(mergeAdjacentSpan(three, 0, 1)[0].label).toBeUndefined();
    expect(mergeAdjacentSpan(three, 0, 1, "  ")[0].label).toBeUndefined(); // blank trimmed away
    expect(mergeAdjacentSpan(three, 0, 1, " Low ")[0].label).toBe("Low");
  });

  it("does NOT mutate the input list", () => {
    const copy = JSON.parse(JSON.stringify(three));
    mergeAdjacentSpan(three, 0, 2);
    expect(three).toEqual(copy);
  });

  it("REJECTS a non-adjacent span (a gap between ranges)", () => {
    const gapped: CommercialRange[] = [
      { start: "2026-06-01", end: "2026-06-30" },
      { start: "2026-08-01", end: "2026-08-31" }, // July missing -> not adjacent
    ];
    expect(() => mergeAdjacentSpan(gapped, 0, 1)).toThrow(MergeError);
  });

  it("REJECTS out-of-bounds / inverted indices", () => {
    expect(() => mergeAdjacentSpan(three, -1, 1)).toThrow(MergeError);
    expect(() => mergeAdjacentSpan(three, 1, 3)).toThrow(MergeError);
    expect(() => mergeAdjacentSpan(three, 2, 1)).toThrow(MergeError);
  });

  it("a single-index span is a no-op merge", () => {
    expect(mergeAdjacentSpan(three, 1, 1)).toEqual(three);
  });

  it("labelRange sets and clears the optional label (immutably)", () => {
    const labelled = labelRange(three, 0, "Shoulder");
    expect(labelled[0]).toEqual({ start: "2026-06-01", end: "2026-06-30", label: "Shoulder" });
    expect(labelRange(labelled, 0, "")[0].label).toBeUndefined();
    expect(() => labelRange(three, 9, "x")).toThrow(MergeError);
  });

  it("isAdjacentChain / toCommercialRanges helpers", () => {
    expect(isAdjacentChain(three)).toBe(true);
    expect(isAdjacentChain([three[0], three[2]])).toBe(false);
    expect(toCommercialRanges(three)).toEqual(three.map((r) => ({ start: r.start, end: r.end })));
  });
});
