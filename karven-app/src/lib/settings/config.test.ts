import { describe, it, expect } from "vitest";
import {
  parseTenantConfig, fxForNewQuote, EMPTY_TENANT_CONFIG, coerceDocLines, coerceConfigTiers, leadersToRows,
  DEFAULT_VALIDITY_DAYS, DEFAULT_CHILD_POLICY, DEFAULT_PACKAGE_EXCLUDES, DOC_LINE_LEN_MAX, DOC_LINES_MAX,
  DEFAULT_TIERS, DEFAULT_LEADERS, TIERS_MAX,
} from "./config";
import { DEMO_INPUT } from "../../app/pricing/demoInput";
import { netCost, sell } from "../pricing/engine";

const DEMO_FX = { USD: 1, AZN: 1.7, GEL: 2.7, AMD: 387, EUR: 0.92 };

describe("parseTenantConfig", () => {
  it("parses valid fxDefaults, uppercasing keys", () => {
    const c = parseTenantConfig({ fxDefaults: { usd: 1, azn: 1.7, GEL: 2.7 } });
    expect(c.fxDefaults).toEqual({ USD: 1, AZN: 1.7, GEL: 2.7 });
  });
  it("drops junk rates and bad currency codes", () => {
    const c = parseTenantConfig({ fxDefaults: { AZN: "1.7", GEL: -2, AMD: 0, EURO: 1, X: 5, TRY: NaN, EUR: 0.92 } });
    expect(c.fxDefaults).toEqual({ AZN: 1.7, EUR: 0.92 }); // numeric-string coerced; -/0/NaN/bad-codes dropped
  });
  it("tolerates junk/missing config → empty defaults", () => {
    expect(parseTenantConfig(null)).toEqual(EMPTY_TENANT_CONFIG);
    expect(parseTenantConfig("junk")).toEqual(EMPTY_TENANT_CONFIG);
    expect(parseTenantConfig({})).toEqual(EMPTY_TENANT_CONFIG);
    expect(parseTenantConfig({ fxDefaults: "junk" })).toEqual(EMPTY_TENANT_CONFIG);
    expect(parseTenantConfig({ unknownSection: 1 })).toEqual(EMPTY_TENANT_CONFIG); // future keys ignored, not fatal
  });
});

describe("A2-S1 — quoteDefaults / documentDefaults", () => {
  it("missing/empty config → validity 30 + current hardcoded text fallbacks", () => {
    for (const raw of [null, {}, "junk", { fxDefaults: { USD: 1 } }]) {
      const c = parseTenantConfig(raw);
      expect(c.quoteDefaults.validityDays).toBe(DEFAULT_VALIDITY_DAYS);
      expect(c.documentDefaults.childPolicy).toEqual([...DEFAULT_CHILD_POLICY]);
      expect(c.documentDefaults.packageExcludes).toEqual([...DEFAULT_PACKAGE_EXCLUDES]);
    }
    expect(DEFAULT_VALIDITY_DAYS).toBe(30); // owner Q3
  });
  it("valid values parsed; partial config merges safely; fxDefaults unaffected", () => {
    const c = parseTenantConfig({
      fxDefaults: { AZN: 1.7 },
      quoteDefaults: { validityDays: 21 },
      documentDefaults: { childPolicy: [" Line A ", "", "Line B"] }, // excludes absent
    });
    expect(c.quoteDefaults.validityDays).toBe(21);
    expect(c.documentDefaults.childPolicy).toEqual(["Line A", "Line B"]); // trimmed, blanks removed
    expect(c.documentDefaults.packageExcludes).toEqual([...DEFAULT_PACKAGE_EXCLUDES]);
    expect(c.fxDefaults).toEqual({ AZN: 1.7 });
  });
  it("invalid / out-of-range validity falls back to 30", () => {
    for (const v of [0, -5, 121, 3.5, "abc", null, NaN]) {
      expect(parseTenantConfig({ quoteDefaults: { validityDays: v } }).quoteDefaults.validityDays).toBe(30);
    }
    expect(parseTenantConfig({ quoteDefaults: { validityDays: 1 } }).quoteDefaults.validityDays).toBe(1);
    expect(parseTenantConfig({ quoteDefaults: { validityDays: 120 } }).quoteDefaults.validityDays).toBe(120);
  });
  it("line caps enforced (300 chars, 10 lines); junk lines coerced; all-blank → fallback", () => {
    const long = "x".repeat(500);
    const many = Array.from({ length: 15 }, (_, i) => `L${i}`);
    expect(coerceDocLines([long], DEFAULT_CHILD_POLICY)[0].length).toBe(DOC_LINE_LEN_MAX);
    expect(coerceDocLines(many, DEFAULT_CHILD_POLICY).length).toBe(DOC_LINES_MAX);
    expect(coerceDocLines(["", "  "], DEFAULT_CHILD_POLICY)).toEqual([...DEFAULT_CHILD_POLICY]);
    expect(coerceDocLines("junk", DEFAULT_PACKAGE_EXCLUDES)).toEqual([...DEFAULT_PACKAGE_EXCLUDES]);
    expect(coerceDocLines([42, "ok"], DEFAULT_CHILD_POLICY)).toEqual(["42", "ok"]);
  });
  it("input object is not mutated; unknown future keys tolerated", () => {
    const raw = { fxDefaults: { USD: 1 }, quoteDefaults: { validityDays: 45, futureKey: true }, somethingElse: { a: 1 } };
    const frozen = structuredClone(raw);
    parseTenantConfig(raw);
    expect(raw).toEqual(frozen);
  });
});

describe("A2-S2 — commercial defaults (leaders + tier ladder)", () => {
  it("REGRESSION: parse({}) deep-equals current DEMO_INPUT tiers + leaders behavior", () => {
    const c = parseTenantConfig({});
    expect(c.quoteDefaults.tiers).toEqual(DEMO_INPUT.tiers);
    expect(leadersToRows(c.quoteDefaults.leaders)).toEqual(DEMO_INPUT.leaders);
    expect(DEFAULT_LEADERS).toBe(1); // owner Q3
    // and via the engine: identical inputs ⇒ identical pricing output
    const mk = (tiers: typeof DEMO_INPUT.tiers, leaders: typeof DEMO_INPUT.leaders) =>
      ({ ...DEMO_INPUT, tiers, leaders });
    const a = mk(DEMO_INPUT.tiers, DEMO_INPUT.leaders);
    const b = mk(c.quoteDefaults.tiers, leadersToRows(c.quoteDefaults.leaders));
    expect(netCost(b.tiers[0], b)).toBe(netCost(a.tiers[0], a));
    expect(sell(0, b)).toBe(sell(0, a));
  });
  it("leaders bounds: 0 and 10 accepted; invalid/out-of-range → 1", () => {
    expect(parseTenantConfig({ quoteDefaults: { leaders: 0 } }).quoteDefaults.leaders).toBe(0);
    expect(parseTenantConfig({ quoteDefaults: { leaders: 10 } }).quoteDefaults.leaders).toBe(10);
    for (const v of [-1, 11, 2.5, "x", null, NaN]) {
      expect(parseTenantConfig({ quoteDefaults: { leaders: v } }).quoteDefaults.leaders).toBe(1);
    }
  });
  it("valid configured ladder parsed in order; note trimmed/capped", () => {
    const c = parseTenantConfig({ quoteDefaults: { tiers: [
      { pax: 25, veh: "bus", pct: 20, pp: 5, note: "  23+1 FOC  " },
      { pax: 12, veh: "sprinter", pct: 25, pp: 0, note: "x".repeat(100) },
    ] } });
    expect(c.quoteDefaults.tiers).toEqual([
      { pax: 25, veh: "bus", pct: 20, pp: 5, note: "23+1 FOC" },
      { pax: 12, veh: "sprinter", pct: 25, pp: 0, note: "x".repeat(60) },
    ]);
  });
  it("invalid rows dropped (bad pax/veh/pct/pp); all-invalid → built-in ladder", () => {
    const bad = [
      { pax: 0, veh: "bus", pct: 10, pp: 0 },        // pax < 1
      { pax: 501, veh: "bus", pct: 10, pp: 0 },      // pax > 500
      { pax: 10, veh: "tank", pct: 10, pp: 0 },      // bad veh
      { pax: 10, veh: "bus", pct: 101, pp: 0 },      // pct > 100
      { pax: 10, veh: "bus", pct: -1, pp: 0 },       // pct < 0
      { pax: 10, veh: "bus", pct: 10, pp: 10001 },   // pp > 10000
      "junk", null,
    ];
    expect(coerceConfigTiers(bad)).toEqual(DEFAULT_TIERS);
    const mixed = [...bad, { pax: 15, veh: "midi", pct: 18, pp: 0 }];
    expect(coerceConfigTiers(mixed)).toEqual([{ pax: 15, veh: "midi", pct: 18, pp: 0 }]);
    expect(coerceConfigTiers("junk")).toEqual(DEFAULT_TIERS);
  });
  it(">10 rows truncated; min 1 kept", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ pax: i + 1, veh: "bus", pct: 10, pp: 0 }));
    const out = coerceConfigTiers(many);
    expect(out.length).toBe(TIERS_MAX);
    expect(out[0].pax).toBe(1); // order preserved
  });
  it("S2 parsing leaves fxDefaults / validityDays / documentDefaults untouched; input not mutated", () => {
    const raw = {
      fxDefaults: { AZN: 1.7 },
      quoteDefaults: { validityDays: 21, leaders: 2, tiers: [{ pax: 20, veh: "bus", pct: 15, pp: 0 }], futureKey: 1 },
      documentDefaults: { childPolicy: ["A"] },
    };
    const frozen = structuredClone(raw);
    const c = parseTenantConfig(raw);
    expect(c.fxDefaults).toEqual({ AZN: 1.7 });
    expect(c.quoteDefaults.validityDays).toBe(21);
    expect(c.quoteDefaults.leaders).toBe(2);
    expect(c.documentDefaults.childPolicy).toEqual(["A"]);
    expect(raw).toEqual(frozen);
  });
});

describe("fxForNewQuote", () => {
  it("empty config → hardcoded fallback (D12: behavior unchanged)", () => {
    expect(fxForNewQuote(EMPTY_TENANT_CONFIG, DEMO_FX)).toEqual(DEMO_FX);
  });
  it("configured defaults win over the fallback", () => {
    const c = parseTenantConfig({ fxDefaults: { USD: 1, AZN: 1.72, GEL: 2.65 } });
    expect(fxForNewQuote(c, DEMO_FX)).toEqual({ USD: 1, AZN: 1.72, GEL: 2.65 });
  });
  it("USD is always forced to 1 (engine base)", () => {
    const c = parseTenantConfig({ fxDefaults: { USD: 2, AZN: 1.7 } });
    expect(fxForNewQuote(c, DEMO_FX).USD).toBe(1);
  });
  it("returns copies — mutating the result never touches config/fallback", () => {
    const c = parseTenantConfig({ fxDefaults: { USD: 1, AZN: 1.7 } });
    const out = fxForNewQuote(c, DEMO_FX);
    out.AZN = 99;
    expect(c.fxDefaults.AZN).toBe(1.7);
    expect(DEMO_FX.AZN).toBe(1.7);
  });
});
