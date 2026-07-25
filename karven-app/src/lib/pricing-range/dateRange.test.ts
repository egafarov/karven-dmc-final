import { describe, it, expect } from "vitest";
import {
  parseUtcDate, isDateStr, addDaysStr, dayAfter, dayBefore, inclusiveDays,
  isValidRange, areAdjacent, rangesOverlap, rangeContains, rangeCoversDay,
} from "./dateRange";

describe("S3b dateRange - pure UTC helpers & boundary semantics", () => {
  it("parses strict YYYY-MM-DD and rejects rollover / junk", () => {
    expect(parseUtcDate("2026-07-15")?.toISOString().slice(0, 10)).toBe("2026-07-15");
    expect(parseUtcDate("2026-02-30")).toBeNull(); // rollover rejected
    expect(parseUtcDate("2026-7-5")).toBeNull();
    expect(parseUtcDate("nope")).toBeNull();
    expect(isDateStr("2026-01-01")).toBe(true);
    expect(isDateStr(20260101)).toBe(false);
  });

  it("addDaysStr / dayAfter / dayBefore cross month & year boundaries (UTC)", () => {
    expect(addDaysStr("2026-07-14", 1)).toBe("2026-07-15");
    expect(dayAfter("2026-07-31")).toBe("2026-08-01");
    expect(dayBefore("2026-01-01")).toBe("2025-12-31");
    expect(addDaysStr("bad", 1)).toBeNull();
  });

  it("inclusiveDays counts both ends ('[]')", () => {
    expect(inclusiveDays({ start: "2026-06-01", end: "2026-06-30" })).toBe(30);
    expect(inclusiveDays({ start: "2026-06-01", end: "2026-06-01" })).toBe(1);
    expect(inclusiveDays({ start: "2026-06-30", end: "2026-06-01" })).toBeNull();
  });

  it("isValidRange / adjacency / overlap / contains", () => {
    expect(isValidRange({ start: "2026-06-01", end: "2026-06-30" })).toBe(true);
    expect(isValidRange({ start: "2026-06-30", end: "2026-06-01" })).toBe(false);
    // adjacency: A ends the day BEFORE B begins; a SHARED boundary day is NOT adjacent
    expect(areAdjacent({ start: "2026-06-01", end: "2026-07-14" }, { start: "2026-07-15", end: "2026-08-31" })).toBe(true);
    expect(areAdjacent({ start: "2026-06-01", end: "2026-07-15" }, { start: "2026-07-15", end: "2026-08-31" })).toBe(false);
    expect(rangesOverlap({ start: "2026-06-01", end: "2026-07-15" }, { start: "2026-07-15", end: "2026-08-31" })).toBe(true);
    expect(rangeContains({ start: "2026-01-01", end: "2026-12-31" }, { start: "2026-06-01", end: "2026-08-31" })).toBe(true);
    expect(rangeContains({ start: "2026-07-01", end: "2026-12-31" }, { start: "2026-06-01", end: "2026-08-31" })).toBe(false);
    expect(rangeCoversDay({ start: "2026-06-01", end: "2026-06-30" }, "2026-06-15")).toBe(true);
    expect(rangeCoversDay({ start: "2026-06-01", end: "2026-06-30" }, "2026-07-01")).toBe(false);
  });
});
