import { describe, it, expect } from "vitest";
import { sumPayments, balance, paymentStatus } from "./balance";

describe("sumPayments", () => {
  it("sums non-voided amounts, rounded", () => {
    expect(sumPayments([{ amount: 100 }, { amount: 50.5 }])).toBe(150.5);
    expect(sumPayments([{ amount: 100 }, { amount: 50, voided: true }])).toBe(100);
    expect(sumPayments([])).toBe(0);
  });
});

describe("balance", () => {
  it("total - paid, negative when overpaid", () => {
    expect(balance(1000, 400)).toBe(600);
    expect(balance(1000, 1000)).toBe(0);
    expect(balance(1000, 1200)).toBe(-200);
  });
});

describe("paymentStatus", () => {
  it("classifies", () => {
    expect(paymentStatus(1000, 0)).toBe("unpaid");
    expect(paymentStatus(1000, 400)).toBe("partial");
    expect(paymentStatus(1000, 1000)).toBe("paid");
    expect(paymentStatus(1000, 1200)).toBe("overpaid");
  });
  it("cent-exact boundary is 'paid' not 'partial'", () => {
    expect(paymentStatus(299.97, 299.97)).toBe("paid");
    expect(paymentStatus(299.97, 299.96)).toBe("partial");
  });
});
