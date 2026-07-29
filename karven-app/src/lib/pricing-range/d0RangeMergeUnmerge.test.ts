// D0 — hardening of the LIVE merge mechanism: single-row UNMERGE (the way back out of one merge
// without discarding every other row), and a split validator that refuses a commercial split which
// no longer describes the whole validity window. PURE — no React, no persistence, no pricing.
import { describe, it, expect } from "vitest";
import {
  partsOf, isMerged, unmergeRange, validateCommercialChain, departuresInRange,
  mergeAdjacentSpan, toCommercialRanges, labelRange, MergeError, type CommercialRange,
} from "./mergeAdjacent";
import { type DateRange } from "./dateRange";

const D = (start: string, end: string): DateRange => ({ start, end });
const derived: DateRange[] = [
  D("2026-07-10", "2026-07-20"),
  D("2026-07-21", "2026-07-31"),
  D("2026-08-01", "2026-08-10"),
];
const WINDOW = D("2026-07-10", "2026-08-10");
const seed = (): CommercialRange[] => toCommercialRanges(derived);

describe("D0 partsOf / isMerged — which derived periods a commercial range covers", () => {
  it("an untouched range covers exactly its own derived period", () => {
    expect(partsOf(seed()[1], derived)).toEqual([D("2026-07-21", "2026-07-31")]);
    expect(isMerged(seed()[1], derived)).toBe(false);
  });

  it("a merged range lists every period inside it, in date order", () => {
    const merged = mergeAdjacentSpan(seed(), 0, 1)[0];
    expect(partsOf(merged, derived)).toEqual([D("2026-07-10", "2026-07-20"), D("2026-07-21", "2026-07-31")]);
    expect(isMerged(merged, derived)).toBe(true);
  });

  it("returns [] for a range that no longer tiles the derived split (a stale approval)", () => {
    expect(partsOf(D("2026-07-15", "2026-07-25"), derived)).toEqual([]); // starts mid-period
    expect(partsOf(D("2026-07-10", "2026-07-25"), derived)).toEqual([]); // ends mid-period
    expect(partsOf(D("2026-06-01", "2026-06-30"), derived)).toEqual([]); // outside the window
    expect(isMerged(D("2026-07-15", "2026-07-25"), derived)).toBe(false);
  });
});

describe("D0 unmergeRange — take ONE merged row apart", () => {
  it("restores exactly the derived periods the row was merged from", () => {
    const merged = mergeAdjacentSpan(seed(), 0, 1);
    expect(merged).toHaveLength(2);
    expect(unmergeRange(merged, 0, derived)).toEqual(seed());
  });

  it("drops the merged row's label — it described the merged season, not each period", () => {
    const merged = labelRange(mergeAdjacentSpan(seed(), 0, 1), 0, "Low season");
    expect(merged[0].label).toBe("Low season");
    const out = unmergeRange(merged, 0, derived);
    expect(out[0].label).toBeUndefined();
    expect(out[1].label).toBeUndefined();
  });

  it("leaves every OTHER row untouched, including its label — unlike Reset to derived", () => {
    const merged = labelRange(mergeAdjacentSpan(seed(), 0, 1), 1, "August");
    const out = unmergeRange(merged, 0, derived);
    expect(out).toHaveLength(3);
    expect(out[2]).toEqual({ start: "2026-08-01", end: "2026-08-10", label: "August" });
  });

  it("is a no-op on a row that is already a single derived period", () => {
    expect(unmergeRange(seed(), 1, derived)).toEqual(seed());
  });

  it("refuses a stale row in words an operator can act on", () => {
    const stale: CommercialRange[] = [D("2026-07-15", "2026-07-25")];
    expect(() => unmergeRange(stale, 0, derived)).toThrow(MergeError);
    expect(() => unmergeRange(stale, 0, derived)).toThrow(/Reset to derived/);
  });

  it("refuses an out-of-bounds index", () => {
    expect(() => unmergeRange(seed(), 9, derived)).toThrow(/invalid range index/);
    expect(() => unmergeRange(seed(), -1, derived)).toThrow(MergeError);
  });

  it("never mutates the input list", () => {
    const merged = mergeAdjacentSpan(seed(), 0, 2);
    const before = JSON.stringify(merged);
    unmergeRange(merged, 0, derived);
    expect(JSON.stringify(merged)).toBe(before);
  });

  it("merge → unmerge is a round trip back to the derived split", () => {
    expect(unmergeRange(mergeAdjacentSpan(seed(), 0, 2), 0, derived)).toEqual(seed());
  });
});

describe("D0 validateCommercialChain — a split may only be approved while it stays honest", () => {
  it("accepts the derived split and any merge of it", () => {
    expect(validateCommercialChain(seed(), WINDOW)).toBeNull();
    expect(validateCommercialChain(mergeAdjacentSpan(seed(), 0, 1), WINDOW)).toBeNull();
    expect(validateCommercialChain(mergeAdjacentSpan(seed(), 0, 2), WINDOW)).toBeNull();
  });

  it("refuses a GAP between two ranges", () => {
    const gapped: CommercialRange[] = [D("2026-07-10", "2026-07-20"), D("2026-07-25", "2026-08-10")];
    expect(validateCommercialChain(gapped, WINDOW)).toMatch(/gap or an overlap/);
  });

  it("refuses an OVERLAP between two ranges", () => {
    const overlap: CommercialRange[] = [D("2026-07-10", "2026-07-25"), D("2026-07-21", "2026-08-10")];
    expect(validateCommercialChain(overlap, WINDOW)).toMatch(/gap or an overlap/);
  });

  it("refuses a split that stops short of the window (the silent-hole case)", () => {
    expect(validateCommercialChain([D("2026-07-10", "2026-07-31")], WINDOW)).toMatch(/whole validity window/);
    expect(validateCommercialChain([D("2026-07-21", "2026-08-10")], WINDOW)).toMatch(/whole validity window/);
    // the reason NAMES the dates, so the operator does not have to hunt row by row
    expect(validateCommercialChain([D("2026-07-10", "2026-07-31")], WINDOW)).toContain("2026-07-10");
    expect(validateCommercialChain([D("2026-07-10", "2026-07-31")], WINDOW)).toContain("2026-08-10");
  });

  it("refuses an empty split and an invalid interval, in plain words", () => {
    expect(validateCommercialChain([], WINDOW)).toMatch(/no date ranges/);
    expect(validateCommercialChain([D("2026-08-10", "2026-07-10")], WINDOW)).toMatch(/Range 1/);
    expect(validateCommercialChain(seed(), D("2026-08-10", "2026-07-10"))).toMatch(/validity window/);
  });
});

describe("D0 — calendar edges and refusal wording", () => {
  const yearEnd: DateRange[] = [D("2026-12-20", "2026-12-31"), D("2027-01-01", "2027-01-10")];
  const yearWindow = D("2026-12-20", "2027-01-10");

  it("31 Dec → 1 Jan is adjacent: the merge, the parts and the validation all work across the year", () => {
    const merged = mergeAdjacentSpan(toCommercialRanges(yearEnd), 0, 1);
    expect(merged).toEqual([{ start: "2026-12-20", end: "2027-01-10" }]);
    expect(partsOf(merged[0], yearEnd)).toEqual(yearEnd);
    expect(validateCommercialChain(merged, yearWindow)).toBeNull();
    expect(unmergeRange(merged, 0, yearEnd)).toEqual(toCommercialRanges(yearEnd));
  });

  it("a NON-adjacent merge is refused in words an operator can read", () => {
    const gapped: CommercialRange[] = [D("2026-07-10", "2026-07-20"), D("2026-07-25", "2026-08-10")];
    expect(() => mergeAdjacentSpan(gapped, 0, 1)).toThrow(/only adjacent ranges can be merged/);
  });

  it("a whitespace-only label is stored as NO label, so nothing empty can reach the document", () => {
    expect(labelRange(seed(), 0, "   ")[0].label).toBeUndefined();
    expect(labelRange(seed(), 0, "  peak  ")[0].label).toBe("peak");
    const merged = mergeAdjacentSpan(seed(), 0, 1, "   ");
    expect(merged[0].label).toBeUndefined();
  });
});

describe("D0 departuresInRange - the candidate set is exhaustive, or the range is refused", () => {
  it("lists every day of the range in order, inclusive at both ends", () => {
    expect(departuresInRange(D("2026-07-10", "2026-07-13"), 400))
      .toEqual(["2026-07-10", "2026-07-11", "2026-07-12", "2026-07-13"]);
  });

  it("a single-day range is one candidate", () => {
    expect(departuresInRange(D("2026-07-10", "2026-07-10"), 400)).toEqual(["2026-07-10"]);
  });

  it("crosses the year boundary and a leap day without losing a date", () => {
    expect(departuresInRange(D("2026-12-30", "2027-01-02"), 400))
      .toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(departuresInRange(D("2028-02-27", "2028-03-01"), 400))
      .toEqual(["2028-02-27", "2028-02-28", "2028-02-29", "2028-03-01"]);
  });

  it("REFUSES a range longer than the cap instead of sampling it", () => {
    expect(departuresInRange(D("2026-01-01", "2026-12-31"), 30)).toBeNull();
    expect(departuresInRange(D("2026-01-01", "2026-01-31"), 31)).toHaveLength(31);
  });

  it("refuses an invalid interval", () => {
    expect(departuresInRange(D("2026-07-20", "2026-07-10"), 400)).toBeNull();
    expect(departuresInRange(D("nonsense", "2026-07-10"), 400)).toBeNull();
  });
});
