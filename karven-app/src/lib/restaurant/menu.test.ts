import { describe, it, expect } from "vitest";
import { menuPriceForPax, guideMealFree, menuExpired } from "./menu";

const setA = { cost_pp: 28, min_pax: 10, under_min_price: 35, guide_free_min: 15, valid_to: "2026-12-31" };
const buffet = { cost_pp: 40, min_pax: 20, under_min_price: 0, guide_free_min: 20, valid_to: "2026-10-31" };

describe("restaurant menu rules", () => {
  it("at/above min → menu price", () => {
    expect(menuPriceForPax(setA, 10)).toEqual({ price: 28, source: "menu" });
    expect(menuPriceForPax(setA, 25)).toEqual({ price: 28, source: "menu" });
  });
  it("below min with under-min price → under-min", () => {
    expect(menuPriceForPax(setA, 6)).toEqual({ price: 35, source: "under_min" });
  });
  it("below min without under-min price → manual", () => {
    expect(menuPriceForPax(buffet, 8)).toEqual({ price: 0, source: "manual" });
  });
  it("min_pax 0 always uses menu price", () => {
    expect(menuPriceForPax({ ...setA, min_pax: 0 }, 1)).toEqual({ price: 28, source: "menu" });
  });
  it("guide meal free only at/above guide_free_min", () => {
    expect(guideMealFree(setA, 15)).toBe(true);
    expect(guideMealFree(setA, 14)).toBe(false);
    expect(guideMealFree({ ...setA, guide_free_min: 0 }, 50)).toBe(false);
  });
  it("menuExpired", () => {
    expect(menuExpired("2026-10-31", "2026-11-01")).toBe(true);
    expect(menuExpired("2026-10-31", "2026-10-15")).toBe(false);
    expect(menuExpired(null, "2026-11-01")).toBe(false);
  });
});
