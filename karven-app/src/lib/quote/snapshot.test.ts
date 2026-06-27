import { describe, it, expect } from "vitest";
import { parseSnapshot, nextVersion } from "./snapshot";

describe("parseSnapshot", () => {
  const good = {
    startDate: "2026-08-01", market: "individual",
    stays: [{ hotelId: "h", hotelName: "H", nights: 3, board: "BB", useManual: false, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 }],
    lines: [{ name: "Guide", cat: "guide", scope: "grp", units: 1, price: 100, cur: "USD", foc: false }],
    fx: { USD: 1, AZN: 1.7 },
    leaders: [{ cost: null }],
    tiers: [{ pax: 20, veh: "bus", pct: 12, pp: 0 }],
    overrides: { t0: 500 },
  };

  it("round-trips a valid snapshot", () => {
    const s = parseSnapshot(good)!;
    expect(s.startDate).toBe("2026-08-01");
    expect(s.market).toBe("individual");
    expect(s.stays[0].nights).toBe(3);
    expect(s.tiers[0].pax).toBe(20);
    expect(s.overrides.t0).toBe(500);
  });

  it("defaults missing/garbage fields without throwing", () => {
    const s = parseSnapshot({ stays: [{}], tiers: [{ pax: 10, veh: "midi", pct: 0, pp: 0 }] })!;
    expect(s.startDate).toBe("2026-07-10");
    expect(s.market).toBe("group");
    expect(s.stays[0].hotelName).toBe("Hotel");
    expect(s.stays[0].nights).toBe(1);
    expect(s.fx).toEqual({ USD: 1 });
    expect(s.leaders).toEqual([{ cost: null }]);
  });

  it("rejects non-snapshots", () => {
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot({})).toBeNull();
    expect(parseSnapshot({ stays: "x" })).toBeNull();
    expect(parseSnapshot({ stays: [], /* no tiers */ })).toBeNull();
  });
});

describe("nextVersion", () => {
  it("starts at 1 and increments past the max", () => {
    expect(nextVersion([])).toBe(1);
    expect(nextVersion([1])).toBe(2);
    expect(nextVersion([1, 2, 5])).toBe(6);
  });
});
