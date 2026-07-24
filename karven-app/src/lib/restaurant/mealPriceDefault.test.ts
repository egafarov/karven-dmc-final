import { describe, it, expect } from "vitest";
import { MEAL_KINDS, mealDefaultToLine, type MealPriceDefault } from "./mealPriceDefault";

const D = (o: Partial<MealPriceDefault>): MealPriceDefault => ({
  country: null, office_id: null, meal_kind: "Both", price_pp: 20, currency: "USD", active: true, ...o,
});

describe("MEAL_KINDS", () => {
  it("exposes the three kinds", () => {
    expect(MEAL_KINDS).toEqual(["Lunch", "Dinner", "Both"]);
  });
});

describe("mealDefaultToLine (explicit per-pick insert)", () => {
  it("builds ONE per-person meal line carrying price + currency", () => {
    const line = mealDefaultToLine(D({ label: "Local set lunch", price_pp: 28, currency: "AZN", meal_kind: "Lunch" }));
    expect(line).toMatchObject({ name: "Local set lunch", cat: "meal", scope: "pp", units: 1, price: 28, cur: "AZN", foc: true });
  });
  it("derives a name when no label, including the country", () => {
    expect(mealDefaultToLine(D({ label: null, meal_kind: "Dinner", country: "Georgia" })).name).toBe("Typical dinner · Georgia");
    expect(mealDefaultToLine(D({ label: null, meal_kind: "Both", country: null })).name).toBe("Typical meal");
  });
  it("normalises currency to UPPERCASE (engine FX lookup) and never locks to USD/EUR", () => {
    expect(mealDefaultToLine(D({ currency: "gel" })).cur).toBe("GEL");
    expect(mealDefaultToLine(D({ currency: "azn" })).cur).toBe("AZN");
    expect(mealDefaultToLine(D({ currency: "" })).cur).toBe("USD");
  });
  it("coerces a bad price to 0 and caps a long name", () => {
    expect(mealDefaultToLine(D({ price_pp: NaN as unknown as number })).price).toBe(0);
    expect(mealDefaultToLine(D({ label: "x".repeat(200) })).name.length).toBe(120);
  });
  it("is pure — does not mutate its input", () => {
    const d = D({ price_pp: 5 });
    const snap = JSON.stringify(d);
    mealDefaultToLine(d);
    expect(JSON.stringify(d)).toBe(snap);
  });
});
