import { describe, it, expect } from "vitest";
import { derivePaymentSchedule, type ScheduleInput } from "./paymentSchedule";

const inp = (over: Partial<ScheduleInput>): ScheduleInput => ({
  term: null, arrivalDate: null, returnHomeDate: null, prepaymentDays: null, creditDays: null, ...over,
});

describe("derivePaymentSchedule (LEG-003/004; §23 37-50)", () => {
  it("37: full prepay with X — exact deadline arrival − X calendar days", () => {
    const s = derivePaymentSchedule(inp({ term: "full_prepayment", arrivalDate: "2026-09-20", prepaymentDays: 14 }));
    expect(s.resolved).toBe(true);
    expect(s.installments).toHaveLength(1);
    expect(s.installments[0]).toMatchObject({ percentage: 100, anchor: "arrival", timing: "days_before_arrival", dueDate: "2026-09-06" });
  });
  it("38: full prepay with BLANK offset — rule only, NO manufactured date (no arrival-minus-zero)", () => {
    const s = derivePaymentSchedule(inp({ term: "full_prepayment", arrivalDate: "2026-09-20" }));
    expect(s.resolved).toBe(true); // the rule is resolved…
    expect(s.installments[0]).toMatchObject({ timing: "before_arrival", dueDate: null }); // …but no exact date exists
  });
  it("39: upon arrival — due exactly on the arrival date", () => {
    const s = derivePaymentSchedule(inp({ term: "upon_arrival", arrivalDate: "2026-09-20" }));
    expect(s.installments[0]).toMatchObject({ percentage: 100, timing: "on_arrival", dueDate: "2026-09-20" });
  });
  it("40: split first installment exact with X", () => {
    const s = derivePaymentSchedule(inp({ term: "split_50_50", arrivalDate: "2026-09-20", returnHomeDate: "2026-09-28", prepaymentDays: 10 }));
    expect(s.installments[0]).toMatchObject({ percentage: 50, dueDate: "2026-09-10", timing: "days_before_arrival" });
  });
  it("41: split first installment blank offset — before-arrival rule, no date", () => {
    const s = derivePaymentSchedule(inp({ term: "split_50_50", arrivalDate: "2026-09-20", returnHomeDate: "2026-09-28" }));
    expect(s.installments[0]).toMatchObject({ percentage: 50, timing: "before_arrival", dueDate: null });
    expect(s.resolved).toBe(true);
  });
  it("42: split second = Return home + 7 CALENDAR days (never local tour end)", () => {
    const s = derivePaymentSchedule(inp({ term: "split_50_50", arrivalDate: "2026-09-20", returnHomeDate: "2026-09-28" }));
    expect(s.installments[1]).toMatchObject({ percentage: 50, anchor: "return_home", dueDate: "2026-10-05" });
  });
  it("43: split second UNRESOLVED without Return home — no fake date", () => {
    const s = derivePaymentSchedule(inp({ term: "split_50_50", arrivalDate: "2026-09-20" }));
    expect(s.resolved).toBe(false);
    expect(s.installments[1]).toMatchObject({ dueDate: null, unresolvedReason: "missing_return_home_date" });
  });
  it("44: credit = Return home + credit days", () => {
    const s = derivePaymentSchedule(inp({ term: "credit", returnHomeDate: "2026-09-28", creditDays: 30 }));
    expect(s.resolved).toBe(true);
    expect(s.installments[0]).toMatchObject({ percentage: 100, anchor: "return_home", dueDate: "2026-10-28" });
  });
  it("45: credit unresolved without Return home", () => {
    const s = derivePaymentSchedule(inp({ term: "credit", creditDays: 30 }));
    expect(s.resolved).toBe(false);
    expect(s.installments[0].unresolvedReason).toBe("missing_return_home_date");
  });
  it("46: leap-day arithmetic", () => {
    const s = derivePaymentSchedule(inp({ term: "credit", returnHomeDate: "2028-02-28", creditDays: 1 }));
    expect(s.installments[0].dueDate).toBe("2028-02-29"); // 2028 is a leap year
    const s2 = derivePaymentSchedule(inp({ term: "full_prepayment", arrivalDate: "2027-03-01", prepaymentDays: 1 }));
    expect(s2.installments[0].dueDate).toBe("2027-02-28"); // 2027 is not
  });
  it("47: month-end arithmetic", () => {
    const s = derivePaymentSchedule(inp({ term: "split_50_50", arrivalDate: "2026-10-05", returnHomeDate: "2026-10-28", prepaymentDays: 10 }));
    expect(s.installments[0].dueDate).toBe("2026-09-25");
    expect(s.installments[1].dueDate).toBe("2026-11-04");
  });
  it("48: year-end arithmetic", () => {
    const s = derivePaymentSchedule(inp({ term: "credit", returnHomeDate: "2026-12-28", creditDays: 7 }));
    expect(s.installments[0].dueDate).toBe("2027-01-04");
  });
  it("49: date-only, no timezone drift; zero prepayment days is honoured as stored", () => {
    const s = derivePaymentSchedule(inp({ term: "full_prepayment", arrivalDate: "2026-03-29", prepaymentDays: 0 })); // DST weekend in Europe
    expect(s.installments[0].dueDate).toBe("2026-03-29");
    expect(derivePaymentSchedule(inp({ term: "upon_arrival", arrivalDate: "2026-03-29" })).installments[0].dueDate).toBe("2026-03-29");
  });
  it("50: input immutability + invalid inputs fail loudly, never guess", () => {
    const frozen = Object.freeze(inp({ term: "credit", returnHomeDate: "2026-09-28", creditDays: 30 }));
    expect(() => derivePaymentSchedule(frozen)).not.toThrow();
    expect(derivePaymentSchedule(inp({ term: null })).unresolvedReason).toBe("no_payment_term");
    expect(derivePaymentSchedule(inp({ term: "bogus" })).unresolvedReason).toBe("invalid_input");
    expect(derivePaymentSchedule(inp({ term: "upon_arrival", arrivalDate: "2026-13-45" })).unresolvedReason).toBe("invalid_input");
    expect(derivePaymentSchedule(inp({ term: "credit", returnHomeDate: "2026-09-28", creditDays: 0 })).unresolvedReason).toBe("invalid_input");
    expect(derivePaymentSchedule(inp({ term: "full_prepayment", arrivalDate: "2026-09-20", prepaymentDays: -1 })).unresolvedReason).toBe("invalid_input");
  });
});
