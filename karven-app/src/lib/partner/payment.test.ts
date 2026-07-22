import { describe, it, expect } from "vitest";
import { PAYMENT_TERM_CODES, PAYMENT_TERM_LABEL, isValidPaymentTermCode, validatePaymentPolicy, PAYMENT_METHOD_MAX_LEN, normalizePaymentSnapshot, canSeePartnerPaymentTerms, PARTNER_PAYMENT_VISIBILITY_ROLES } from "./payment";

const base = { termCode: null as string | null, method: null as string | null, prepaymentDays: null as number | string | null, creditDays: null as number | string | null };

describe("controlled payment terms (LEG-002; §23 28-29)", () => {
  it("28: all four stable codes accepted with their display labels", () => {
    expect([...PAYMENT_TERM_CODES]).toEqual(["full_prepayment", "upon_arrival", "split_50_50", "credit"]);
    expect(PAYMENT_TERM_LABEL.split_50_50).toBe("50% after departure");
    for (const c of PAYMENT_TERM_CODES) expect(isValidPaymentTermCode(c)).toBe(true);
    expect(validatePaymentPolicy({ ...base, termCode: "full_prepayment" }).payment_term_code).toBe("full_prepayment");
  });
  it("29: unknown term rejected (codes are DB identity, labels are not)", () => {
    expect(() => validatePaymentPolicy({ ...base, termCode: "prepaid" })).toThrow(/Unknown payment term/);
    expect(() => validatePaymentPolicy({ ...base, termCode: "Full prepayment" })).toThrow(/Unknown payment term/);
    expect(isValidPaymentTermCode("deposit")).toBe(false);
  });
});

describe("term-specific validation (LEG-003; §23 30-36)", () => {
  it("30: full prepayment — optional nonnegative whole days before arrival", () => {
    expect(validatePaymentPolicy({ ...base, termCode: "full_prepayment", prepaymentDays: 14 }).prepayment_days_before_arrival).toBe(14);
    expect(validatePaymentPolicy({ ...base, termCode: "full_prepayment", prepaymentDays: 0 }).prepayment_days_before_arrival).toBe(0);
    expect(validatePaymentPolicy({ ...base, termCode: "full_prepayment" }).prepayment_days_before_arrival).toBeNull();
    expect(() => validatePaymentPolicy({ ...base, termCode: "full_prepayment", prepaymentDays: -1 })).toThrow(/negative/);
    expect(() => validatePaymentPolicy({ ...base, termCode: "full_prepayment", prepaymentDays: 2.5 })).toThrow(/whole number/);
  });
  it("31: upon arrival — blank method defaults to Cash (the ONLY silent normalization)", () => {
    expect(validatePaymentPolicy({ ...base, termCode: "upon_arrival" }).payment_method).toBe("Cash");
    expect(validatePaymentPolicy({ ...base, termCode: "upon_arrival", method: "   " }).payment_method).toBe("Cash");
  });
  it("32: existing non-empty method is preserved, never overwritten to Cash", () => {
    expect(validatePaymentPolicy({ ...base, termCode: "upon_arrival", method: "Bank transfer" }).payment_method).toBe("Bank transfer");
    expect(validatePaymentPolicy({ ...base, termCode: "credit", method: "Wire", creditDays: 30 }).payment_method).toBe("Wire");
  });
  it("33: split 50/50 — optional nonnegative first-prepay days; credit days forbidden", () => {
    expect(validatePaymentPolicy({ ...base, termCode: "split_50_50", prepaymentDays: 7 }).prepayment_days_before_arrival).toBe(7);
    expect(validatePaymentPolicy({ ...base, termCode: "split_50_50" }).prepayment_days_before_arrival).toBeNull();
    expect(() => validatePaymentPolicy({ ...base, termCode: "split_50_50", creditDays: 10 })).toThrow(/Credit days apply only/);
  });
  it("34: credit — positive whole credit days REQUIRED, prepay days forbidden", () => {
    expect(validatePaymentPolicy({ ...base, termCode: "credit", creditDays: 30 }).credit_days).toBe(30);
    expect(() => validatePaymentPolicy({ ...base, termCode: "credit" })).toThrow(/required/);
    expect(() => validatePaymentPolicy({ ...base, termCode: "credit", creditDays: 0 })).toThrow(/greater than 0/);
    expect(() => validatePaymentPolicy({ ...base, termCode: "credit", creditDays: -5 })).toThrow(/greater than 0/);
    expect(() => validatePaymentPolicy({ ...base, termCode: "credit", creditDays: 30, prepaymentDays: 5 })).toThrow(/do not apply/);
  });
  it("35: irrelevant/contradictory fields are REJECTED, never silently deleted", () => {
    expect(() => validatePaymentPolicy({ ...base, termCode: "upon_arrival", prepaymentDays: 3 })).toThrow(/do not apply/);
    expect(() => validatePaymentPolicy({ ...base, termCode: "upon_arrival", creditDays: 3 })).toThrow(/do not apply/);
    expect(() => validatePaymentPolicy({ ...base, termCode: "full_prepayment", creditDays: 3 })).toThrow(/Credit days apply only/);
    // null term can never carry term-specific values (stale-shape rule, FINAL §4)
    expect(() => validatePaymentPolicy({ ...base, creditDays: 30 })).toThrow(/Pick a payment term first/);
    expect(() => validatePaymentPolicy({ ...base, prepaymentDays: 5 })).toThrow(/Pick a payment term first/);
    expect(validatePaymentPolicy(base)).toEqual({ payment_term_code: null, payment_method: null, prepayment_days_before_arrival: null, credit_days: null });
  });
  it("36: payment method stays separate from the term and is length-capped", () => {
    const p = validatePaymentPolicy({ ...base, termCode: "credit", creditDays: 14, method: " SWIFT " });
    expect(p.payment_method).toBe("SWIFT");
    expect(p.payment_term_code).toBe("credit");
    expect(() => validatePaymentPolicy({ ...base, termCode: "credit", creditDays: 14, method: "x".repeat(PAYMENT_METHOD_MAX_LEN + 1) })).toThrow(/too long/);
  });
});

describe("normalizePaymentSnapshot — canonical conversion copy (owner correction)", () => {
  it("copies a canonical policy as ONE unit", () => {
    expect(normalizePaymentSnapshot({
      payment_term_code: "credit", payment_method: "Wire",
      prepayment_days_before_arrival: null, credit_days: 21,
    })).toEqual({
      payment_term_code: "credit", payment_method: "Wire",
      prepayment_days_before_arrival: null, credit_days: 21,
    });
    expect(normalizePaymentSnapshot({
      payment_term_code: "full_prepayment", payment_method: null,
      prepayment_days_before_arrival: 14, credit_days: null,
    })).toEqual({
      payment_term_code: "full_prepayment", payment_method: null,
      prepayment_days_before_arrival: 14, credit_days: null,
    });
  });
  it("a grandfathered partner (term NULL + stale credit_days) contributes NOTHING", () => {
    expect(normalizePaymentSnapshot({
      payment_term_code: null, payment_method: "Cash",
      prepayment_days_before_arrival: null, credit_days: 30,
    })).toEqual({});
  });
  it("never manufactures a term: null/missing/unknown terms produce an empty snapshot", () => {
    expect(normalizePaymentSnapshot(null)).toEqual({});
    expect(normalizePaymentSnapshot(undefined)).toEqual({});
    expect(normalizePaymentSnapshot({})).toEqual({});
    expect(normalizePaymentSnapshot({ payment_term_code: "deposit", credit_days: 5 })).toEqual({});
  });
  it("missing optional fields coerce to explicit NULLs (stable insert shape)", () => {
    expect(normalizePaymentSnapshot({ payment_term_code: "upon_arrival", payment_method: "Cash" })).toEqual({
      payment_term_code: "upon_arrival", payment_method: "Cash",
      prepayment_days_before_arrival: null, credit_days: null,
    });
  });
});

describe("partner payment-term visibility (owner decision 2026-07-22)", () => {
  it("Admin, Master and Finance MAY see partner payment terms", () => {
    expect(canSeePartnerPaymentTerms("admin")).toBe(true);
    expect(canSeePartnerPaymentTerms("master")).toBe(true);
    expect(canSeePartnerPaymentTerms("finance")).toBe(true);
    expect([...PARTNER_PAYMENT_VISIBILITY_ROLES]).toEqual(["admin", "master", "finance"]);
  });
  it("Supervisor and Regular must NOT see partner payment terms", () => {
    expect(canSeePartnerPaymentTerms("supervisor")).toBe(false);
    expect(canSeePartnerPaymentTerms("regular")).toBe(false);
  });
  it("unknown / empty / null role is denied (default-closed)", () => {
    expect(canSeePartnerPaymentTerms(null)).toBe(false);
    expect(canSeePartnerPaymentTerms(undefined)).toBe(false);
    expect(canSeePartnerPaymentTerms("")).toBe(false);
    expect(canSeePartnerPaymentTerms("owner")).toBe(false);
  });
});
