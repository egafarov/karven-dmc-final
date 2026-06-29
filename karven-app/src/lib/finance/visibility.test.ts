import { describe, it, expect } from "vitest";
import { canSeeProfit, canSeeAllOfficeFinance } from "./visibility";

describe("finance visibility", () => {
  it("canSeeProfit: admin/master/finance yes; supervisor/regular no", () => {
    expect(canSeeProfit("admin")).toBe(true);
    expect(canSeeProfit("master")).toBe(true);
    expect(canSeeProfit("finance")).toBe(true);
    expect(canSeeProfit("supervisor")).toBe(false);
    expect(canSeeProfit("regular")).toBe(false);
    expect(canSeeProfit(null)).toBe(false);
  });
  it("canSeeAllOfficeFinance: admin only", () => {
    expect(canSeeAllOfficeFinance("admin")).toBe(true);
    expect(canSeeAllOfficeFinance("master")).toBe(false);
    expect(canSeeAllOfficeFinance("finance")).toBe(false);
  });
});
