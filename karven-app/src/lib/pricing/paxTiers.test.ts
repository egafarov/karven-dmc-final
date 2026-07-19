// S3 — pax-tier hierarchy tests: the EXACT eight-row ladder (LEG-008), the resolution
// precedence + origin metadata (LEG-009), strict row validation, shared row ops
// (reorder/duplicate/remove with "t<i>" override remapping), purity, and monetary pins
// proving the engine outputs for the new DEMO ladder are deterministic.
import { describe, it, expect } from "vitest";
import {
  GLOBAL_PAX_TIER_LADDER, PAX_TIERS_ORIGINS, PAX_TIERS_ORIGIN_LABEL, isPaxTiersOrigin,
  resolvePaxTiers, coercePaxTierRow, parsePartnerPaxTiers, validatePartnerPaxTiersInput,
  addTierRow, removeTierRow, duplicateTierRow, moveTierRow, PAX_TIERS_MAX,
} from "./paxTiers";
import { netCost, sell, type Tier } from "./engine";
import { DEMO_INPUT } from "../../app/pricing/demoInput";
import { DEFAULT_TIERS } from "../settings/config";
import { parseSnapshot } from "../quote/snapshot";

const T = (pax: number, veh: Tier["veh"], pct = 0, pp = 0, note?: string): Tier =>
  ({ pax, veh, pct, pp, ...(note ? { note } : {}) });

describe("S3 LEG-008 — the exact eight-row global ladder", () => {
  it("1: has EXACTLY eight rows", () => {
    expect(GLOBAL_PAX_TIER_LADDER.length).toBe(8);
  });

  it("2+3: exact order, pax, vehicle and note values (Coach=bus vocabulary)", () => {
    expect(GLOBAL_PAX_TIER_LADDER.map((t) => [t.pax, t.veh, t.note])).toEqual([
      [40, "bus", "Coach"], [35, "bus", "Coach"], [30, "bus", "Coach"], [25, "bus", "Coach"],
      [20, "midi", "Midi"], [15, "midi", "Midi"], [10, "midi", "Midi"], [10, "sprinter", "Sprinter"],
    ]);
    // owner markup fill (option A, 2026-07-16) — previously approved 4 values preserved
    expect(GLOBAL_PAX_TIER_LADDER.map((t) => t.pct)).toEqual([11, 11.5, 12, 13, 14, 15, 16, 17]);
    expect(GLOBAL_PAX_TIER_LADDER.every((t) => t.pp === 0)).toBe(true);
  });

  it("4: BOTH 10+1 rows are present and distinct (midi vs sprinter)", () => {
    const tens = GLOBAL_PAX_TIER_LADDER.filter((t) => t.pax === 10);
    expect(tens.length).toBe(2);
    expect(tens.map((t) => t.veh).sort()).toEqual(["midi", "sprinter"]);
  });

  it("ladder is deep-frozen and is the SAME source for Settings defaults + DEMO fixture", () => {
    expect(Object.isFrozen(GLOBAL_PAX_TIER_LADDER)).toBe(true);
    expect(Object.isFrozen(GLOBAL_PAX_TIER_LADDER[0])).toBe(true);
    expect(DEFAULT_TIERS).toBe(GLOBAL_PAX_TIER_LADDER);
    expect(DEMO_INPUT.tiers).toEqual([...GLOBAL_PAX_TIER_LADDER]);
  });
});

describe("S3 LEG-009 — resolvePaxTiers precedence + origin", () => {
  const G = [T(40, "bus", 11)];
  const P = [T(25, "midi", 9), T(25, "midi", 9)]; // duplicates on purpose
  const Q = [T(12, "sprinter", 22)];

  it("5: no partner / no override → global (deep copy)", () => {
    const r = resolvePaxTiers({ globalDefault: G });
    expect(r.origin).toBe("global");
    expect(r.tiers).toEqual(G);
    expect(r.tiers).not.toBe(G);
    expect(r.tiers[0]).not.toBe(G[0]);
  });

  it("6: partner setup COMPLETELY replaces global", () => {
    const r = resolvePaxTiers({ globalDefault: G, partnerSetup: P });
    expect(r.origin).toBe("partner");
    expect(r.tiers).toEqual(P);
  });

  it("7: quotation override COMPLETELY replaces partner AND global", () => {
    const r = resolvePaxTiers({ globalDefault: G, partnerSetup: P, quotationOverride: Q });
    expect(r.origin).toBe("quotation");
    expect(r.tiers).toEqual(Q);
  });

  it("8: empty/missing levels are ABSENT (null/undefined/[] all inherit)", () => {
    expect(resolvePaxTiers({ globalDefault: G, partnerSetup: null }).origin).toBe("global");
    expect(resolvePaxTiers({ globalDefault: G, partnerSetup: [] }).origin).toBe("global");
    expect(resolvePaxTiers({ globalDefault: G, partnerSetup: P, quotationOverride: [] }).origin).toBe("partner");
    expect(resolvePaxTiers({ globalDefault: G, partnerSetup: undefined, quotationOverride: undefined }).origin).toBe("global");
  });

  it("9+10: array order and duplicate rows are preserved verbatim", () => {
    const messy = [T(10, "sprinter", 17), T(40, "bus", 11), T(10, "sprinter", 17)];
    const r = resolvePaxTiers({ globalDefault: G, quotationOverride: messy });
    expect(r.tiers).toEqual(messy);
  });

  it("11: never mutates its inputs (frozen inputs, byte-identical after)", () => {
    const g = Object.freeze([Object.freeze(T(40, "bus", 11))]);
    const p = Object.freeze([Object.freeze(T(25, "midi", 9))]);
    const before = JSON.stringify({ g, p });
    expect(() => resolvePaxTiers({ globalDefault: g, partnerSetup: p })).not.toThrow();
    resolvePaxTiers({ globalDefault: g, partnerSetup: p });
    expect(JSON.stringify({ g, p })).toBe(before);
  });

  it("12: origin metadata vocabulary is frozen and guarded", () => {
    expect([...PAX_TIERS_ORIGINS]).toEqual(["global", "partner", "quotation"]);
    expect(PAX_TIERS_ORIGIN_LABEL.partner).toBe("Partner default");
    expect(isPaxTiersOrigin("partner")).toBe(true);
    expect(isPaxTiersOrigin("PARTNER")).toBe(false);
    expect(isPaxTiersOrigin(null)).toBe(false);
  });
});

describe("S3 — strict row validation (partner setups)", () => {
  it("coercePaxTierRow: valid row kept; junk rejected", () => {
    expect(coercePaxTierRow({ pax: 25, veh: "bus", pct: 13, pp: 0, note: " Coach " })).toEqual(T(25, "bus", 13, 0, "Coach"));
    expect(coercePaxTierRow({ pax: 0, veh: "bus", pct: 1, pp: 0 })).toBeNull();
    expect(coercePaxTierRow({ pax: 10, veh: "zeppelin", pct: 1, pp: 0 })).toBeNull();
    expect(coercePaxTierRow({ pax: 10, veh: "bus", pct: 101, pp: 0 })).toBeNull();
    expect(coercePaxTierRow("junk")).toBeNull();
  });

  it("parsePartnerPaxTiers: null/[]/non-array → null (inherit); valid rows kept in order", () => {
    expect(parsePartnerPaxTiers(null)).toBeNull();
    expect(parsePartnerPaxTiers(undefined)).toBeNull();
    expect(parsePartnerPaxTiers([])).toBeNull();
    expect(parsePartnerPaxTiers("x")).toBeNull();
    expect(parsePartnerPaxTiers([{ pax: 10, veh: "midi", pct: 1, pp: 0 }, "junk", { pax: 20, veh: "bus", pct: 2, pp: 0 }]))
      .toEqual([T(10, "midi", 1), T(20, "bus", 2)]);
  });

  it("validatePartnerPaxTiersInput: write-path rejects instead of silently dropping", () => {
    expect(validatePartnerPaxTiersInput(null)).toBeNull();
    expect(validatePartnerPaxTiersInput([T(10, "midi", 1)])).toEqual([T(10, "midi", 1)]);
    expect(() => validatePartnerPaxTiersInput([])).toThrow(/at least one row/i);
    expect(() => validatePartnerPaxTiersInput([{ pax: -1, veh: "bus", pct: 0, pp: 0 }])).toThrow(/row 1/i);
    expect(() => validatePartnerPaxTiersInput(Array.from({ length: PAX_TIERS_MAX + 1 }, () => T(10, "midi")))).toThrow(/at most/i);
  });
});

describe("S3 — shared row ops keep the t<i> sell overrides aligned", () => {
  const base = {
    tiers: [T(40, "bus", 11), T(30, "bus", 12), T(10, "sprinter", 17)],
    overrides: { t0: 700, t2: 300 },
  };

  it("removeTierRow drops the row's override and shifts higher keys down", () => {
    const r = removeTierRow(base, 1);
    expect(r.tiers.map((t) => t.pax)).toEqual([40, 10]);
    expect(r.overrides).toEqual({ t0: 700, t1: 300 });
  });

  it("duplicateTierRow inserts an identical copy at i+1 WITHOUT its own override; higher keys shift up", () => {
    const r = duplicateTierRow(base, 0);
    expect(r.tiers.map((t) => t.pax)).toEqual([40, 40, 30, 10]);
    expect(r.tiers[1]).toEqual(r.tiers[0]);
    expect(r.tiers[1]).not.toBe(r.tiers[0]);
    expect(r.overrides).toEqual({ t0: 700, t3: 300 });
  });

  it("moveTierRow swaps rows AND their overrides; out-of-range is a no-op", () => {
    const r = moveTierRow(base, 0, 1);
    expect(r.tiers.map((t) => t.pax)).toEqual([30, 40, 10]);
    expect(r.overrides).toEqual({ t1: 700, t2: 300 });
    expect(moveTierRow(base, 0, -1).tiers.map((t) => t.pax)).toEqual([40, 30, 10]);
    expect(moveTierRow(base, 2, 1).overrides).toEqual(base.overrides);
  });

  it("addTierRow appends (custom row supported) and copies state", () => {
    const r = addTierRow(base, T(23, "midi", 5));
    expect(r.tiers.length).toBe(4);
    expect(r.tiers[3]).toEqual(T(23, "midi", 5));
    expect(r.overrides).toEqual(base.overrides);
  });

  it("ops never mutate their input state", () => {
    const frozen = Object.freeze({
      tiers: Object.freeze([Object.freeze(T(40, "bus", 11)), Object.freeze(T(10, "midi", 16))]),
      overrides: Object.freeze({ t0: 500 }),
    });
    const before = JSON.stringify(frozen);
    expect(() => {
      removeTierRow(frozen, 0); duplicateTierRow(frozen, 1); moveTierRow(frozen, 0, 1); addTierRow(frozen);
    }).not.toThrow();
    expect(JSON.stringify(frozen)).toBe(before);
  });
});

describe("S3 — snapshot round-trip of the explicit tiersOrigin marker", () => {
  const snapBase = { stays: [], tiers: [{ pax: 10, veh: "midi", pct: 0, pp: 0 }] };

  it("valid origin survives parse; garbage/absent parses to undefined (legacy compatible)", () => {
    expect(parseSnapshot({ ...snapBase, tiersOrigin: "partner" })!.tiersOrigin).toBe("partner");
    expect(parseSnapshot({ ...snapBase, tiersOrigin: "quotation" })!.tiersOrigin).toBe("quotation");
    expect(parseSnapshot({ ...snapBase, tiersOrigin: "hacked" })!.tiersOrigin).toBeUndefined();
    expect(parseSnapshot(snapBase)!.tiersOrigin).toBeUndefined();
  });

  it("legacy snapshot rows load byte-identically (order + duplicates preserved)", () => {
    const legacy = { stays: [], tiers: [
      { pax: 10, veh: "sprinter", pct: 17, pp: 0 }, { pax: 40, veh: "bus", pct: 11, pp: 0 }, { pax: 10, veh: "sprinter", pct: 17, pp: 0 },
    ] };
    const s = parseSnapshot(legacy)!;
    expect(s.tiers.map((t) => [t.pax, t.veh])).toEqual([[10, "sprinter"], [40, "bus"], [10, "sprinter"]]);
  });
});

describe("S3 — monetary pins for the eight-row DEMO ladder (engine untouched)", () => {
  it("tier0 (40+1 Coach, 11%) keeps the PRE-S3 computed numbers — same input row, same output", () => {
    // net 592.28 matches the long-standing engine.test PROTO pin for the identical 40/bus/11% row;
    // 657.44 is the engine's computed sell for it (the historical "658" was a manual override).
    expect(netCost(DEMO_INPUT.tiers[0], DEMO_INPUT)).toBeCloseTo(592.28, 2);
    expect(sell(0, DEMO_INPUT)).toBeCloseTo(657.44, 2);
  });

  it("all eight rows produce deterministic pinned net/sell values", () => {
    const nets = DEMO_INPUT.tiers.map((t) => Number(netCost(t, DEMO_INPUT).toFixed(2)));
    const sells = DEMO_INPUT.tiers.map((_, i) => Number(sell(i, DEMO_INPUT).toFixed(2)));
    expect(nets).toEqual([592.28, 608.55, 630.25, 660.62, 668.68, 732.11, 858.97, 813.97]);
    expect(sells).toEqual([657.44, 678.54, 705.88, 746.5, 762.3, 841.93, 996.41, 952.35]);
  });
});
