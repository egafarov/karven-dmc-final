import { describe, it, expect } from "vitest";
import { CAPABILITIES, ALL_ROLES, roleHas, type Role } from "./capabilities";
import { canSeeProfit, canSeeAllOfficeFinance } from "../finance/visibility";
import { canEditMoney } from "../reservation/phase";
import { isActiveFromBan, deactivationError, BAN_DURATION } from "../users/status";

const cap = (key: string) => CAPABILITIES.find((c) => c.key === key)!;

describe("P1-B1 — matrix mirrors the LIVE code rules (never drifts)", () => {
  it("see_profit + reports_finance ≡ canSeeProfit for every role", () => {
    for (const role of ALL_ROLES) {
      expect(roleHas(cap("see_profit"), role)).toBe(canSeeProfit(role));
      expect(roleHas(cap("reports_finance"), role)).toBe(canSeeProfit(role));
    }
  });
  it("all_office_finance ≡ canSeeAllOfficeFinance", () => {
    for (const role of ALL_ROLES) expect(roleHas(cap("all_office_finance"), role)).toBe(canSeeAllOfficeFinance(role));
  });
  it("edit_money_post_start ≡ canEditMoney AFTER tour start (incl. finance — code, not docs)", () => {
    for (const role of ALL_ROLES) {
      expect(roleHas(cap("edit_money_post_start"), role)).toBe(canEditMoney(role, "in_operation", "2026-01-01", "2026-07-02"));
    }
    // before start everyone edits — that nuance lives in the note, not the row
    expect(canEditMoney("regular", "confirmed", "2027-01-01", "2026-07-02")).toBe(true);
  });
  it("guard-list rows mirror the action guards (string literals in actions)", () => {
    // settings/brands/users actions: ["admin","master"]; blackout RLS: admin/master/supervisor;
    // activity log (reservation loader): ["admin","master","finance"]; delete-any-note: ["admin","master"]
    expect(cap("settings_company").roles).toEqual(["admin", "master"]);
    expect(cap("manage_users").roles).toEqual(["admin", "master"]);
    expect(cap("blackout_edit").roles).toEqual(["admin", "master", "supervisor"]);
    expect(cap("activity_log").roles).toEqual(["admin", "master", "finance"]);
    expect(cap("delete_any_note").roles).toEqual(["admin", "master"]);
  });
  it("operational rows include all five roles; matrix covers every role somewhere", () => {
    for (const key of ["own_office_records", "reports_operational", "quotes_reservations", "supplier_costs_ops"]) {
      expect(cap(key).roles).toEqual([...ALL_ROLES]);
    }
    for (const role of ALL_ROLES) expect(CAPABILITIES.some((c) => roleHas(c, role))).toBe(true);
  });
  it("every row's roles are valid role keys", () => {
    for (const c of CAPABILITIES) for (const r of c.roles) expect(ALL_ROLES).toContain(r as Role);
  });
});

describe("P1-B1 — user status mapping (auth banned_until → active)", () => {
  it("null/missing/past ban → active; future ban → inactive; junk tolerated", () => {
    expect(isActiveFromBan(null)).toBe(true);
    expect(isActiveFromBan(undefined)).toBe(true);
    expect(isActiveFromBan("2020-01-01T00:00:00Z")).toBe(true);   // expired ban
    expect(isActiveFromBan("2099-01-01T00:00:00Z")).toBe(false);  // deactivated
    expect(isActiveFromBan("junk-date")).toBe(true);              // unparsable → treated active (fail-open display; login still governed by GoTrue)
  });
  it("BAN_DURATION is a long reversible ban, not deletion", () => {
    expect(BAN_DURATION).toMatch(/^\d+h$/);
  });
});

describe("P1-B1 — deactivation guards (D3 self / D4 last manager)", () => {
  const users = [
    { id: "a1", role: "admin", active: true },
    { id: "m1", role: "master", active: true },
    { id: "r1", role: "regular", active: true },
    { id: "f1", role: "finance", active: false },
  ];
  it("self-deactivation blocked", () => {
    expect(deactivationError("a1", "a1", users)).toMatch(/own account/);
  });
  it("regular user can be deactivated", () => {
    expect(deactivationError("a1", "r1", users)).toBeNull();
  });
  it("one of two managers can be deactivated; the LAST active manager cannot", () => {
    expect(deactivationError("m1", "a1", users)).toBeNull(); // master remains
    const onlyAdmin = [{ id: "a1", role: "admin", active: true }, { id: "r1", role: "regular", active: true }];
    expect(deactivationError("r1", "a1", onlyAdmin)).toMatch(/last active Admin\/Master/i);
  });
  it("inactive manager does not count toward the manager quorum", () => {
    const list = [
      { id: "a1", role: "admin", active: true },
      { id: "m1", role: "master", active: false }, // already deactivated
    ];
    expect(deactivationError("x", "a1", list)).toMatch(/last active/i);
  });
  it("unknown target rejected", () => {
    expect(deactivationError("a1", "zzz", users)).toMatch(/not found/i);
  });
});
