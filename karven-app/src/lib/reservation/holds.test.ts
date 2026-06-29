import { describe, it, expect } from "vitest";
import { deriveOptionRelease, holdsSummary, type Hold } from "./holds";

const h = (confirmed: boolean, release_date: string | null, rooms = 0): Hold => ({ confirmed, release_date, rooms });

describe("hold rules", () => {
  it("deriveOptionRelease: earliest CONFIRMED release date wins", () => {
    expect(deriveOptionRelease([h(true, "2026-07-20"), h(true, "2026-07-05"), h(true, "2026-07-12")])).toBe("2026-07-05");
  });
  it("deriveOptionRelease: ignores unconfirmed holds even if earlier", () => {
    expect(deriveOptionRelease([h(false, "2026-06-30"), h(true, "2026-07-10")])).toBe("2026-07-10");
  });
  it("deriveOptionRelease: null when no confirmed holds with a date", () => {
    expect(deriveOptionRelease([h(false, "2026-07-01"), h(true, null)])).toBe(null);
    expect(deriveOptionRelease([])).toBe(null);
  });

  it("holdsSummary: counts rooms and flags a group at/above threshold", () => {
    const s = holdsSummary([h(true, "2026-07-05", 8), h(true, "2026-07-09", 4), h(false, null, 3)]);
    expect(s.derivedRelease).toBe("2026-07-05");
    expect(s.confirmedRooms).toBe(12);
    expect(s.totalRooms).toBe(15);
    expect(s.isGroup).toBe(true);
    expect(s.belowThreshold).toBe(false);
  });
  it("holdsSummary: warns when held rooms are below the group threshold", () => {
    const s = holdsSummary([h(true, "2026-07-05", 6)]);
    expect(s.isGroup).toBe(false);
    expect(s.belowThreshold).toBe(true);
  });
  it("holdsSummary: custom threshold", () => {
    expect(holdsSummary([h(true, "2026-07-05", 6)], 5).isGroup).toBe(true);
  });
});
