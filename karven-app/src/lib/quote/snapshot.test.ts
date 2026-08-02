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
    // Q-SD addendum: this used to assert the invented 2026-07-10. A missing start date now
    // parses to BLANK, which the builder refuses to save - the whole point of the slice.
    expect(s.startDate, "missing start date parses blank, never invented").toBe("");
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


describe("parseSnapshot tourDuration compatibility (CORE-2B B1)", () => {
  const base = { stays: [] as unknown[], tiers: [{ pax: 10, veh: "bus", pct: 0, pp: 0 }] };

  it("snapshot_new_roundtrip_tourDuration", () => {
    const s = parseSnapshot({ ...base, tourDuration: { nights: 3, source: "manual" } })!;
    expect(s.tourDuration).toEqual({ nights: 3, source: "manual" });
  });

  it("snapshot_source_preserved (manual/template/constructor/legacy)", () => {
    for (const source of ["manual", "template", "constructor", "legacy"] as const) {
      const s = parseSnapshot({ ...base, tourDuration: { nights: 5, source } })!;
      expect(s.tourDuration).toEqual({ nights: 5, source });
    }
  });

  it("snapshot_absent_tourDuration_undefined", () => {
    const s = parseSnapshot({ ...base })!;
    expect(s.tourDuration).toBeUndefined();
    expect("tourDuration" in s).toBe(false);
  });

  it("snapshot_malformed_duration_ignored (never throws, parses to undefined)", () => {
    const cases: unknown[] = [
      { nights: 4 },                     // no source
      { source: "manual" },              // no nights
      { nights: 0, source: "manual" },   // nights < 1
      { nights: 2.5, source: "manual" }, // non-integer
      { nights: 4, source: "hotel" },    // invalid source
      "not-an-object",
      42,
      null,
    ];
    for (const td of cases) {
      const s = parseSnapshot({ ...base, tourDuration: td });
      expect(s).not.toBeNull();
      expect(s!.tourDuration).toBeUndefined();
    }
  });

  it("snapshot_duration_over_30_allowed", () => {
    const s = parseSnapshot({ ...base, tourDuration: { nights: 44, source: "manual" } })!;
    expect(s.tourDuration).toEqual({ nights: 44, source: "manual" });
  });

  it("snapshot_existing_fields_unchanged", () => {
    const baseSnap = {
      startDate: "2026-08-01", market: "individual",
      stays: [{ hotelId: "h", hotelName: "H", nights: 3, board: "BB", useManual: false, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 }],
      tiers: [{ pax: 20, veh: "bus", pct: 12, pp: 0 }],
      overrides: { t0: 500 },
    };
    const without = parseSnapshot(baseSnap)!;
    const withDur = parseSnapshot({ ...baseSnap, tourDuration: { nights: 3, source: "manual" } })!;
    expect(withDur.startDate).toEqual(without.startDate);
    expect(withDur.market).toEqual(without.market);
    expect(withDur.stays).toEqual(without.stays);
    expect(withDur.lines).toEqual(without.lines);
    expect(withDur.fx).toEqual(without.fx);
    expect(withDur.leaders).toEqual(without.leaders);
    expect(withDur.tiers).toEqual(without.tiers);
    expect(withDur.overrides).toEqual(without.overrides);
    expect(without.tourDuration).toBeUndefined();
    expect(withDur.tourDuration).toEqual({ nights: 3, source: "manual" });
  });
});


describe("parseSnapshot saleRanges compatibility (S3c-1)", () => {
  const base = { stays: [] as unknown[], tiers: [{ pax: 10, veh: "bus", pct: 0, pp: 0 }] };
  const sr = {
    window: { from: "2026-07-10", to: "2026-08-10" },
    ranges: [{ from: "2026-07-10", to: "2026-07-20", results: [{ pax: 40, sell: 665 }] }],
  };

  it("snapshot_new_roundtrip_saleRanges", () => {
    const s = parseSnapshot({ ...base, saleRanges: sr })!;
    expect(s.saleRanges?.window).toEqual({ from: "2026-07-10", to: "2026-08-10" });
    expect(s.saleRanges?.ranges).toHaveLength(1);
    expect(s.saleRanges?.ranges[0].results[0]).toEqual({ pax: 40, sell: 665 });
  });

  it("snapshot_absent_saleRanges_undefined", () => {
    const s = parseSnapshot({ ...base })!;
    expect(s.saleRanges).toBeUndefined();
    expect("saleRanges" in s).toBe(false);
  });

  it("snapshot_malformed_saleRanges_ignored (never throws, parses to undefined)", () => {
    const cases: unknown[] = [
      { ranges: sr.ranges },                                   // no window
      { window: { from: "bad", to: "x" }, ranges: sr.ranges }, // bad window
      { window: sr.window, ranges: [] },                       // no usable ranges
      { window: sr.window, ranges: [{ from: "2026-07-10", to: "2026-07-20", results: [] }] }, // empty results
      "not-an-object", 42, null,
    ];
    for (const bad of cases) {
      const s = parseSnapshot({ ...base, saleRanges: bad });
      expect(s).not.toBeNull();
      expect(s!.saleRanges).toBeUndefined();
    }
  });

  it("snapshot_existing_fields_unchanged", () => {
    const baseSnap = {
      startDate: "2026-08-01", market: "individual",
      stays: [{ hotelId: "h", hotelName: "H", nights: 3, board: "BB", useManual: false, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 }],
      tiers: [{ pax: 20, veh: "bus", pct: 12, pp: 0 }],
      overrides: { t0: 500 },
    };
    const without = parseSnapshot(baseSnap)!;
    const withSR = parseSnapshot({ ...baseSnap, saleRanges: sr })!;
    expect(withSR.startDate).toEqual(without.startDate);
    expect(withSR.stays).toEqual(without.stays);
    expect(withSR.tiers).toEqual(without.tiers);
    expect(withSR.overrides).toEqual(without.overrides);
    expect(without.saleRanges).toBeUndefined();
    expect(withSR.saleRanges?.ranges).toHaveLength(1);
  });
});
