import { describe, it, expect } from "vitest";
import { suggestPartnerCode, applyCommission, creditCheck } from "./terms";

describe("suggestPartnerCode", () => {
  it("first three letters, uppercased", () => {
    expect(suggestPartnerCode("Wonder Travel")).toBe("WON");
    expect(suggestPartnerCode("göktürk tours")).toBe("GKT"); // non-ascii stripped
  });
  it("pads short names and falls back", () => {
    expect(suggestPartnerCode("Li")).toBe("LIX");
    expect(suggestPartnerCode("123")).toBe("PRT");
  });
  it("avoids collisions with a numeric suffix", () => {
    expect(suggestPartnerCode("Wonder", ["WON"])).toBe("WON2");
    expect(suggestPartnerCode("Wonder", ["WON", "WON2"])).toBe("WON3");
  });
});

describe("applyCommission", () => {
  it("splits gross into commission + net", () => {
    expect(applyCommission(1000, 12)).toEqual({ commission: 120, net: 880 });
  });
  it("rounds to cents and clamps pct", () => {
    expect(applyCommission(99.99, 10)).toEqual({ commission: 10, net: 89.99 });
    expect(applyCommission(100, 250)).toEqual({ commission: 100, net: 0 }); // clamp 100%
    expect(applyCommission(100, -5)).toEqual({ commission: 0, net: 100 });   // clamp 0%
  });
});

describe("creditCheck", () => {
  it("no limit => unlimited", () => {
    expect(creditCheck(0, 5000, 2000)).toEqual({ over: false, available: null, unlimited: true });
    expect(creditCheck(null, 5000, 2000).unlimited).toBe(true);
  });
  it("flags over-limit and reports available", () => {
    expect(creditCheck(10000, 8000, 1500)).toEqual({ over: false, available: 2000, unlimited: false });
    expect(creditCheck(10000, 8000, 2500)).toEqual({ over: true, available: 2000, unlimited: false });
  });
});
