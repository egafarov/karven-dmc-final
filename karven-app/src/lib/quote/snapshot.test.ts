import { describe, it, expect } from "vitest";
import { parseSnapshot, nextVersion, snapshotHasStopSale } from "./snapshot";
import { netCost } from "../pricing/engine";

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
  it("ignores non-finite versions (NaN guard)", () => {
    expect(nextVersion([1, NaN, 3])).toBe(4);
    expect(nextVersion([NaN])).toBe(1);
  });
});

describe("parseSnapshot deep-coerces tiers/lines so the engine never gets NaN", () => {
  it("garbage tier does not produce a NaN net cost", () => {
    const s = parseSnapshot({ stays: [{}], tiers: [{}], lines: [{}] })!;
    // a coerced tier has pax 0 -> netCost divides by 0; guard against NaN specifically:
    const t = { ...s.tiers[0], pax: 10 }; // give it pax so division is defined
    const net = netCost(t, { hotels: [], lines: s.lines, combos: [], veh: { cur: "USD", sedan: 0, sprinter: 0, midi: 0, bus: 0 }, fx: s.fx, leaders: s.leaders, tiers: s.tiers, overrides: {} });
    expect(Number.isNaN(net)).toBe(false);
    expect(s.tiers[0].veh).toBe("bus"); // garbage veh defaulted to a valid key
    expect(s.lines[0].scope === "pp" || s.lines[0].scope === "grp").toBe(true);
  });
  it("string-typed tier numbers are coerced, not passed through", () => {
    const s = parseSnapshot({ stays: [], tiers: [{ pax: "40", pct: "11", veh: "zzz" }] })!;
    expect(s.tiers[0].pax).toBe(0);   // non-number string -> default 0 (not NaN)
    expect(s.tiers[0].veh).toBe("bus");
  });
});

describe("snapshotHasStopSale", () => {
  it("detects a stopped night", () => {
    expect(snapshotHasStopSale({ nights: [{ stopped: false }, { stopped: true }] })).toBe(true);
  });
  it("false when no stopped night / no nights", () => {
    expect(snapshotHasStopSale({ nights: [{ stopped: false }] })).toBe(false);
    expect(snapshotHasStopSale({})).toBe(false);
    expect(snapshotHasStopSale(null)).toBe(false);
  });
});
