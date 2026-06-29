import { describe, it, expect } from "vitest";
import { cashSign, guideBalances, type GuideCash } from "./guidecash";

const fx = { USD: 1, AZN: 2 };
const e = (guide: string, kind: string, amount: number, cur = "USD"): GuideCash => ({ guide_name: guide, kind, amount, currency: cur });

describe("guide cash-float", () => {
  it("cashSign: advance/collection add, expense/return reduce", () => {
    expect(cashSign("advance")).toBe(1);
    expect(cashSign("collection")).toBe(1);
    expect(cashSign("expense")).toBe(-1);
    expect(cashSign("return")).toBe(-1);
  });

  it("guideBalances: held = advance + collection − expense − return, in USD", () => {
    const [b] = guideBalances([
      e("Anar", "advance", 500),
      e("Anar", "collection", 200, "AZN"), // = 100 USD
      e("Anar", "expense", 300),
      e("Anar", "return", 100),
    ], fx);
    expect(b.advancesUSD).toBe(500);
    expect(b.collectionsUSD).toBe(100);
    expect(b.expensesUSD).toBe(300);
    expect(b.returnsUSD).toBe(100);
    expect(b.heldUSD).toBe(200); // 500 + 100 − 300 − 100
  });

  it("guideBalances: separates guides; settled guide ends at 0", () => {
    const rows = guideBalances([
      e("Anar", "advance", 400), e("Anar", "expense", 250), e("Anar", "return", 150),
      e("Leyla", "advance", 300),
    ], fx);
    expect(rows.find((r) => r.guide === "Anar")!.heldUSD).toBe(0);
    expect(rows.find((r) => r.guide === "Leyla")!.heldUSD).toBe(300);
  });
});
