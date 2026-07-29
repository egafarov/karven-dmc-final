import { describe, it, expect } from "vitest";
import { deriveOptionRelease, holdsSummary, holdBinds, holdIsActive, heldRooms, holdNamesDeadline, type Hold } from "./holds";

// `rooms` defaults to ONE, not nought. Since HOLD-SEED-0-ROOMS[A] a hold standing on zero rooms
// names no deadline (holdNamesDeadline), so a helper that defaulted to 0 would quietly turn every
// deadline expectation below into a test of the empty case — all of them passing for the wrong
// reason. A hold under test holds a room unless a test says otherwise; the zero case is exercised
// deliberately, by name, in the HOLD-SEED-0-ROOMS block at the end of this file.
const h = (confirmed: boolean, release_date: string | null, rooms = 1): Hold => ({ confirmed, release_date, rooms });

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
// Same reason as `h` above: one room by default, so a lifecycle test measures the lifecycle.
const s = (status: string | null, release_date: string | null, rooms = 1, rooms_released = 0): Hold =>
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

// ── HOLD-SEED-0-ROOMS[A] — a hold that holds nothing names no deadline ────────────────────────
// Two shapes an operator really produces: a SEED row confirmed at 0 rooms, and a real allotment
// released room-by-room to 0 while the status still reads 'held'. Both used to name the
// reservation's option-release deadline and keep a release-overdue alarm running for hotel space
// that had already gone back.
const zero = (over: Partial<Hold> = {}): Hold =>
  ({ confirmed: false, status: "held", release_date: "2026-07-05", rooms: 0, ...over });

describe("HOLD-SEED-0-ROOMS: zero rooms held, zero deadline named", () => {
  it("a SEED hold confirmed at 0 rooms names no deadline", () => {
    expect(holdNamesDeadline(zero())).toBe(false);
    expect(deriveOptionRelease([zero()])).toBe(null);
    expect(holdsSummary([zero()]).derivedRelease).toBe(null);
  });

  it("an allotment released room-by-room down to 0 stops naming one, status notwithstanding", () => {
    const emptied = zero({ rooms: 20, rooms_released: 20 });
    expect(heldRooms(emptied)).toBe(0);
    expect(holdNamesDeadline(emptied)).toBe(false);
    expect(deriveOptionRelease([emptied])).toBe(null);
    // …while one room still standing keeps the deadline alive: the rule is "nothing held", not
    // "something was given back".
    const almost = zero({ rooms: 20, rooms_released: 19 });
    expect(holdNamesDeadline(almost)).toBe(true);
    expect(deriveOptionRelease([almost])).toBe("2026-07-05");
  });

  it("legacy confirmed = true with no rooms names no deadline either", () => {
    expect(holdNamesDeadline({ confirmed: true, release_date: "2026-06-01", rooms: 0 })).toBe(false);
    expect(deriveOptionRelease([{ confirmed: true, release_date: "2026-06-01", rooms: 0 }])).toBe(null);
  });

  it("an empty hold never masks a real one — the earliest ROOMS-CARRYING date wins", () => {
    // The empty row carries the EARLIEST date, so before this rule it won and pulled the whole
    // reservation's deadline forward onto space nobody held.
    expect(deriveOptionRelease([
      zero({ release_date: "2026-06-01" }),
      zero({ release_date: "2026-07-10", rooms: 5 }),
    ])).toBe("2026-07-10");
  });

  it("holdBinds is UNCHANGED — the authorization guards still read the lifecycle alone", () => {
    // This is the regression guard for the fix itself. holdGuards.unholdAction() calls holdBinds()
    // with a hard-coded rooms: 0 because it judges a STATUS transition; if the room test were ever
    // folded into holdBinds(), that guard would see every row as non-binding and a Regular could
    // take a confirmed allotment out of 'held' as an ordinary edit. Keep these two apart.
    expect(holdBinds(zero())).toBe(true);
    expect(holdBinds({ confirmed: true, status: "held", release_date: null, rooms: 0 })).toBe(true);
    expect(holdNamesDeadline(zero())).toBe(false);
  });

  it("released / cancelled still lose on the lifecycle, whatever their room count says", () => {
    for (const st of ["released", "cancelled"])
      expect(holdNamesDeadline({ confirmed: true, status: st, release_date: "2026-06-01", rooms: 9 })).toBe(false);
    // and a waiting hold with real rooms is still only an ask
    expect(holdNamesDeadline({ confirmed: false, status: "requested", release_date: "2026-06-01", rooms: 9 })).toBe(false);
  });

  it("room COUNTS are untouched — only the deadline changed", () => {
    // holdsSummary already counted an empty hold as zero rooms; the fix must not move these.
    // The emptied hold deliberately carries the EARLIER date, so derivedRelease can only come out
    // as the later one if the empty row really was skipped — with both rows on the same date this
    // assertion would pass under the OLD rule too, and prove nothing.
    const sum = holdsSummary([
      zero({ rooms: 20, rooms_released: 20, release_date: "2026-06-01" }),
      zero({ rooms: 4 }),
    ]);
    expect(sum.confirmedRooms).toBe(4);
    expect(sum.totalRooms).toBe(4);
    expect(sum.releasedRooms).toBe(20);
    expect(sum.derivedRelease).toBe("2026-07-05");   // named by the 4-room hold, not the empty one
  });
});
