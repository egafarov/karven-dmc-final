// SLICE-03 / S7a — documentReadiness selector tests (PURE; node/vitest). Pins canonical category order,
// per-category readiness reuse of B1 (na / complete / confirmed / cancelled / multiple), aggregate
// supplierReady, rooming gating of both badges, const non-blocking flags, finalDisposition mapping (incl.
// transport internal_only in every state + no transport supplier name), deterministic issue order, purity.
import { describe, it, expect } from "vitest";
import {
  computeDocumentReadiness,
  type DocumentReadinessCategory,
  type DocumentReadinessInput,
  type DocumentReadinessResult,
} from "./documentReadiness";
import {
  SUPPLIER_ASSIGNMENT_CATEGORIES,
  type SupplierAssignmentCategory,
  type SupplierAssignmentState,
  type SupplierAssignmentStatus,
  type SupplierCategoryState,
  type SupplierCategoryStatus,
} from "./supplierAssignment";
const cat = (category: SupplierAssignmentCategory, status: SupplierCategoryStatus): SupplierCategoryState => ({ category, status });
const asg = (id: string, category: SupplierAssignmentCategory, status: SupplierAssignmentStatus): SupplierAssignmentState => ({ id, category, status });

/** four mandatory categories all complete, each with one confirmed assignment → fully supplier-ready */
const readyStates = (): SupplierCategoryState[] => SUPPLIER_ASSIGNMENT_CATEGORIES.map((c) => cat(c, "complete"));
const readyAssignments = (): SupplierAssignmentState[] => SUPPLIER_ASSIGNMENT_CATEGORIES.map((c) => asg(`${c}-1`, c, "confirmed"));

const run = (input: Partial<DocumentReadinessInput>): DocumentReadinessResult =>
  computeDocumentReadiness({
    categoryStates: input.categoryStates ?? [],
    assignments: input.assignments ?? [],
    roomingReceived: input.roomingReceived ?? false,
  });

const pick = (result: DocumentReadinessResult, c: SupplierAssignmentCategory): DocumentReadinessCategory => {
  const found = result.categories.find((x) => x.category === c);
  if (!found) throw new Error(`missing category ${c}`);
  return found;
};
describe("SLICE-03 S7a — order and structure", () => {
  it("1: categories are returned in canonical order hotel,transport,guide,restaurant", () => {
    const r = run({ categoryStates: readyStates(), assignments: readyAssignments() });
    expect(r.categories.map((c) => c.category)).toEqual(["hotel", "transport", "guide", "restaurant"]);
  });

  it("18: category objects expose only the documented numeric/enum fields (no supplier name)", () => {
    const r = run({ categoryStates: readyStates(), assignments: readyAssignments(), roomingReceived: true });
    for (const c of r.categories) {
      expect(Object.keys(c).sort()).toEqual([
        "activeCount", "category", "confirmedActiveCount", "finalDisposition",
        "isNA", "ready", "status", "unresolvedActiveCount",
      ]);
    }
    expect(JSON.stringify(r)).not.toMatch(/name|company/i);
    expect(pick(r, "transport").finalDisposition).toBe("internal_only");
  });
});
describe("SLICE-03 S7a — per-category readiness (reuses B1)", () => {
  it("2: a missing category row → not ready (not_started fallback) and supplierReady false", () => {
    const states = SUPPLIER_ASSIGNMENT_CATEGORIES.filter((c) => c !== "hotel").map((c) => cat(c, "complete"));
    const asgs = SUPPLIER_ASSIGNMENT_CATEGORIES.filter((c) => c !== "hotel").map((c) => asg(`${c}-1`, c, "confirmed"));
    const r = run({ categoryStates: states, assignments: asgs, roomingReceived: true });
    expect(pick(r, "hotel").ready).toBe(false);
    expect(pick(r, "hotel").status).toBe("not_started");
    expect(r.supplierReady).toBe(false);
  });

  it("3: na category with no active → ready true, isNA true, finalDisposition na", () => {
    const r = run({ categoryStates: [cat("hotel", "na")], assignments: [] });
    const h = pick(r, "hotel");
    expect(h.ready).toBe(true);
    expect(h.isNA).toBe(true);
    expect(h.finalDisposition).toBe("na");
    expect(h.activeCount).toBe(0);
  });

  it("4: complete with 0 active assignments → ready false", () => {
    const r = run({ categoryStates: [cat("hotel", "complete")], assignments: [] });
    expect(pick(r, "hotel").ready).toBe(false);
    expect(pick(r, "hotel").activeCount).toBe(0);
  });
  it("5: complete with an unconfirmed (assigned) active assignment → ready false", () => {
    const r = run({ categoryStates: [cat("hotel", "complete")], assignments: [asg("h1", "hotel", "assigned")] });
    const h = pick(r, "hotel");
    expect(h.ready).toBe(false);
    expect(h.activeCount).toBe(1);
    expect(h.confirmedActiveCount).toBe(0);
    expect(h.unresolvedActiveCount).toBe(1);
  });

  it("6: complete with all active confirmed → ready true, finalDisposition confirmed", () => {
    for (const c of ["hotel", "guide", "restaurant"] as const) {
      const r = run({ categoryStates: [cat(c, "complete")], assignments: [asg(`${c}1`, c, "confirmed")] });
      expect(pick(r, c).ready).toBe(true);
      expect(pick(r, c).finalDisposition).toBe("confirmed");
    }
  });

  it("7: cancelled assignments are not active and do not affect readiness", () => {
    const r = run({
      categoryStates: [cat("hotel", "complete")],
      assignments: [asg("h1", "hotel", "confirmed"), asg("h2", "hotel", "cancelled")],
    });
    const h = pick(r, "hotel");
    expect(h.activeCount).toBe(1);
    expect(h.confirmedActiveCount).toBe(1);
    expect(h.unresolvedActiveCount).toBe(0);
    expect(h.ready).toBe(true);
  });
  it("8: multiple active confirmed assignments → ready true, activeCount=confirmedActiveCount=N", () => {
    const r = run({
      categoryStates: [cat("hotel", "complete")],
      assignments: [asg("h1", "hotel", "confirmed"), asg("h2", "hotel", "confirmed"), asg("h3", "hotel", "confirmed")],
    });
    const h = pick(r, "hotel");
    expect(h.ready).toBe(true);
    expect(h.activeCount).toBe(3);
    expect(h.confirmedActiveCount).toBe(3);
    expect(h.unresolvedActiveCount).toBe(0);
  });
});
describe("SLICE-03 S7a — aggregate supplierReady, rooming gating, non-blocking", () => {
  it("9: supplierReady is true only when all four categories are ready", () => {
    const oneNotReady = run({
      categoryStates: readyStates().map((s) => (s.category === "guide" ? cat("guide", "in_progress") : s)),
      assignments: readyAssignments(),
    });
    expect(oneNotReady.supplierReady).toBe(false);
    expect(run({ categoryStates: readyStates(), assignments: readyAssignments() }).supplierReady).toBe(true);
  });

  it("10: roomingReceived false → both badges false even when supplierReady is true", () => {
    const r = run({ categoryStates: readyStates(), assignments: readyAssignments(), roomingReceived: false });
    expect(r.supplierReady).toBe(true);
    expect(r.readyForFinalItinerary).toBe(false);
    expect(r.readyForInvoice).toBe(false);
  });

  it("11: roomingReceived true + supplierReady true → both badges true", () => {
    const r = run({ categoryStates: readyStates(), assignments: readyAssignments(), roomingReceived: true });
    expect(r.readyForFinalItinerary).toBe(true);
    expect(r.readyForInvoice).toBe(true);
  });
  it("12: const non-blocking flags hold in every readiness state", () => {
    const allUnresolved = run({
      categoryStates: SUPPLIER_ASSIGNMENT_CATEGORIES.map((c) => cat(c, "not_started")),
      assignments: [],
      roomingReceived: false,
    });
    const allReady = run({ categoryStates: readyStates(), assignments: readyAssignments(), roomingReceived: true });
    for (const r of [allUnresolved, allReady]) {
      expect(r.finalItineraryHardBlocked).toBe(false);
      expect(r.invoiceHardBlocked).toBe(false);
      expect(r.canGenerateFinalItinerary).toBe(true);
      expect(r.canIssueInvoice).toBe(true);
    }
  });
});
describe("SLICE-03 S7a — finalDisposition mapping", () => {
  it("13: unresolved hotel/guide/restaurant (complete+unconfirmed or not_started) → tba", () => {
    for (const c of ["hotel", "guide", "restaurant"] as const) {
      const a = run({ categoryStates: [cat(c, "complete")], assignments: [asg("x", c, "assigned")] });
      expect(pick(a, c).finalDisposition).toBe("tba");
      const b = run({ categoryStates: [cat(c, "not_started")], assignments: [] });
      expect(pick(b, c).finalDisposition).toBe("tba");
    }
  });

  it("14: na hotel/guide/restaurant → na, never tba", () => {
    for (const c of ["hotel", "guide", "restaurant"] as const) {
      const d = pick(run({ categoryStates: [cat(c, "na")], assignments: [] }), c).finalDisposition;
      expect(d).toBe("na");
      expect(d).not.toBe("tba");
    }
  });

  it("15: confirmed-ready hotel/guide/restaurant → confirmed", () => {
    for (const c of ["hotel", "guide", "restaurant"] as const) {
      const r = run({ categoryStates: [cat(c, "complete")], assignments: [asg("x", c, "confirmed")] });
      expect(pick(r, c).finalDisposition).toBe("confirmed");
    }
  });
  it("16: transport finalDisposition is internal_only in ALL states (na, ready, unresolved)", () => {
    const na = run({ categoryStates: [cat("transport", "na")], assignments: [] });
    const ready = run({ categoryStates: [cat("transport", "complete")], assignments: [asg("t", "transport", "confirmed")] });
    const unresolved = run({ categoryStates: [cat("transport", "not_started")], assignments: [] });
    for (const r of [na, ready, unresolved]) {
      expect(pick(r, "transport").finalDisposition).toBe("internal_only");
    }
  });
});
describe("SLICE-03 S7a — issues and input purity", () => {
  it("17: transport unresolved yields its UNRESOLVED issue and keeps supplierReady false", () => {
    const states = [cat("hotel", "complete"), cat("transport", "not_started"), cat("guide", "complete"), cat("restaurant", "complete")];
    const asgs = [asg("h", "hotel", "confirmed"), asg("g", "guide", "confirmed"), asg("r", "restaurant", "confirmed")];
    const r = run({ categoryStates: states, assignments: asgs, roomingReceived: true });
    expect(r.supplierReady).toBe(false);
    expect(r.issues).toContainEqual({ code: "SUPPLIER_CATEGORY_UNRESOLVED", category: "transport" });
    expect(pick(r, "transport").finalDisposition).toBe("internal_only");
  });

  it("19: issue order is deterministic — categories (canonical) then rooming", () => {
    const states = [cat("hotel", "not_started"), cat("transport", "na"), cat("guide", "not_started"), cat("restaurant", "na")];
    const r = run({ categoryStates: states, assignments: [], roomingReceived: false });
    expect(r.issues).toEqual([
      { code: "SUPPLIER_CATEGORY_UNRESOLVED", category: "hotel" },
      { code: "SUPPLIER_CATEGORY_UNRESOLVED", category: "guide" },
      { code: "ROOMING_NOT_RECEIVED" },
    ]);
  });
  it("20: does not mutate its inputs (frozen arrays; deep-equal before/after; no throw)", () => {
    const categoryStates = Object.freeze([cat("hotel", "complete"), cat("transport", "na"), cat("guide", "not_started"), cat("restaurant", "na")]);
    const assignments = Object.freeze([asg("h1", "hotel", "confirmed"), asg("h2", "hotel", "cancelled")]);
    const input = Object.freeze({ categoryStates, assignments, roomingReceived: true });
    const before = JSON.stringify(input);
    expect(() => computeDocumentReadiness(input)).not.toThrow();
    computeDocumentReadiness(input);
    expect(JSON.stringify(input)).toBe(before);
    expect(categoryStates).toEqual([cat("hotel", "complete"), cat("transport", "na"), cat("guide", "not_started"), cat("restaurant", "na")]);
    expect(assignments).toEqual([asg("h1", "hotel", "confirmed"), asg("h2", "hotel", "cancelled")]);
  });
});
describe("SLICE-03 S7a — integration", () => {
  it("all-ready + rooming true → both badges true and no issues", () => {
    const r = run({ categoryStates: readyStates(), assignments: readyAssignments(), roomingReceived: true });
    expect(r.supplierReady).toBe(true);
    expect(r.readyForFinalItinerary).toBe(true);
    expect(r.readyForInvoice).toBe(true);
    expect(r.issues).toEqual([]);
    expect(r.categories.filter((c) => c.category !== "transport").every((c) => c.finalDisposition === "confirmed")).toBe(true);
    expect(pick(r, "transport").finalDisposition).toBe("internal_only");
  });

  it("all-na → supplierReady true, each disposition na (transport internal_only), no issues", () => {
    const r = run({ categoryStates: SUPPLIER_ASSIGNMENT_CATEGORIES.map((c) => cat(c, "na")), assignments: [], roomingReceived: true });
    expect(r.supplierReady).toBe(true);
    for (const c of ["hotel", "guide", "restaurant"] as const) {
      expect(pick(r, c).finalDisposition).toBe("na");
    }
    expect(pick(r, "transport").finalDisposition).toBe("internal_only");
    expect(r.issues).toEqual([]);
  });
});
describe("SLICE-03 S7a — invariant 21: duplicate category rows are unresolved", () => {
  it("21: a duplicated hotel row makes the category unresolved even though the first row alone is ready; others unaffected", () => {
    // control — exactly ONE hotel row (complete + a confirmed active assignment) is individually ready
    const single = run({
      categoryStates: [cat("hotel", "complete"), cat("transport", "complete"), cat("guide", "complete"), cat("restaurant", "complete")],
      assignments: readyAssignments(),
      roomingReceived: true,
    });
    expect(pick(single, "hotel").ready).toBe(true); // the first row alone WOULD be ready ...
    expect(single.supplierReady).toBe(true);

    // ... but a SECOND hotel row must make the category unresolved (matching.length !== 1)
    const dup = run({
      categoryStates: [cat("hotel", "complete"), cat("hotel", "complete"), cat("transport", "complete"), cat("guide", "complete"), cat("restaurant", "complete")],
      assignments: readyAssignments(),
      roomingReceived: true,
    });
    const h = pick(dup, "hotel");
    expect(h.ready).toBe(false);
    expect(h.isNA).toBe(false);
    expect(h.finalDisposition).toBe("tba");
    expect(h.activeCount).toBe(1); // counts stay truthful (assignments are by category, not by state row)
    expect(h.confirmedActiveCount).toBe(1);
    expect(dup.supplierReady).toBe(false);
    expect(dup.readyForFinalItinerary).toBe(false);
    expect(dup.readyForInvoice).toBe(false);
    expect(pick(dup, "guide").ready).toBe(true); // other categories remain unaffected + ready
    expect(pick(dup, "restaurant").ready).toBe(true);
    expect(pick(dup, "transport").finalDisposition).toBe("internal_only");
    expect(dup.categories.map((c) => c.category)).toEqual(["hotel", "transport", "guide", "restaurant"]);
    expect(dup.issues).toEqual([{ code: "SUPPLIER_CATEGORY_UNRESOLVED", category: "hotel" }]);
  });

  it("21: EVERY hotel/guide/restaurant category, when duplicated, becomes ready false with disposition tba", () => {
    for (const c of ["hotel", "guide", "restaurant"] as const) {
      const states = [cat("hotel", "complete"), cat("transport", "complete"), cat("guide", "complete"), cat("restaurant", "complete"), cat(c, "complete")];
      const r = run({ categoryStates: states, assignments: readyAssignments(), roomingReceived: true });
      expect(pick(r, c).ready).toBe(false);
      expect(pick(r, c).isNA).toBe(false);
      expect(pick(r, c).finalDisposition).toBe("tba");
      expect(r.issues).toContainEqual({ code: "SUPPLIER_CATEGORY_UNRESOLVED", category: c });
      expect(r.supplierReady).toBe(false);
    }
  });

  it("21: a duplicated transport row stays internal_only, still emits UNRESOLVED, keeps supplierReady false", () => {
    const dup = run({
      categoryStates: [cat("hotel", "complete"), cat("transport", "complete"), cat("transport", "complete"), cat("guide", "complete"), cat("restaurant", "complete")],
      assignments: readyAssignments(),
      roomingReceived: true,
    });
    const t = pick(dup, "transport");
    expect(t.ready).toBe(false);
    expect(t.isNA).toBe(false);
    expect(t.finalDisposition).toBe("internal_only"); // transport is never TBA and never surfaces a name
    expect(dup.supplierReady).toBe(false);
    expect(dup.issues).toContainEqual({ code: "SUPPLIER_CATEGORY_UNRESOLVED", category: "transport" });
    for (const c of ["hotel", "guide", "restaurant"] as const) expect(pick(dup, c).ready).toBe(true);
    expect(dup.categories.map((c) => c.category)).toEqual(["hotel", "transport", "guide", "restaurant"]);
  });
});
