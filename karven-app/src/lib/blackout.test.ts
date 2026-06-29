import { describe, it, expect } from "vitest";
import { rangesOverlap, blackoutsForRange, hasHardBlackout, blackoutPlace, type Blackout } from "./blackout";

const b = (name: string, kind: string, from: string, to: string, city: string | null = null): Blackout =>
  ({ country: "Azerbaijan", city, name, kind, from_date: from, to_date: to });

describe("blackout rules", () => {
  it("rangesOverlap: inclusive overlap, lexical ISO compare", () => {
    expect(rangesOverlap("2026-07-01", "2026-07-10", "2026-07-10", "2026-07-15")).toBe(true); // touch
    expect(rangesOverlap("2026-07-01", "2026-07-05", "2026-07-06", "2026-07-10")).toBe(false);
    expect(rangesOverlap("2026-07-01", "", "2026-07-01", "2026-07-02")).toBe(false); // missing date
  });

  it("blackoutsForRange: returns only overlapping, hard first then by start", () => {
    const list = [
      b("Festival", "warning", "2026-07-08", "2026-07-12"),
      b("Public holiday", "hard", "2026-07-09", "2026-07-09"),
      b("Past event", "hard", "2026-06-01", "2026-06-03"),
    ];
    const r = blackoutsForRange(list, "2026-07-05", "2026-07-10");
    expect(r.map((x) => x.name)).toEqual(["Public holiday", "Festival"]); // past one excluded, hard first
  });

  it("blackoutsForRange: empty when tour dates missing", () => {
    expect(blackoutsForRange([b("X", "hard", "2026-07-01", "2026-07-02")], null, "2026-07-10")).toEqual([]);
  });

  it("hasHardBlackout + place label", () => {
    expect(hasHardBlackout([b("a", "warning", "2026-07-01", "2026-07-02")])).toBe(false);
    expect(hasHardBlackout([b("a", "hard", "2026-07-01", "2026-07-02")])).toBe(true);
    expect(blackoutPlace(b("a", "hard", "2026-07-01", "2026-07-02", "Baku"))).toBe("Azerbaijan · Baku");
    expect(blackoutPlace(b("a", "hard", "2026-07-01", "2026-07-02"))).toBe("Azerbaijan");
  });
});
