import { describe, it, expect } from "vitest";
import { deriveOptionRelease, holdsSummary, holdBinds, holdIsActive, heldRooms, type Hold } from "./holds";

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

// ── S3e-2 — the 0078 lifecycle, and the rule that protects a manually entered deadline ────────
const s = (status: string | null, release_date: string | null, rooms = 0, rooms_released = 0): Hold =>
  ({ confirmed: false, status, release_date, rooms, rooms_released });

describe("S3e-2 hold lifecycle", () => {
  it("binding = status 'held' OR legacy confirmed = true", () => {
    expect(holdBinds(s("held", "2026-07-05"))).toBe(true);
    expect(holdBinds({ confirmed: true, release_date: null, rooms: 0 })).toBe(true);
    expect(holdBinds(s("requested", "2026-07-05"))).toBe(false);
  });
  it("released / cancelled holds NEVER bind, even with legacy confirmed = true", () => {
    for (const st of ["released", "cancelled"]) {
      expect(holdBinds({ confirmed: true, status: st, release_date: "2026-06-01", rooms: 4 })).toBe(false);
      expect(holdIsActive({ confirmed: true, status: st, release_date: null, rooms: 4 })).toBe(false);
    }
    expect(deriveOptionRelease([
      { confirmed: true, status: "released", release_date: "2026-06-01", rooms: 4 },
      s("held", "2026-07-10"),
    ])).toBe("2026-07-10");
  });
  it("holds exist but none bind → null, so the caller must PRESERVE the manual date", () => {
    expect(deriveOptionRelease([s("requested", "2026-07-01"), s("cancelled", "2026-06-01")])).toBe(null);
    expect(deriveOptionRelease([s("held", null)])).toBe(null);
  });
  it("room counts are net of partially released rooms", () => {
    expect(heldRooms(s("held", null, 10, 4))).toBe(6);
    expect(heldRooms(s("held", null, 3, 9))).toBe(0);            // never negative
    const sum = holdsSummary([s("held", "2026-07-05", 10, 4), s("requested", null, 5)]);
    expect(sum.confirmedRooms).toBe(6);
    expect(sum.totalRooms).toBe(11);
    expect(sum.releasedRooms).toBe(4);
    expect(sum.derivedRelease).toBe("2026-07-05");
  });
  it("a fully released hold stops counting toward the group threshold", () => {
    const sum = holdsSummary([{ confirmed: true, status: "released", release_date: "2026-07-01", rooms: 12 }]);
    expect(sum.confirmedRooms).toBe(0);
    expect(sum.totalRooms).toBe(0);
    expect(sum.isGroup).toBe(false);
    expect(sum.belowThreshold).toBe(false);
    expect(sum.derivedRelease).toBe(null);
    // CURRENT REALITY, pinned deliberately rather than left untested. `releasedRooms` sums the
    // rooms_released COLUMN, and releaseHold sets status = 'released' without writing that column —
    // so a whole hold given back reports 0 released rooms and the "N room(s) released" chip
    // under-reports. The room the hold occupied is correctly gone from confirmedRooms/totalRooms
    // above, so no threshold or deadline decision is wrong; only the released COUNTER is. This is
    // prior owner-decided behaviour and is NOT changed in S3e-2 — the assertion exists so that
    // whoever does change it (writing rooms_released on release) is told this test encodes the old
    // number, instead of discovering the discrepancy from a user.
    expect(sum.releasedRooms).toBe(0);
  });
  it("legacy rows with no status keep the old confirmed-only behaviour", () => {
    expect(deriveOptionRelease([h(true, "2026-07-20"), h(false, "2026-07-01")])).toBe("2026-07-20");
  });
});
