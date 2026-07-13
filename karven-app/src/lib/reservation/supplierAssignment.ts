// P2-CORE-3A B1 — Supplier assignment domain model (PURE: no DB / React / Next / Supabase / server actions / UI).
// Tested in supplierAssignment.test.ts.
//
// AQA-030: after a reservation is confirmed, the operator assigns and confirms concrete suppliers per
// category (hotel, transport, guide, restaurant) — this drives "supplier readiness". This module is the
// single authoritative, immutable source of the categories/statuses plus the PURE readiness, validation and
// transition logic. It consumes the shape locked by migration 0064 (see supplierAssignmentSchema.test.ts)
// but performs NO persistence: B2 supplies IDs/users/timestamps and writes the result; B3 renders it.
//
// Purity/immutability (repo convention, matches programmeItems.ts / itinerariesNav.ts): no imports from
// React/Next/Supabase/server actions/DB clients; canonical collections are deep-frozen; no input mutation;
// deterministic (no wall-clock, no random IDs, no environment reads, no hidden mutable state). Operational only —
// financial state stays in the separate cost-line ledger; rooming readiness is an external reservation
// concern deliberately kept OUT of this domain (a later layer may combine supplierReady && roomingReceived).

/** Recursively freeze so exported collections cannot be mutated by callers (matches programmeItems.ts). */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

// ---------------------------------------------------------------------------
// Canonical constants + types (must exactly match migration 0064 CHECKs)
// ---------------------------------------------------------------------------

/** The four mandatory supplier-readiness categories (owner-locked). No entrance/other/optional/landmark. */
export const SUPPLIER_ASSIGNMENT_CATEGORIES = deepFreeze(["hotel", "transport", "guide", "restaurant"] as const);
export type SupplierAssignmentCategory = (typeof SUPPLIER_ASSIGNMENT_CATEGORIES)[number];

/** Category-state lifecycle (owner-locked). */
export const SUPPLIER_CATEGORY_STATUSES = deepFreeze(["not_started", "in_progress", "complete", "na"] as const);
export type SupplierCategoryStatus = (typeof SUPPLIER_CATEGORY_STATUSES)[number];

/** Assignment lifecycle (owner-locked). `cancelled` is retained history, inactive. */
export const SUPPLIER_ASSIGNMENT_STATUSES = deepFreeze(["assigned", "confirmed", "cancelled"] as const);
export type SupplierAssignmentStatus = (typeof SUPPLIER_ASSIGNMENT_STATUSES)[number];

/** Runtime guards (pure callers may pass invalid data even though TS types forbid it). */
export const isSupplierAssignmentCategory = (x: unknown): x is SupplierAssignmentCategory =>
  typeof x === "string" && (SUPPLIER_ASSIGNMENT_CATEGORIES as readonly string[]).includes(x);
export const isSupplierCategoryStatus = (x: unknown): x is SupplierCategoryStatus =>
  typeof x === "string" && (SUPPLIER_CATEGORY_STATUSES as readonly string[]).includes(x);
export const isSupplierAssignmentStatus = (x: unknown): x is SupplierAssignmentStatus =>
  typeof x === "string" && (SUPPLIER_ASSIGNMENT_STATUSES as readonly string[]).includes(x);

// ---------------------------------------------------------------------------
// Minimal pure domain shapes (ONLY the fields transitions/readiness need — not the DB row)
// ---------------------------------------------------------------------------

/** Per-(reservation × category) state slice. No tenant/office/notes/timestamps/user-ids (B2 concerns). */
export interface SupplierCategoryState {
  readonly category: SupplierAssignmentCategory;
  readonly status: SupplierCategoryStatus;
}

/** One assignment slice. `id` identifies the row for targeting; catalogue FKs/notes/audit are B2 concerns. */
export interface SupplierAssignmentState {
  readonly id: string;
  readonly category: SupplierAssignmentCategory;
  readonly status: SupplierAssignmentStatus;
}

// ---------------------------------------------------------------------------
// Result style for transitions (machine-readable codes; identity is NEVER UI copy)
// ---------------------------------------------------------------------------

export type SupplierTransitionErrorCode =
  | "CATEGORY_IS_NA"
  | "NO_ACTIVE_ASSIGNMENTS"
  | "UNCONFIRMED_ASSIGNMENTS_EXIST"
  | "ACTIVE_ASSIGNMENTS_EXIST"
  | "ASSIGNMENT_NOT_FOUND"
  | "ASSIGNMENT_ALREADY_CONFIRMED"
  | "ASSIGNMENT_ALREADY_CANCELLED"
  | "ASSIGNMENT_NOT_CONFIRMED"
  | "INVALID_CATEGORY_STATE";

export interface SupplierTransitionError {
  readonly code: SupplierTransitionErrorCode;
  readonly category?: SupplierAssignmentCategory;
  readonly assignmentId?: string;
}

/** Discriminated result: transitions return the next state OR a structured invalid-transition error. */
export type DomainResult<T, E = SupplierTransitionError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

const ok = <T>(value: T): DomainResult<T> => ({ ok: true, value });
const fail = (code: SupplierTransitionErrorCode, extra?: Omit<SupplierTransitionError, "code">): DomainResult<never> =>
  ({ ok: false, error: { code, ...extra } });

// ---------------------------------------------------------------------------
// Active-assignment + readiness (pure predicates)
// ---------------------------------------------------------------------------

/** An assignment participates in readiness only while it is not cancelled. */
export function isSupplierAssignmentActive(assignment: SupplierAssignmentState): boolean {
  return assignment.status !== "cancelled";
}

/** Active assignments for a given category (cancelled history excluded). Never mutates input. */
export function activeAssignmentsForCategory(
  assignments: readonly SupplierAssignmentState[],
  category: SupplierAssignmentCategory,
): readonly SupplierAssignmentState[] {
  return assignments.filter((a) => a.category === category && isSupplierAssignmentActive(a));
}

/** Category readiness (locked formula):
 *    na  → ready ONLY when no active assignments exist (na + active is an invalid state → not ready);
 *    complete → ready when ≥1 active assignment AND every active assignment is confirmed;
 *    not_started / in_progress → not ready.
 *  `assignments` may be the whole aggregate or just this category's rows — it is filtered by category. */
export function isSupplierCategoryReady(
  state: SupplierCategoryState,
  assignments: readonly SupplierAssignmentState[],
): boolean {
  const active = activeAssignmentsForCategory(assignments, state.category);
  switch (state.status) {
    case "na":
      return active.length === 0;
    case "complete":
      return active.length >= 1 && active.every((a) => a.status === "confirmed");
    default:
      return false;
  }
}

/** Overall supplier readiness = ALL four mandatory categories ready. A missing OR duplicated category
 *  state makes the reservation not ready; non-mandatory/extra data can never make it ready. Rooming-list
 *  state is intentionally excluded (external reservation concern, combined later at the document layer). */
export function isReservationSupplierReady(
  categoryStates: readonly SupplierCategoryState[],
  assignments: readonly SupplierAssignmentState[],
): boolean {
  for (const category of SUPPLIER_ASSIGNMENT_CATEGORIES) {
    const states = categoryStates.filter((s) => s.category === category);
    if (states.length !== 1) return false; // missing or duplicate → not ready
    if (!isSupplierCategoryReady(states[0], assignments)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Aggregate validation (detect inconsistent input; never repairs/mutates state)
// ---------------------------------------------------------------------------

export type SupplierAssignmentIssueCode =
  | "DUPLICATE_CATEGORY_STATE"
  | "MISSING_MANDATORY_CATEGORY"
  | "UNKNOWN_CATEGORY"
  | "ASSIGNMENT_WITHOUT_CATEGORY_STATE"
  | "NA_WITH_ACTIVE_ASSIGNMENTS"
  | "COMPLETE_WITH_NO_ACTIVE_ASSIGNMENTS"
  | "COMPLETE_WITH_UNCONFIRMED_ASSIGNMENTS";

export interface SupplierAssignmentValidationIssue {
  readonly code: SupplierAssignmentIssueCode;
  readonly category?: SupplierAssignmentCategory;
  readonly assignmentId?: string;
}

/** Validate the current aggregate WITHOUT mutating or repairing it. The DB (0064) already guarantees
 *  most of these, but a pure caller may hand us inconsistent input, so we report — never silently fix.
 *  (An assignment cannot be "under the wrong category grouping" here: its `category` IS its grouping,
 *  and the DB one-target CHECK ties category↔catalogue target — a B0/B2 concern, not this pure slice.) */
export function validateSupplierAssignmentAggregate(
  categoryStates: readonly SupplierCategoryState[],
  assignments: readonly SupplierAssignmentState[],
): readonly SupplierAssignmentValidationIssue[] {
  const issues: SupplierAssignmentValidationIssue[] = [];
  const stateByCategory = new Map<SupplierAssignmentCategory, SupplierCategoryState>();

  for (const s of categoryStates) {
    if (!isSupplierAssignmentCategory(s.category)) {
      issues.push({ code: "UNKNOWN_CATEGORY" });
      continue;
    }
    if (stateByCategory.has(s.category)) issues.push({ code: "DUPLICATE_CATEGORY_STATE", category: s.category });
    else stateByCategory.set(s.category, s);
  }

  for (const category of SUPPLIER_ASSIGNMENT_CATEGORIES) {
    if (!stateByCategory.has(category)) issues.push({ code: "MISSING_MANDATORY_CATEGORY", category });
  }

  for (const a of assignments) {
    if (!isSupplierAssignmentCategory(a.category) || !stateByCategory.has(a.category)) {
      issues.push({ code: "ASSIGNMENT_WITHOUT_CATEGORY_STATE", category: isSupplierAssignmentCategory(a.category) ? a.category : undefined, assignmentId: a.id });
    }
  }

  for (const [category, state] of stateByCategory) {
    const active = activeAssignmentsForCategory(assignments, category);
    if (state.status === "na" && active.length > 0) issues.push({ code: "NA_WITH_ACTIVE_ASSIGNMENTS", category });
    if (state.status === "complete") {
      if (active.length === 0) issues.push({ code: "COMPLETE_WITH_NO_ACTIVE_ASSIGNMENTS", category });
      else if (!active.every((a) => a.status === "confirmed")) issues.push({ code: "COMPLETE_WITH_UNCONFIRMED_ASSIGNMENTS", category });
    }
  }

  return issues;
}

// ---------------------------------------------------------------------------
// Pure transitions — return the NEXT state or a structured error. Inputs are never mutated;
// no IDs/timestamps/users are generated (B2 supplies + persists those).
// ---------------------------------------------------------------------------

/** Effect on the CATEGORY of adding a new ACTIVE assignment (B2 creates the row itself).
 *  not_started/in_progress/complete → in_progress; na → rejected. Adding a cancelled historical row is a
 *  no-op for status and is NOT modelled here (call this only when the added row is active). */
export function addActiveAssignment(category: SupplierCategoryState): DomainResult<SupplierCategoryState> {
  if (category.status === "na") return fail("CATEGORY_IS_NA", { category: category.category });
  return ok({ ...category, status: "in_progress" });
}

/** Confirm an assignment: assigned → confirmed. Deterministic on already-confirmed/cancelled.
 *  Does NOT auto-complete the category (Complete stays explicit). */
export function confirmAssignment(assignment: SupplierAssignmentState): DomainResult<SupplierAssignmentState> {
  if (assignment.status === "cancelled") return fail("ASSIGNMENT_ALREADY_CANCELLED", { assignmentId: assignment.id });
  if (assignment.status === "confirmed") return fail("ASSIGNMENT_ALREADY_CONFIRMED", { assignmentId: assignment.id });
  return ok({ ...assignment, status: "confirmed" });
}

/** Unconfirm a confirmed assignment (→ assigned) and auto-revert the category:
 *    complete → in_progress; in_progress → in_progress; not_started → invalid; na → invalid. */
export function unconfirmAssignment(
  category: SupplierCategoryState,
  assignment: SupplierAssignmentState,
): DomainResult<{ readonly category: SupplierCategoryState; readonly assignment: SupplierAssignmentState }> {
  if (assignment.status === "cancelled") return fail("ASSIGNMENT_ALREADY_CANCELLED", { assignmentId: assignment.id });
  if (assignment.status !== "confirmed") return fail("ASSIGNMENT_NOT_CONFIRMED", { assignmentId: assignment.id });
  let nextStatus: SupplierCategoryStatus;
  switch (category.status) {
    case "complete":
    case "in_progress":
      nextStatus = "in_progress";
      break;
    case "na":
      return fail("CATEGORY_IS_NA", { category: category.category });
    default: // not_started with a confirmed assignment is inconsistent
      return fail("INVALID_CATEGORY_STATE", { category: category.category });
  }
  return ok({ category: { ...category, status: nextStatus }, assignment: { ...assignment, status: "assigned" } });
}

/** Cancel an active assignment (→ cancelled) and revert the category if it was complete:
 *    remaining active non-empty AND all confirmed → stays complete; otherwise → in_progress.
 *  `assignments` = this category's rows (active + cancelled); the target is found by id. */
export function cancelAssignment(
  category: SupplierCategoryState,
  assignments: readonly SupplierAssignmentState[],
  assignmentId: string,
): DomainResult<{ readonly category: SupplierCategoryState; readonly assignment: SupplierAssignmentState }> {
  const target = assignments.find((a) => a.id === assignmentId);
  if (!target) return fail("ASSIGNMENT_NOT_FOUND", { assignmentId });
  if (target.status === "cancelled") return fail("ASSIGNMENT_ALREADY_CANCELLED", { assignmentId });
  const remainingActive = assignments.filter(
    (a) => a.id !== assignmentId && a.category === category.category && isSupplierAssignmentActive(a),
  );
  let nextStatus: SupplierCategoryStatus = category.status;
  if (category.status === "complete") {
    nextStatus = remainingActive.length >= 1 && remainingActive.every((a) => a.status === "confirmed") ? "complete" : "in_progress";
  } else if (category.status === "na") {
    return fail("CATEGORY_IS_NA", { category: category.category });
  }
  return ok({ category: { ...category, status: nextStatus }, assignment: { ...target, status: "cancelled" } });
}

/** Mark a category Complete — allowed only with ≥1 active assignment AND every active one confirmed. */
export function markCategoryComplete(
  category: SupplierCategoryState,
  assignments: readonly SupplierAssignmentState[],
): DomainResult<SupplierCategoryState> {
  if (category.status === "na") return fail("CATEGORY_IS_NA", { category: category.category });
  const active = activeAssignmentsForCategory(assignments, category.category);
  if (active.length === 0) return fail("NO_ACTIVE_ASSIGNMENTS", { category: category.category });
  if (!active.every((a) => a.status === "confirmed")) return fail("UNCONFIRMED_ASSIGNMENTS_EXIST", { category: category.category });
  return ok({ ...category, status: "complete" });
}

/** Mark a category N/A — allowed only with zero active assignments. Never silently cancels rows. */
export function markCategoryNA(
  category: SupplierCategoryState,
  assignments: readonly SupplierAssignmentState[],
): DomainResult<SupplierCategoryState> {
  if (activeAssignmentsForCategory(assignments, category.category).length > 0) {
    return fail("ACTIVE_ASSIGNMENTS_EXIST", { category: category.category });
  }
  return ok({ ...category, status: "na" });
}

/** Explicit reopen/reset: complete → in_progress; na (no active) → not_started. Anything else rejected. */
export function reopenCategory(
  category: SupplierCategoryState,
  assignments: readonly SupplierAssignmentState[],
): DomainResult<SupplierCategoryState> {
  switch (category.status) {
    case "complete":
      return ok({ ...category, status: "in_progress" });
    case "na":
      if (activeAssignmentsForCategory(assignments, category.category).length > 0) {
        return fail("ACTIVE_ASSIGNMENTS_EXIST", { category: category.category });
      }
      return ok({ ...category, status: "not_started" });
    default:
      return fail("INVALID_CATEGORY_STATE", { category: category.category });
  }
}
