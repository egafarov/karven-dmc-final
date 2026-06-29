import { describe, it, expect } from "vitest";
import { nonNeg, clampPct, cap, saleCcy, oneOf } from "./validate";

describe("validate helpers", () => {
  it("nonNeg: negatives/NaN → 0", () => {
    expect(nonNeg(50)).toBe(50);
    expect(nonNeg(-5)).toBe(0);
    expect(nonNeg("abc")).toBe(0);
    expect(nonNeg(undefined)).toBe(0);
  });
  it("clampPct: clamps to 0..100", () => {
    expect(clampPct(12)).toBe(12);
    expect(clampPct(-3)).toBe(0);
    expect(clampPct(250)).toBe(100);
  });
  it("cap: trims and limits length", () => {
    expect(cap("  hi  ")).toBe("hi");
    expect(cap("x".repeat(20), 5)).toBe("xxxxx");
    expect(cap(null)).toBe("");
  });
  it("saleCcy: only USD/EUR", () => {
    expect(saleCcy("EUR")).toBe("EUR");
    expect(saleCcy("eur")).toBe("EUR");
    expect(saleCcy("AZN")).toBe("USD");
    expect(saleCcy(undefined)).toBe("USD");
  });
  it("oneOf: whitelist or fallback", () => {
    expect(oneOf("on_site", ["on_site", "operator_sold"], "on_site")).toBe("on_site");
    expect(oneOf("evil", ["on_site", "operator_sold"], "on_site")).toBe("on_site");
  });
});
