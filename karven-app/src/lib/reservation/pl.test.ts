import { describe, it, expect } from "vitest";
import { costLineUSD, sumCostUSD, quotedRevenueUSD, reservationPL, supplierBalances, apByOffice } from "./pl";

const fx = { USD: 1, AZN: 1.7, GEL: 2.7 };

describe("AP by operating office (co-work)", () => {
  it("groups supplier cost vs paid per office; null office_id falls back to lead", () => {
    const costs = [
      { office_id: "ge", amount: 300, currency: "USD" },
      { office_id: null, amount: 200, currency: "USD" },           // → lead (az)
      { office_id: "ge", amount: 100, currency: "USD", status: "cancelled" }, // excluded
    ];
    const pays = [
      { office_id: "ge", amount: 100, currency: "USD" },
      { office_id: "az", amount: 50, currency: "USD", voided: true }, // excluded
    ];
    const r = apByOffice(costs, pays, fx, "az");
    const ge = r.find((x) => x.officeId === "ge")!;
    const az = r.find((x) => x.officeId === "az")!;
    expect(ge.cost).toBe(300); expect(ge.paid).toBe(100); expect(ge.ap).toBe(200);
    expect(az.cost).toBe(200); expect(az.paid).toBe(0); expect(az.ap).toBe(200);
  });
});

describe("cost conversion to USD", () => {
  it("divides by units-per-USD", () => {
    expect(costLineUSD({ amount: 170, currency: "AZN" }, fx)).toBe(100);
    expect(costLineUSD({ amount: 270, currency: "GEL" }, fx)).toBe(100);
    expect(costLineUSD({ amount: 100, currency: "USD" }, fx)).toBe(100);
  });
  // MONEYCURR-04 — THIS PIN IS INVERTED ON PURPOSE, and the old one is quoted here rather than
  // deleted, because it was never an oversight: it read
  //
  //     it("unknown currency treated as USD (1:1)", () => {
  //       expect(costLineUSD({ amount: 50, currency: "XXX" }, fx)).toBe(50);
  //     });
  //
  // and the helper it guarded was documented "unknown currency -> as-USD". A written-down rule is
  // why the defect survived: every audit found the behaviour, read the comment, and moved on.
  //
  // WHY THE OLD RULE IS WRONG. 50 XXX is not $50. Nothing about an amount whose currency has no
  // exchange rate makes its digits dollars — not as an estimate, not as a tolerance, not as a
  // conservative default. Production holds five such rows worth $190 of invented dollars, and the
  // same rule would have counted a legitimate TRY cost line at face value, because no reservation
  // snapshot in production carries a TRY rate at all.
  //
  // WHY NULL AND NOT ZERO. Zero is the other available lie: it says the line cost nothing. The
  // answer is that there IS no answer, and the type now says so, so no caller can spend it by
  // accident.
  it("an unconvertible currency has NO USD value — not its face value, and not zero", () => {
    expect(costLineUSD({ amount: 50, currency: "XXX" }, fx)).toBeNull();
    expect(costLineUSD({ amount: 50, currency: "XXX" }, fx)).not.toBe(50);
    expect(costLineUSD({ amount: 50, currency: "XXX" }, fx)).not.toBe(0);
  });
  it("sums lines in mixed currencies, and reports what it could not sum", () => {
    const t = sumCostUSD([{ amount: 170, currency: "AZN" }, { amount: 100, currency: "USD" }], fx);
    expect(t.usd).toBe(200);
    expect(t.complete).toBe(true);
    const partial = sumCostUSD([{ amount: 170, currency: "AZN" }, { amount: 50, currency: "XXX" }], fx);
    expect(partial.usd).toBe(100);                       // was 150 under the old rule
    expect(partial.untranslatedRows).toBe(1);
    expect(partial.buckets).toEqual([{ currency: "XXX", amount: 50, rows: 1 }]);
  });
});

describe("quotedRevenueUSD", () => {
  it("uses the largest-pax tier pax × sell", () => {
    expect(quotedRevenueUSD({ results: [{ pax: 10, sell: 720 }, { pax: 40, sell: 658 }] })).toBe(26320);
  });
  it("zero when no results", () => {
    expect(quotedRevenueUSD(null)).toBe(0);
    expect(quotedRevenueUSD({})).toBe(0);
  });
});

describe("reservationPL", () => {
  it("profit", () => {
    // MONEYCURR-04 — `complete` joins the shape. It defaults to true, so a P&L with nothing to
    // convert reads exactly as it always did; a caller that HAS a gap must pass it, and the card
    // then stops presenting the figure as a finished one.
    expect(reservationPL(26320, 20000)).toEqual({ revenue: 26320, cost: 20000, commission: 0, profit: 6320, complete: true });
    expect(reservationPL(26320, 20000, 0, false).complete).toBe(false);
    expect(reservationPL(26320, 20000, 0, false).profit).toBe(6320); // the translated part is real
  });
  it("commissions add to profit (operational income)", () => {
    expect(reservationPL(26320, 20000, 650)).toEqual({ revenue: 26320, cost: 20000, commission: 650, profit: 6970, complete: true });
  });
  it("negative profit", () => {
    expect(reservationPL(1000, 1200).profit).toBe(-200);
  });
  it("zero revenue", () => {
    expect(reservationPL(0, 500)).toEqual({ revenue: 0, cost: 500, commission: 0, profit: -500, complete: true });
  });
});

describe("supplierBalances (AP per supplier, USD)", () => {
  const costs = [
    { supplier_id: "A", amount: 170, currency: "AZN", status: "confirmed" }, // 100 USD
    { supplier_id: "A", amount: 100, currency: "USD" },                       // 100 USD
    { supplier_id: "B", amount: 270, currency: "GEL" },                       // 100 USD
    { supplier_id: null, amount: 50, currency: "USD" },                       // unassigned 50
    { supplier_id: "B", amount: 999, currency: "USD", status: "cancelled" },  // excluded
  ];
  const pays = [
    { supplier_id: "A", amount: 150, currency: "USD" },
    { supplier_id: "B", amount: 270, currency: "GEL", voided: true },          // excluded
  ];
  const fx = { USD: 1, AZN: 1.7, GEL: 2.7 };

  it("groups cost & paid per supplier and computes balance", () => {
    const b = supplierBalances(costs, pays, fx);
    const A = b.find((x) => x.key === "A")!;
    const B = b.find((x) => x.key === "B")!;
    const U = b.find((x) => x.key === "unassigned")!;
    // MONEYCURR-04 — the three money figures are unchanged. Each balance now also carries the
    // money IT could not convert; with every row rateable here, all three are complete and empty.
    expect(A).toEqual({ key: "A", cost: 200, paid: 150, balance: 50, buckets: [], untranslatedRows: 0, complete: true });
    expect(B).toEqual({ key: "B", cost: 100, paid: 0, balance: 100, buckets: [], untranslatedRows: 0, complete: true }); // cancelled cost & voided pay excluded
    expect(U).toEqual({ key: "unassigned", cost: 50, paid: 0, balance: 50, buckets: [], untranslatedRows: 0, complete: true });
  });
});
