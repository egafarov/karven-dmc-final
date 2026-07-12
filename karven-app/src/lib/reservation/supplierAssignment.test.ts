// CORE-3A B1 — supplier assignment domain model tests (PURE; no DB). Covers constants/immutability,
// active + category + overall readiness, aggregate validation, all transitions incl. auto-revert, scope
// invariants (source pin), and B0/migration-0064 compatibility.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SUPPLIER_ASSIGNMENT_CATEGORIES, SUPPLIER_CATEGORY_STATUSES, SUPPLIER_ASSIGNMENT_STATUSES,
  isSupplierAssignmentActive, activeAssignmentsForCategory,
  isSupplierCategoryReady, isReservationSupplierReady, validateSupplierAssignmentAggregate,
  addActiveAssignment, confirmAssignment, unconfirmAssignment, cancelAssignment,
  markCategoryComplete, markCategoryNA, reopenCategory,
  type SupplierAssignmentCategory, type SupplierCategoryStatus, type SupplierAssignmentStatus,
  type SupplierCategoryState, type SupplierAssignmentState,
} from "./supplierAssignment";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const MODSRC = readFileSync(resolve(HERE, "./supplierAssignment.ts"), "utf8");
const MIG = readFileSync(resolve(SRC, "../supabase/migrations/0064_reservation_supplier_assignment.sql"), "utf8");

const cat = (category: SupplierAssignmentCategory, status: SupplierCategoryStatus): SupplierCategoryState => ({ category, status });
const asg = (id: string, category: SupplierAssignmentCategory, status: SupplierAssignmentStatus): SupplierAssignmentState => ({ id, category, status });
const snap = (x: unknown): string => JSON.stringify(x);
/** four mandatory categories all complete with one confirmed assignment each */
const readyStates = (): SupplierCategoryState[] => SUPPLIER_ASSIGNMENT_CATEGORIES.map((c) => cat(c, "complete"));
const readyAssignments = (): SupplierAssignmentState[] => SUPPLIER_ASSIGNMENT_CATEGORIES.map((c) => asg(`${c}-1`, c, "confirmed"));

describe("CORE-3A B1 — constants and types", () => {
  it("locks exactly the four categories", () => {
    expect([...SUPPLIER_ASSIGNMENT_CATEGORIES]).toEqual(["hotel", "transport", "guide", "restaurant"]);
  });
  it("locks exactly the category statuses", () => {
    expect([...SUPPLIER_CATEGORY_STATUSES]).toEqual(["not_started", "in_progress", "complete", "na"]);
  });
  it("locks exactly the assignment statuses", () => {
    expect([...SUPPLIER_ASSIGNMENT_STATUSES]).toEqual(["assigned", "confirmed", "cancelled"]);
  });
  it("has unique values in every canonical list", () => {
    for (const arr of [SUPPLIER_ASSIGNMENT_CATEGORIES, SUPPLIER_CATEGORY_STATUSES, SUPPLIER_ASSIGNMENT_STATUSES]) {
      expect(new Set(arr).size).toBe(arr.length);
    }
  });
  it("freezes the canonical arrays (immutable)", () => {
    expect(Object.isFrozen(SUPPLIER_ASSIGNMENT_CATEGORIES)).toBe(true);
    expect(Object.isFrozen(SUPPLIER_CATEGORY_STATUSES)).toBe(true);
    expect(Object.isFrozen(SUPPLIER_ASSIGNMENT_STATUSES)).toBe(true);
    expect(() => (SUPPLIER_ASSIGNMENT_CATEGORIES as unknown as string[]).push("x")).toThrow();
  });
});

describe("CORE-3A B1 — active assignment", () => {
  it("assigned is active", () => expect(isSupplierAssignmentActive(asg("a", "hotel", "assigned"))).toBe(true));
  it("confirmed is active", () => expect(isSupplierAssignmentActive(asg("a", "hotel", "confirmed"))).toBe(true));
  it("cancelled is inactive", () => expect(isSupplierAssignmentActive(asg("a", "hotel", "cancelled"))).toBe(false));
  it("activeAssignmentsForCategory filters by category and excludes cancelled", () => {
    const rows = [asg("a", "hotel", "assigned"), asg("b", "hotel", "cancelled"), asg("c", "guide", "confirmed")];
    expect(activeAssignmentsForCategory(rows, "hotel").map((a) => a.id)).toEqual(["a"]);
  });
});

describe("CORE-3A B1 — category readiness", () => {
  it("na with no active rows is ready", () => expect(isSupplierCategoryReady(cat("hotel", "na"), [])).toBe(true));
  it("not_started is not ready", () => expect(isSupplierCategoryReady(cat("hotel", "not_started"), [])).toBe(false));
  it("in_progress with all confirmed is still not ready", () =>
    expect(isSupplierCategoryReady(cat("hotel", "in_progress"), [asg("a", "hotel", "confirmed")])).toBe(false));
  it("complete with zero active is not ready", () => expect(isSupplierCategoryReady(cat("hotel", "complete"), [])).toBe(false));
  it("complete with an assigned row is not ready", () =>
    expect(isSupplierCategoryReady(cat("hotel", "complete"), [asg("a", "hotel", "assigned")])).toBe(false));
  it("complete with all active confirmed is ready", () =>
    expect(isSupplierCategoryReady(cat("hotel", "complete"), [asg("a", "hotel", "confirmed")])).toBe(true));
  it("cancelled rows do not affect readiness", () => {
    expect(isSupplierCategoryReady(cat("hotel", "complete"), [asg("a", "hotel", "confirmed"), asg("b", "hotel", "cancelled")])).toBe(true);
    expect(isSupplierCategoryReady(cat("hotel", "complete"), [asg("b", "hotel", "cancelled")])).toBe(false);
  });
  it("mixed confirmed/assigned active rows are not ready", () =>
    expect(isSupplierCategoryReady(cat("hotel", "complete"), [asg("a", "hotel", "confirmed"), asg("b", "hotel", "assigned")])).toBe(false));
  it("inconsistent na + active rows is defensively not ready", () =>
    expect(isSupplierCategoryReady(cat("hotel", "na"), [asg("a", "hotel", "assigned")])).toBe(false));
});

describe("CORE-3A B1 — overall supplier readiness", () => {
  it("all four ready → true", () => expect(isReservationSupplierReady(readyStates(), readyAssignments())).toBe(true));
  it("one missing mandatory category → false", () => {
    const states = readyStates().filter((s) => s.category !== "guide");
    expect(isReservationSupplierReady(states, readyAssignments())).toBe(false);
  });
  it("one non-ready category → false", () => {
    const states = readyStates().map((s) => (s.category === "transport" ? cat("transport", "in_progress") : s));
    expect(isReservationSupplierReady(states, readyAssignments())).toBe(false);
  });
  it("extra/non-mandatory data cannot make an unready reservation ready", () => {
    const states = [cat("hotel", "complete")]; // only one mandatory category present
    const rows = [...readyAssignments(), asg("x", "hotel", "confirmed")];
    expect(isReservationSupplierReady(states, rows)).toBe(false);
  });
  it("cancelled assignments do not block overall readiness", () => {
    const rows = [...readyAssignments(), ...SUPPLIER_ASSIGNMENT_CATEGORIES.map((c) => asg(`${c}-x`, c, "cancelled"))];
    expect(isReservationSupplierReady(readyStates(), rows)).toBe(true);
  });
  it("duplicate category state → false", () => {
    const states = [...readyStates(), cat("hotel", "complete")];
    expect(isReservationSupplierReady(states, readyAssignments())).toBe(false);
  });
});

describe("CORE-3A B1 — aggregate validation", () => {
  const codes = (states: SupplierCategoryState[], rows: SupplierAssignmentState[]) =>
    validateSupplierAssignmentAggregate(states, rows).map((i) => i.code);

  it("detects a missing mandatory category", () => {
    const states = readyStates().filter((s) => s.category !== "restaurant");
    expect(codes(states, readyAssignments())).toContain("MISSING_MANDATORY_CATEGORY");
  });
  it("detects a duplicate category state", () => {
    expect(codes([...readyStates(), cat("hotel", "complete")], readyAssignments())).toContain("DUPLICATE_CATEGORY_STATE");
  });
  it("detects an assignment without a matching category state", () => {
    const states = readyStates().filter((s) => s.category !== "guide");
    expect(codes(states, [asg("g", "guide", "assigned")])).toContain("ASSIGNMENT_WITHOUT_CATEGORY_STATE");
  });
  it("detects na with active assignments", () => {
    const states = readyStates().map((s) => (s.category === "hotel" ? cat("hotel", "na") : s));
    expect(codes(states, readyAssignments())).toContain("NA_WITH_ACTIVE_ASSIGNMENTS");
  });
  it("detects complete with no active assignments", () => {
    expect(codes(readyStates(), readyAssignments().filter((a) => a.category !== "hotel"))).toContain("COMPLETE_WITH_NO_ACTIVE_ASSIGNMENTS");
  });
  it("detects complete with an unconfirmed active assignment", () => {
    const rows = readyAssignments().map((a) => (a.category === "hotel" ? asg("hotel-1", "hotel", "assigned") : a));
    expect(codes(readyStates(), rows)).toContain("COMPLETE_WITH_UNCONFIRMED_ASSIGNMENTS");
  });
  it("a fully valid aggregate reports no issues", () => {
    const states = [cat("hotel", "not_started"), cat("transport", "na"), cat("guide", "complete"), cat("restaurant", "in_progress")];
    const rows = [asg("g1", "guide", "confirmed"), asg("r1", "restaurant", "assigned")];
    expect(validateSupplierAssignmentAggregate(states, rows)).toEqual([]);
  });
  it("does not mutate its inputs", () => {
    const states = readyStates(); const rows = readyAssignments();
    const before = snap(states) + "|" + snap(rows);
    validateSupplierAssignmentAggregate(states, rows);
    expect(snap(states) + "|" + snap(rows)).toBe(before);
  });
});

// transition result helpers
function value<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error("expected ok");
  return r.value;
}
function errorCode(r: { ok: true; value: unknown } | { ok: false; error: { code: string } }): string {
  expect(r.ok).toBe(false);
  if (r.ok) throw new Error("expected error");
  return r.error.code;
}

describe("CORE-3A B1 — add active assignment", () => {
  it("not_started + new active → in_progress", () => expect(value(addActiveAssignment(cat("hotel", "not_started"))).status).toBe("in_progress"));
  it("in_progress + new active → in_progress", () => expect(value(addActiveAssignment(cat("hotel", "in_progress"))).status).toBe("in_progress"));
  it("complete + new active → in_progress", () => expect(value(addActiveAssignment(cat("hotel", "complete"))).status).toBe("in_progress"));
  it("na + new active → rejected (CATEGORY_IS_NA)", () => expect(errorCode(addActiveAssignment(cat("hotel", "na")))).toBe("CATEGORY_IS_NA"));
  it("a cancelled historical row does not count as active (na still allowed)", () =>
    expect(value(markCategoryNA(cat("hotel", "not_started"), [asg("a", "hotel", "cancelled")])).status).toBe("na"));
  it("does not mutate the input category", () => {
    const c = cat("hotel", "not_started"); const before = snap(c);
    addActiveAssignment(c);
    expect(snap(c)).toBe(before);
  });
});

describe("CORE-3A B1 — confirm assignment", () => {
  it("assigned → confirmed", () => expect(value(confirmAssignment(asg("a", "hotel", "assigned"))).status).toBe("confirmed"));
  it("already confirmed is a deterministic error", () => expect(errorCode(confirmAssignment(asg("a", "hotel", "confirmed")))).toBe("ASSIGNMENT_ALREADY_CONFIRMED"));
  it("cancelled cannot be confirmed", () => expect(errorCode(confirmAssignment(asg("a", "hotel", "cancelled")))).toBe("ASSIGNMENT_ALREADY_CANCELLED"));
  it("confirming returns only the assignment (no category auto-complete)", () => {
    const v = value(confirmAssignment(asg("a", "hotel", "assigned")));
    expect(Object.keys(v).sort()).toEqual(["category", "id", "status"]);
  });
  it("does not mutate the input assignment", () => {
    const a = asg("a", "hotel", "assigned"); const before = snap(a);
    confirmAssignment(a);
    expect(snap(a)).toBe(before);
  });
});

describe("CORE-3A B1 — unconfirm assignment", () => {
  it("confirmed → assigned", () => {
    const r = value(unconfirmAssignment(cat("hotel", "complete"), asg("a", "hotel", "confirmed")));
    expect(r.assignment.status).toBe("assigned");
  });
  it("complete auto-reverts to in_progress", () => {
    expect(value(unconfirmAssignment(cat("hotel", "complete"), asg("a", "hotel", "confirmed"))).category.status).toBe("in_progress");
  });
  it("in_progress remains in_progress", () => {
    expect(value(unconfirmAssignment(cat("hotel", "in_progress"), asg("a", "hotel", "confirmed"))).category.status).toBe("in_progress");
  });
  it("na rejects (CATEGORY_IS_NA)", () => expect(errorCode(unconfirmAssignment(cat("hotel", "na"), asg("a", "hotel", "confirmed")))).toBe("CATEGORY_IS_NA"));
  it("not_started with a confirmed row is inconsistent (INVALID_CATEGORY_STATE)", () =>
    expect(errorCode(unconfirmAssignment(cat("hotel", "not_started"), asg("a", "hotel", "confirmed")))).toBe("INVALID_CATEGORY_STATE"));
  it("cancelled/assigned rows cannot be unconfirmed", () => {
    expect(errorCode(unconfirmAssignment(cat("hotel", "complete"), asg("a", "hotel", "cancelled")))).toBe("ASSIGNMENT_ALREADY_CANCELLED");
    expect(errorCode(unconfirmAssignment(cat("hotel", "complete"), asg("a", "hotel", "assigned")))).toBe("ASSIGNMENT_NOT_CONFIRMED");
  });
});

describe("CORE-3A B1 — cancel assignment", () => {
  it("assigned → cancelled", () => {
    const r = value(cancelAssignment(cat("hotel", "in_progress"), [asg("a", "hotel", "assigned")], "a"));
    expect(r.assignment.status).toBe("cancelled");
  });
  it("confirmed → cancelled", () => {
    expect(value(cancelAssignment(cat("hotel", "in_progress"), [asg("a", "hotel", "confirmed")], "a")).assignment.status).toBe("cancelled");
  });
  it("missing target → ASSIGNMENT_NOT_FOUND", () => expect(errorCode(cancelAssignment(cat("hotel", "in_progress"), [], "x"))).toBe("ASSIGNMENT_NOT_FOUND"));
  it("already cancelled is deterministic", () => expect(errorCode(cancelAssignment(cat("hotel", "in_progress"), [asg("a", "hotel", "cancelled")], "a"))).toBe("ASSIGNMENT_ALREADY_CANCELLED"));
  it("complete stays complete when remaining active rows are non-empty and all confirmed", () => {
    const rows = [asg("a", "hotel", "confirmed"), asg("b", "hotel", "confirmed")];
    expect(value(cancelAssignment(cat("hotel", "complete"), rows, "a")).category.status).toBe("complete");
  });
  it("complete reverts to in_progress when no active rows remain", () => {
    expect(value(cancelAssignment(cat("hotel", "complete"), [asg("a", "hotel", "confirmed")], "a")).category.status).toBe("in_progress");
  });
  it("complete reverts when an unconfirmed active row remains", () => {
    const rows = [asg("a", "hotel", "confirmed"), asg("b", "hotel", "assigned")];
    expect(value(cancelAssignment(cat("hotel", "complete"), rows, "a")).category.status).toBe("in_progress");
  });
});

describe("CORE-3A B1 — mark category Complete", () => {
  it("all active rows confirmed + non-empty → complete", () =>
    expect(value(markCategoryComplete(cat("hotel", "in_progress"), [asg("a", "hotel", "confirmed")])).status).toBe("complete"));
  it("zero active rows → NO_ACTIVE_ASSIGNMENTS", () =>
    expect(errorCode(markCategoryComplete(cat("hotel", "in_progress"), []))).toBe("NO_ACTIVE_ASSIGNMENTS"));
  it("any unconfirmed active row → UNCONFIRMED_ASSIGNMENTS_EXIST", () =>
    expect(errorCode(markCategoryComplete(cat("hotel", "in_progress"), [asg("a", "hotel", "confirmed"), asg("b", "hotel", "assigned")]))).toBe("UNCONFIRMED_ASSIGNMENTS_EXIST"));
  it("na cannot be completed silently (must reopen first)", () =>
    expect(errorCode(markCategoryComplete(cat("hotel", "na"), [asg("a", "hotel", "confirmed")]))).toBe("CATEGORY_IS_NA"));
  it("does not fabricate completion-audit fields (pure state only)", () =>
    expect(Object.keys(value(markCategoryComplete(cat("hotel", "in_progress"), [asg("a", "hotel", "confirmed")]))).sort()).toEqual(["category", "status"]));
});

describe("CORE-3A B1 — mark category N/A", () => {
  it("zero active rows → na", () => expect(value(markCategoryNA(cat("hotel", "not_started"), [])).status).toBe("na"));
  it("an active row → ACTIVE_ASSIGNMENTS_EXIST", () =>
    expect(errorCode(markCategoryNA(cat("hotel", "in_progress"), [asg("a", "hotel", "assigned")]))).toBe("ACTIVE_ASSIGNMENTS_EXIST"));
  it("never silently cancels existing assignments", () => {
    const rows = [asg("a", "hotel", "assigned")]; const before = snap(rows);
    const r = markCategoryNA(cat("hotel", "in_progress"), rows);
    expect(r.ok).toBe(false);
    expect(snap(rows)).toBe(before);
  });
  it("cancelled-only rows still allow na (no active)", () =>
    expect(value(markCategoryNA(cat("hotel", "in_progress"), [asg("a", "hotel", "cancelled")])).status).toBe("na"));
});

describe("CORE-3A B1 — reopen / reset category", () => {
  it("complete → in_progress", () => expect(value(reopenCategory(cat("hotel", "complete"), [])).status).toBe("in_progress"));
  it("na with no active rows → not_started", () => expect(value(reopenCategory(cat("hotel", "na"), [])).status).toBe("not_started"));
  it("na with active rows → rejected", () =>
    expect(errorCode(reopenCategory(cat("hotel", "na"), [asg("a", "hotel", "assigned")]))).toBe("ACTIVE_ASSIGNMENTS_EXIST"));
  it("not_started / in_progress have nothing to reopen (INVALID_CATEGORY_STATE)", () => {
    expect(errorCode(reopenCategory(cat("hotel", "not_started"), []))).toBe("INVALID_CATEGORY_STATE");
    expect(errorCode(reopenCategory(cat("hotel", "in_progress"), []))).toBe("INVALID_CATEGORY_STATE");
  });
  it("does not mutate the input category", () => {
    const c = cat("hotel", "complete"); const before = snap(c);
    reopenCategory(c, []);
    expect(snap(c)).toBe(before);
  });
});

describe("CORE-3A B1 — scope invariants (pure source pin)", () => {
  it("has NO import statements (fully self-contained; no React/Next/Supabase/DB/server-action deps)", () =>
    expect(MODSRC).not.toMatch(/^\s*import\b/m));
  it("has no rooming-list coupling", () => expect(MODSRC).not.toMatch(/rooming_status|roomingStatus/));
  it("has no cost-line / financial coupling", () => expect(MODSRC).not.toMatch(/cost_line|costLine|costsheet|\bamount\b|\bcurrency\b|\bprice\b/i));
  it("has no segment/day/service/country concepts", () => expect(MODSRC).not.toMatch(/segment_id|\bsegment\b|day_id|service_id|\bcountry\b/));
  it("has no financial confirmation statuses", () => expect(MODSRC).not.toMatch(/price_confirmed|voucher_received|contracted|\bpaid\b|\bbooked\b|\bpending\b/));
  it("is deterministic (no clock/random/env/crypto)", () => expect(MODSRC).not.toMatch(/Date\.now|Math\.random|process\.env|crypto\./));
});

describe("CORE-3A B1 — B0 / migration 0064 compatibility", () => {
  it("categories match the 0064 CHECK", () => {
    for (const c of SUPPLIER_ASSIGNMENT_CATEGORIES) expect(MIG).toContain(`'${c}'`);
  });
  it("category statuses match the 0064 CHECK", () => {
    for (const s of SUPPLIER_CATEGORY_STATUSES) expect(MIG).toContain(`'${s}'`);
  });
  it("assignment statuses match the 0064 CHECK", () => {
    for (const s of SUPPLIER_ASSIGNMENT_STATUSES) expect(MIG).toContain(`'${s}'`);
  });
});
