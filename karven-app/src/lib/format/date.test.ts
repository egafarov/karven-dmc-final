import { describe, it, expect } from "vitest";
import { formatDMY, formatDMYRange } from "./date";

describe("formatDMY", () => {
  it("formats an ISO date as day-month-year", () => {
    expect(formatDMY("2026-07-17")).toBe("17 Jul 2026");
    expect(formatDMY("2026-01-05")).toBe("05 Jan 2026");
    expect(formatDMY("2026-12-31")).toBe("31 Dec 2026");
  });
  it("is timezone-safe — never shifts the calendar day, and ignores any time part", () => {
    expect(formatDMY("2026-08-10")).toBe("10 Aug 2026");
    expect(formatDMY("2026-08-10T23:59:59Z")).toBe("10 Aug 2026");
  });
  it("returns an em dash for blank / null / undefined / invalid input", () => {
    expect(formatDMY("")).toBe("—");
    expect(formatDMY(null)).toBe("—");
    expect(formatDMY(undefined)).toBe("—");
    expect(formatDMY("not-a-date")).toBe("—");
  });
});

describe("formatDMYRange", () => {
  it("joins start and end with an arrow", () => {
    expect(formatDMYRange("2026-07-17", "2026-07-21")).toBe("17 Jul 2026 → 21 Jul 2026");
  });
  it("collapses gracefully when a side is missing", () => {
    expect(formatDMYRange("2026-07-17", null)).toBe("17 Jul 2026");
    expect(formatDMYRange(null, "2026-07-21")).toBe("21 Jul 2026");
    expect(formatDMYRange(null, null)).toBe("—");
  });
});
