import { describe, it, expect } from "vitest";
import {
  parseTenantConfig, fxForNewQuote, EMPTY_TENANT_CONFIG, coerceDocLines,
  DEFAULT_VALIDITY_DAYS, DEFAULT_CHILD_POLICY, DEFAULT_PACKAGE_EXCLUDES, DOC_LINE_LEN_MAX, DOC_LINES_MAX,
} from "./config";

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
