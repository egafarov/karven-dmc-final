import { describe, it, expect } from "vitest";
import { OPERATIONAL_TIME_ZONE, operationalToday } from "./operationalDay";

// Baku is UTC+4 with NO daylight saving (abolished 2016), so the operational day starts at
// 20:00 UTC of the previous calendar day — that boundary is what every test below walks.
describe("operationalToday — the Baku operational day", () => {
  it("the operational zone is Asia/Baku", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });
  it("returns ISO YYYY-MM-DD", () => {
    expect(operationalToday(new Date("2026-07-28T10:00:00Z"))).toBe("2026-07-28");
  });
  it("19:59:59 UTC is still the SAME day in Baku (23:59:59)", () => {
    expect(operationalToday(new Date("2026-07-28T19:59:59Z"))).toBe("2026-07-28");
  });
  it("20:00:00 UTC is already the NEXT day in Baku (midnight)", () => {
    expect(operationalToday(new Date("2026-07-28T20:00:00Z"))).toBe("2026-07-29");
  });
  it("UTC midnight is 04:00 in Baku — no day change four hours after Baku already turned", () => {
    expect(operationalToday(new Date("2026-07-29T00:00:00Z"))).toBe("2026-07-29");
  });
  it("winter behaves identically — Azerbaijan has no DST", () => {
    expect(operationalToday(new Date("2026-01-15T19:59:59Z"))).toBe("2026-01-15");
    expect(operationalToday(new Date("2026-01-15T20:00:01Z"))).toBe("2026-01-16");
  });
  it("month and year roll correctly at the Baku boundary", () => {
    expect(operationalToday(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01");
    expect(operationalToday(new Date("2026-02-28T20:00:00Z"))).toBe("2026-03-01"); // 2026 is not a leap year
  });
});
