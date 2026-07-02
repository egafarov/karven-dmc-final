import { describe, it, expect } from "vitest";
import { parseTenantConfig, fxForNewQuote, EMPTY_TENANT_CONFIG } from "./config";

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
