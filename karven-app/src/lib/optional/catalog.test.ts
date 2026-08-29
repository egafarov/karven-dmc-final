import { describe, it, expect } from "vitest";
import { costPP, commVal, optionalPL } from "./catalog";

const fx = { USD: 1, GEL: 2.7, AZN: 1.7 };

describe("optional catalogue economics", () => {
  it("costPP splits group lines across pax (GEL via units-per-USD)", () => {
    // 300 GEL group / 2.7 = 111.11 USD, /10 pax = 11.11
    // MONEYCURR-04 — `costPP` answers with the translated figure AND what it could not translate.
    // The arithmetic this test owns is unchanged; only the field it reads is named.
    expect(costPP([{ amount: 260, basis: "group", currency: "GEL" }, { amount: 40, basis: "group", currency: "GEL" }], 10, fx).usd).toBeCloseTo(11.11, 2);
    // per-person line not divided
    expect(costPP([{ amount: 35, basis: "pp", currency: "AZN" }], 10, fx).usd).toBeCloseTo(35 / 1.7, 2);
    expect(costPP([{ amount: 35, basis: "pp", currency: "AZN" }], 10, fx).complete).toBe(true);
  });
  it("commVal pct vs fixed", () => {
    expect(commVal("pct", 10, 34)).toBeCloseTo(3.4, 2);
    expect(commVal("fixed", 2, 34)).toBe(2);
  });
  it("optionalPL on-site (Mtkvari): operator comm NOT applied", () => {
    const r = optionalPL({ price_pp: 34, guide_kind: "pct", guide_val: 5, tl_kind: "pct", tl_val: 10, op_kind: "pct", op_val: 10 },
      [{ amount: 260, basis: "group", currency: "GEL" }, { amount: 40, basis: "group", currency: "GEL" }], 10, "onsite", 0, fx);
    expect(r.revenue).toBe(34);          // full price, op not deducted
    expect(r.cost).toBeCloseTo(11.11, 2);
    expect(r.comm).toBeCloseTo(5.1, 2);  // 1.7 + 3.4
    expect(r.net).toBeCloseTo(17.79, 2);
  });
  it("optionalPL operator-sold: operator commission deducted from revenue", () => {
    const r = optionalPL({ price_pp: 34, guide_kind: "pct", guide_val: 5, tl_kind: "pct", tl_val: 10, op_kind: "pct", op_val: 10 }, [], 10, "operator", 0, fx);
    expect(r.revenue).toBeCloseTo(34 - 3.4, 2); // price − operator 10%
  });
  it("override price wins", () => {
    const r = optionalPL({ price_pp: 34, guide_kind: "pct", guide_val: 0, tl_kind: "pct", tl_val: 0, op_kind: "pct", op_val: 0 }, [], 5, "onsite", 50, fx);
    expect(r.revenue).toBe(50);
  });
});
