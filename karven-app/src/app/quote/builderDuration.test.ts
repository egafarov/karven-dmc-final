// CORE-2B B1.4 — Builder duration adapter. Exercises the REAL adapter (which delegates to the
// committed B1.3 deriveNewQuoteDuration / deriveVersionDuration) — the narrowest pure seam.
import { describe, it, expect } from "vitest";
import { builderDurationDecision, builderDurationWarnings, type BuilderDurationState } from "./builderDuration";

const prog = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Day ${i + 1}`, items: [] as unknown[] }));
const mkStays = (nights: number[]) => nights.map((n) => ({ hotelName: "H", nights: n }));
/** legacy source row: no explicit tourDuration. */
const legacySrc = (start: string, end: string, days: number, stays: number[] = []) =>
  ({ start_date: start, end_date: end, snapshot: { startDate: start, program: prog(days), stays: mkStays(stays) } });
/** modern source row: explicit non-legacy tourDuration. */
const modernSrc = (start: string, end: string, days: number, source: "manual" | "template" | "constructor", nights: number) =>
  ({ start_date: start, end_date: end, snapshot: { startDate: start, program: prog(days), tourDuration: { nights, source } } });
const okDecision = (d: ReturnType<typeof builderDurationDecision>) => {
  if (!d.ok) throw new Error(`expected ok, got ${d.code}`);
  return d;
};

describe("builderDurationDecision — new / modern authority", () => {
  it("new quote departure derives from programme day count", () => {
    const d = okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(4), stays: [] }));
    expect(d.endDate).toBe("2026-07-13"); // arrival + 3
    expect(d.nights).toBe(3);
    expect(d.source).toBe("manual");
  });

  it("changing hotel nights cannot change builder departure", () => {
    const base: BuilderDurationState = { startDate: "2026-07-10", program: prog(4), stays: mkStays([2]) };
    const a = okDecision(builderDurationDecision(base));
    const b = okDecision(builderDurationDecision({ ...base, stays: mkStays([9, 9, 9]) }));
    expect(a.endDate).toBe("2026-07-13");
    expect(b.endDate).toBe("2026-07-13"); // hotels never move departure
  });

  it("changing programme day count changes departure", () => {
    expect(okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(4), stays: [] })).endDate).toBe("2026-07-13");
    expect(okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(7), stays: [] })).endDate).toBe("2026-07-16");
  });

  it("changing arrival date changes departure", () => {
    expect(okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(4), stays: [] })).endDate).toBe("2026-07-13");
    expect(okDecision(builderDurationDecision({ startDate: "2026-07-12", program: prog(4), stays: [] })).endDate).toBe("2026-07-15");
  });

  it("template flow remains programme-authoritative (source from templateId)", () => {
    const d = okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(4), stays: [], templateId: "tpl-1" }));
    expect(d.nights).toBe(3);
    expect(d.source).toBe("template");
  });

  it("modern explicit source: programme wins over stored nights", () => {
    const d = okDecision(builderDurationDecision(
      { startDate: "2026-03-01", program: prog(8), stays: [], source: modernSrc("2026-03-01", "2026-03-05", 5, "manual", 99) }));
    expect(d.nights).toBe(7);          // programme 8 → 7, NOT 99
    expect(d.endDate).toBe("2026-03-08");
    expect(d.preservedLegacy).toBe(false);
  });
});

describe("builderDurationDecision — legacy preservation & duration edits", () => {
  it("untouched legacy uses exact stored end_date (not programme-derived)", () => {
    const d = okDecision(builderDurationDecision(
      { startDate: "2026-03-01", program: prog(5), stays: [], source: legacySrc("2026-03-01", "2026-03-10", 5) }));
    expect(d.endDate).toBe("2026-03-10");   // stored span preserved, not arrival+4
    expect(d.preservedLegacy).toBe(true);
    expect(d.nights).toBe(9);
  });

  it("legacy hotel-only edit keeps exact stored end_date", () => {
    const d = okDecision(builderDurationDecision(
      { startDate: "2026-03-01", program: prog(5), stays: mkStays([5, 5]), source: legacySrc("2026-03-01", "2026-03-10", 5, [3]) }));
    expect(d.endDate).toBe("2026-03-10");   // hotel change must not move preserved departure
    expect(d.preservedLegacy).toBe(true);
  });

  it("legacy same-day-count content edit remains non-duration-affecting", () => {
    const d = okDecision(builderDurationDecision(
      { startDate: "2026-03-01", program: prog(5), stays: [], source: legacySrc("2026-03-01", "2026-03-10", 5) }));
    expect(d.endDate).toBe("2026-03-10");   // 5 days → 5 days: dates preserved
    expect(d.preservedLegacy).toBe(true);
  });

  it("legacy programme-day edit switches to programme-derived departure", () => {
    const d = okDecision(builderDurationDecision(
      { startDate: "2026-03-01", program: prog(7), stays: [], source: legacySrc("2026-03-01", "2026-03-10", 5) }));
    expect(d.endDate).toBe("2026-03-07");   // arrival + 6
    expect(d.preservedLegacy).toBe(false);
    expect(d.source).toBe("manual");        // legacy → manual on duration-affecting edit
  });

  it("legacy arrival edit switches to programme-derived departure", () => {
    const d = okDecision(builderDurationDecision(
      { startDate: "2026-03-05", program: prog(5), stays: [], source: legacySrc("2026-03-01", "2026-03-10", 5) }));
    expect(d.endDate).toBe("2026-03-09");   // new arrival + 4
    expect(d.preservedLegacy).toBe(false);
    expect(d.source).toBe("manual");
  });

  it("legacy mismatch warning appears without date rewrite", () => {
    const d = okDecision(builderDurationDecision(
      { startDate: "2026-03-01", program: prog(5), stays: [], source: legacySrc("2026-03-01", "2026-03-10", 5) }));
    expect(d.endDate).toBe("2026-03-10");   // preserved
    expect(builderDurationWarnings(d.notices).map((w) => w.code)).toContain("programme_days_mismatch");
  });
});

describe("builderDurationDecision — validity & warnings", () => {
  it("0-day modern/new state is invalid (single builder is always programme-mode)", () => {
    const d = builderDurationDecision({ startDate: "2026-07-10", program: prog(0), stays: [] });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.code).toBe("invalid_duration");
  });

  it("1-day modern/new state is invalid (0 nights, no clamp)", () => {
    const d = builderDurationDecision({ startDate: "2026-07-10", program: prog(1), stays: [] });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.code).toBe("invalid_duration");
  });

  it("untouched legacy invalid historical shape remains SAVEABLE (preserved)", () => {
    // legacy source: 1 programme day but a real stored 1-night span → still preserved & saveable.
    const d = builderDurationDecision(
      { startDate: "2026-03-01", program: prog(1), stays: [], source: legacySrc("2026-03-01", "2026-03-02", 1) });
    expect(d.ok).toBe(true);
    if (d.ok) {
      expect(d.endDate).toBe("2026-03-02"); // preserved, not rejected
      expect(d.preservedLegacy).toBe(true);
    }
  });

  it(">30 nights is valid and warns (no clamp)", () => {
    const d = okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(33), stays: [] }));
    expect(d.nights).toBe(32);
    expect(builderDurationWarnings(d.notices).map((w) => w.code)).toContain("long_duration");
  });

  it("save payload endDate == the builder's current decision (modern & preserved-legacy)", () => {
    const modern = okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(4), stays: mkStays([9]) }));
    expect(modern.endDate).toBe("2026-07-13"); // programme-derived, independent of the 9-night stay
    const legacy = okDecision(builderDurationDecision(
      { startDate: "2026-03-01", program: prog(5), stays: mkStays([9]), source: legacySrc("2026-03-01", "2026-03-10", 5) }));
    expect(legacy.endDate).toBe("2026-03-10"); // preserved source end date
  });
});

describe("builderDurationDecision — immutability", () => {
  it("source snapshot is not mutated by the decision", () => {
    const srcSnap = { startDate: "2026-03-01", program: prog(5), tourDuration: { nights: 4, source: "manual" } };
    const before = JSON.stringify(srcSnap);
    builderDurationDecision({ startDate: "2026-03-02", program: prog(7), stays: [], source: { start_date: "2026-03-01", end_date: "2026-03-05", snapshot: srcSnap } });
    expect(JSON.stringify(srcSnap)).toBe(before); // deep-unchanged
  });
});

describe("builderDurationDecision — Constructor import origin", () => {
  it("stamps source:'constructor' for a verified-import new quote; dates programme-derived", () => {
    const d = okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(5), stays: [], origin: "constructor" }));
    expect(d.source).toBe("constructor");
    expect(d.endDate).toBe("2026-07-14"); // arrival + 4 from programme length (never hotels/dates)
    expect(d.nights).toBe(4);
    expect(d.preservedLegacy).toBe(false);
  });

  it("without origin the new quote stays manual (unchanged)", () => {
    const d = okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(5), stays: [] }));
    expect(d.source).toBe("manual");
  });

  it("Constructor origin never lets hotel nights move departure", () => {
    const d = okDecision(builderDurationDecision({ startDate: "2026-07-10", program: prog(5), stays: mkStays([9, 9]), origin: "constructor" }));
    expect(d.endDate).toBe("2026-07-14"); // programme = 4 nights, not the 18 hotel nights
    expect(d.source).toBe("constructor");
  });
});
