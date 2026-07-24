import { describe, it, expect } from "vitest";
import {
  MEAL_KINDS, mealKindApplies, mealDefaultValidOn, resolveMealPriceDefault,
  mealDefaultToLine, seedQuoteLines, type MealPriceDefault,
} from "./mealPriceDefault";
import { DEMO_INPUT } from "../../app/pricing/demoInput";

const D = (o: Partial<MealPriceDefault>): MealPriceDefault => ({
  country: null, office_id: null, meal_kind: "Both", price_pp: 20, currency: "USD", active: true, ...o,
});

describe("mealKindApplies", () => {
  it("matches exact, Both-default, and Both-request", () => {
    expect(mealKindApplies("Lunch", "Lunch")).toBe(true);
    expect(mealKindApplies("Both", "Lunch")).toBe(true);
    expect(mealKindApplies("Lunch", "Both")).toBe(true);
    expect(mealKindApplies("Dinner", "Lunch")).toBe(false);
  });
  it("exposes the three kinds", () => {
    expect(MEAL_KINDS).toEqual(["Lunch", "Dinner", "Both"]);
  });
});

describe("mealDefaultValidOn", () => {
  it("open-ended bounds and no-date are always valid", () => {
    expect(mealDefaultValidOn({ valid_from: null, valid_to: null }, "2026-05-01")).toBe(true);
    expect(mealDefaultValidOn({ valid_from: "2026-01-01", valid_to: "2026-12-31" }, null)).toBe(true);
  });
  it("respects the window", () => {
    expect(mealDefaultValidOn({ valid_from: "2026-06-01", valid_to: null }, "2026-05-01")).toBe(false);
    expect(mealDefaultValidOn({ valid_from: null, valid_to: "2026-04-30" }, "2026-05-01")).toBe(false);
    expect(mealDefaultValidOn({ valid_from: "2026-01-01", valid_to: "2026-12-31" }, "2026-05-01")).toBe(true);
  });
});

describe("resolveMealPriceDefault", () => {
  it("returns null when nothing matches", () => {
    expect(resolveMealPriceDefault([], { mealKind: "Lunch" })).toBeNull();
    expect(resolveMealPriceDefault([D({ meal_kind: "Dinner" })], { mealKind: "Lunch" })).toBeNull();
  });
  it("prefers an office-specific default over a tenant-wide one", () => {
    const list = [D({ price_pp: 10, office_id: null }), D({ price_pp: 25, office_id: "off-1" })];
    expect(resolveMealPriceDefault(list, { mealKind: "Lunch", officeId: "off-1" })?.price_pp).toBe(25);
  });
  it("prefers a country match over a global (null-country) default", () => {
    const list = [D({ price_pp: 10, country: null }), D({ price_pp: 30, country: "Georgia" })];
    expect(resolveMealPriceDefault(list, { mealKind: "Lunch", country: "Georgia" })?.price_pp).toBe(30);
  });
  it("a global (null-country) default still matches any country", () => {
    expect(resolveMealPriceDefault([D({ price_pp: 12, country: null })], { mealKind: "Lunch", country: "Armenia" })?.price_pp).toBe(12);
  });
  it("excludes defaults for a different, explicit country", () => {
    expect(resolveMealPriceDefault([D({ country: "Georgia" })], { mealKind: "Lunch", country: "Azerbaijan" })).toBeNull();
  });
  it("prefers an exact meal kind over a Both default; newest (last) wins on ties", () => {
    const list = [D({ price_pp: 20, meal_kind: "Both" }), D({ price_pp: 22, meal_kind: "Lunch" })];
    expect(resolveMealPriceDefault(list, { mealKind: "Lunch" })?.price_pp).toBe(22);
    const ties = [D({ price_pp: 1, meal_kind: "Lunch" }), D({ price_pp: 2, meal_kind: "Lunch" })];
    expect(resolveMealPriceDefault(ties, { mealKind: "Lunch" })?.price_pp).toBe(2);
  });
  it("honours the validity window in resolution", () => {
    const list = [D({ price_pp: 5, valid_to: "2026-04-30" }), D({ price_pp: 9, valid_from: "2026-05-01" })];
    expect(resolveMealPriceDefault(list, { mealKind: "Both", onDate: "2026-06-01" })?.price_pp).toBe(9);
  });
});

describe("mealDefaultToLine", () => {
  it("builds a per-person meal line carrying price + currency", () => {
    const line = mealDefaultToLine(D({ label: "Local set lunch", price_pp: 28, currency: "AZN", meal_kind: "Lunch" }));
    expect(line).toMatchObject({ name: "Local set lunch", cat: "meal", scope: "pp", units: 1, price: 28, cur: "AZN", foc: true });
  });
  it("derives a name when no label, including the country", () => {
    expect(mealDefaultToLine(D({ label: null, meal_kind: "Dinner", country: "Georgia" })).name).toBe("Typical dinner · Georgia");
    expect(mealDefaultToLine(D({ label: null, meal_kind: "Both", country: null })).name).toBe("Typical meal");
  });
  it("does not lock currency to USD/EUR", () => {
    expect(mealDefaultToLine(D({ currency: "GEL" })).cur).toBe("GEL");
  });
});

describe("seedQuoteLines (immutability + fallback)", () => {
  it("with NO defaults returns the base lines byte-identical (deep equal), engine fixture untouched", () => {
    const before = JSON.stringify(DEMO_INPUT.lines);
    const seeded = seedQuoteLines(DEMO_INPUT.lines, []);
    expect(seeded).toEqual(DEMO_INPUT.lines);
    expect(JSON.stringify(DEMO_INPUT.lines)).toBe(before); // input not mutated
  });
  it("replaces ONLY meal lines from defaults; keeps non-meal base lines and their order", () => {
    const defaults = [D({ label: "L", price_pp: 9, currency: "USD", meal_kind: "Lunch" })];
    const seeded = seedQuoteLines(DEMO_INPUT.lines, defaults);
    const meals = seeded.filter((l) => l.cat === "meal");
    const nonMealBase = DEMO_INPUT.lines.filter((l) => l.cat !== "meal");
    expect(meals.map((m) => m.name)).toEqual(["L"]);           // demo's 4 meal lines → 1 default
    expect(seeded.filter((l) => l.cat !== "meal")).toEqual(nonMealBase);
  });
  it("is pure — does not mutate the defaults or base array", () => {
    const defaults = [D({ price_pp: 5 })];
    const snapDefaults = JSON.stringify(defaults);
    const base = structuredClone(DEMO_INPUT.lines);
    seedQuoteLines(base, defaults);
    expect(JSON.stringify(defaults)).toBe(snapDefaults);
    expect(base).toEqual(DEMO_INPUT.lines);
  });
  it("ignores inactive defaults (treated as no defaults → base fallback)", () => {
    const seeded = seedQuoteLines(DEMO_INPUT.lines, [D({ active: false })]);
    expect(seeded).toEqual(DEMO_INPUT.lines);
  });
});
