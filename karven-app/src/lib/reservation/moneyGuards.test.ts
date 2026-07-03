/**
 * B2.3.4.2 — tests for the authorization-only money-write guards.
 * The guards enforce the D1–D5 targets frozen in moneyWriteSpec (B2.3.4.1);
 * these tests pin guard ⇄ spec ⇄ phase.ts consistency and every rule from the
 * owner's ordered checklist. Pure unit tests — no DB, no staging, no calculation.
 */
import { describe, it, expect } from "vitest";
import { MONEY_PRIVILEGED_ROLES, isMoneyPrivileged, assertMoneyPrivileged, assertPaymentInsertAllowed } from "./moneyGuards";
import { POST_START_ROLES, MONEY_TABLES } from "../db/moneyWriteSpec";
import { ALL_ROLES } from "../auth/capabilities";
import { canEditMoney } from "./phase";

const PRE = { status: "confirmed", start: "2099-01-01", today: "2026-07-03" };
const POST = { status: "in_operation", start: "2026-06-01", today: "2026-07-03" };

describe("guard ⇄ spec ⇄ phase.ts linkage", () => {
  it("MONEY_PRIVILEGED_ROLES ≡ moneyWriteSpec.POST_START_ROLES ≡ phase.ts post-start rule", () => {
    expect([...MONEY_PRIVILEGED_ROLES].sort()).toEqual([...POST_START_ROLES].sort());
    for (const role of ALL_ROLES)
      expect(isMoneyPrivileged(role)).toBe(canEditMoney(role, POST.status, POST.start, POST.today));
  });

  it("isMoneyPrivileged: admin/master/finance yes; supervisor/regular no", () => {
    for (const r of ["admin", "master", "finance"]) expect(isMoneyPrivileged(r)).toBe(true);
    for (const r of ["supervisor", "regular"]) expect(isMoneyPrivileged(r)).toBe(false);
  });
});

describe("D1 — payment INSERT (add supplier/client payment)", () => {
  it("pre-start: every role may insert (own office enforced by RLS, unchanged)", () => {
    for (const role of ALL_ROLES)
      expect(() => assertPaymentInsertAllowed(role, PRE.status, PRE.start, PRE.today)).not.toThrow();
  });

  it("post-start: regular/supervisor denied; admin/master/finance allowed", () => {
    for (const role of ["regular", "supervisor"])
      expect(() => assertPaymentInsertAllowed(role, POST.status, POST.start, POST.today))
        .toThrow(/only Admin\/Master\/Finance can record payments/);
    for (const role of ["admin", "master", "finance"])
      expect(() => assertPaymentInsertAllowed(role, POST.status, POST.start, POST.today)).not.toThrow();
  });

  it("date-based post-start (start_date <= today) behaves the same as status-based", () => {
    expect(() => assertPaymentInsertAllowed("regular", "confirmed", "2026-07-03", "2026-07-03")).toThrow(); // boundary
    expect(() => assertPaymentInsertAllowed("finance", "confirmed", "2026-07-01", "2026-07-03")).not.toThrow();
  });
});

describe("D2/D3/D4/D5 — AMF-only operations (assertMoneyPrivileged used by the actions)", () => {
  const OPS = ["issue invoices", "edit invoices", "change invoice status", "cancel invoices", "void payments", "delete guide cash entries"];

  it("regular/supervisor are denied every AMF-only operation with a clear message", () => {
    for (const role of ["regular", "supervisor"])
      for (const op of OPS)
        expect(() => assertMoneyPrivileged(role, op)).toThrow(`Only Admin/Master/Finance can ${op}.`);
  });

  it("admin/master/finance pass every AMF-only operation", () => {
    for (const role of ["admin", "master", "finance"])
      for (const op of OPS)
        expect(() => assertMoneyPrivileged(role, op)).not.toThrow();
  });
});

describe("guard purity & scope (calculation freeze, D5 operational rules)", () => {
  it("guide_cash add/update stay ungated by design (spec target keep_current — guards only cover DELETE)", () => {
    const gc = MONEY_TABLES.find((m) => m.table === "guide_cash")!;
    expect(gc.target.INSERT).toBe("keep_current");
    expect(gc.target.UPDATE).toBe("keep_current");
    expect(gc.target.DELETE).toBe("amf_only");
  });

  it("guards decide authorization only — they accept role/phase inputs and never see amounts", () => {
    // signature-level pin: no amount/total/currency parameters exist on the guards
    expect(assertMoneyPrivileged.length).toBe(2);       // (role, what)
    expect(assertPaymentInsertAllowed.length).toBe(4);  // (role, status, startDate, today)
    expect(isMoneyPrivileged.length).toBe(1);           // (role)
  });
});
