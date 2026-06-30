import { describe, it, expect } from "vitest";
import { overlaps, dayWarnings, fmtMin, type PlanItem } from "./conflicts";

const it1: PlanItem = { title: "Gobustan", type: "activity", start_min: 540, duration_min: 90, fee: 15, closed_days: [] };          // 09:00–10:30
const it2: PlanItem = { title: "Lunch", type: "meal", start_min: 600, duration_min: 60, fee: 0, closed_days: [] };               // 10:00–11:00 overlaps it1
const it3: PlanItem = { title: "Palace", type: "museum", start_min: 720, duration_min: 60, fee: 10, closed_days: [1] };          // Mon closed

describe("constructor conflict checks", () => {
  it("fmtMin", () => { expect(fmtMin(540)).toBe("09:00"); expect(fmtMin(630)).toBe("10:30"); });
  it("overlaps detects time clashes", () => {
    const bad = overlaps([it1, it2]); expect(bad.has(0)).toBe(true); expect(bad.has(1)).toBe(true);
    expect(overlaps([it1, { ...it2, start_min: 660 }]).size).toBe(0); // 11:00 start, no overlap
  });
  it("dayWarnings: closed-day", () => {
    expect(dayWarnings([it3], 1).some((w) => w.includes("closed"))).toBe(true);   // Monday
    expect(dayWarnings([it3], 2).some((w) => w.includes("closed"))).toBe(false);  // Tuesday
  });
  it("dayWarnings: overlap + $0 fee (non-meal)", () => {
    const ws = dayWarnings([it1, { ...it1, title: "Free walk", fee: 0, start_min: 600 }], 2);
    expect(ws.some((w) => w.includes("overlapping"))).toBe(true);
    expect(ws.some((w) => w.includes("$0 fee"))).toBe(true);
  });
  it("dayWarnings: meal with $0 fee does NOT warn", () => {
    expect(dayWarnings([{ ...it2, fee: 0 }], 2).some((w) => w.includes("$0 fee"))).toBe(false);
  });
  it("dayWarnings: too packed (>7)", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ ...it1, start_min: 480 + i * 60, title: `A${i}` }));
    expect(dayWarnings(many, 2).some((w) => w.includes("packed"))).toBe(true);
  });
});
