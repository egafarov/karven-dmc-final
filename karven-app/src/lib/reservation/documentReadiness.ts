// SLICE-03 / S7a — Document-readiness selector (PURE / deterministic foundation).
//
// Projects the B1 supplier-assignment domain (./supplierAssignment) plus one external rooming-received
// flag into a per-category + aggregate "ready for final documents" view. It REUSES B1 readiness
// (isReservationSupplierReady / isSupplierCategoryReady / activeAssignmentsForCategory) instead of
// duplicating those rules, adding only the document-layer projection (final dispositions + issue list).
//
// Purity/immutability (matches supplierAssignment.ts): the ONLY import is the sibling pure module
// "./supplierAssignment" — NO React/Next/Supabase/DB/server-action/env imports. No I/O, no Date.now /
// Math.random, no hidden state, no input mutation (filter/map only) → fully deterministic output.
//
// SCOPE (owner-locked): readiness ≠ issuance PERMISSION. This selector reports readiness/badges only and
// is intentionally NON-blocking — finalItineraryHardBlocked / invoiceHardBlocked are const false, and
// canGenerateFinalItinerary / canIssueInvoice are const true; hard gating belongs to a later slice. It is
// NOT wired into any consumer yet (S4 / S7 consume it later). Transport is document-internal: its
// finalDisposition is ALWAYS "internal_only" and NO transport supplier/company name is ever produced here
// (this slice carries no supplier names at all).
import {
  SUPPLIER_ASSIGNMENT_CATEGORIES,
  activeAssignmentsForCategory,
  isReservationSupplierReady,
  isSupplierCategoryReady,
  type SupplierAssignmentCategory,
  type SupplierAssignmentState,
  type SupplierCategoryState,
  type SupplierCategoryStatus,
} from "./supplierAssignment";
/** Document-layer disposition per category. `internal_only` is transport (never surfaced with a name). */
export type FinalDisposition = "confirmed" | "tba" | "na" | "internal_only";

/** Per-category readiness projection — numeric/enum only; carries NO supplier identity/name. */
export interface DocumentReadinessCategory {
  readonly category: SupplierAssignmentCategory;
  readonly status: SupplierCategoryStatus;
  readonly ready: boolean;
  readonly isNA: boolean;
  readonly activeCount: number;
  readonly confirmedActiveCount: number;
  readonly unresolvedActiveCount: number;
  readonly finalDisposition: FinalDisposition;
}
/** Machine-readable issue codes (identity is never UI copy). */
export type DocumentReadinessIssueCode = "SUPPLIER_CATEGORY_UNRESOLVED" | "ROOMING_NOT_RECEIVED";

/** One readiness issue. `category` is present for per-category issues, absent for the rooming issue. */
export interface DocumentReadinessIssue {
  readonly code: DocumentReadinessIssueCode;
  readonly category?: SupplierAssignmentCategory;
}

/** Pure input: raw B1 category states + assignments, plus the external rooming-received flag. */
export interface DocumentReadinessInput {
  readonly categoryStates: readonly SupplierCategoryState[];
  readonly assignments: readonly SupplierAssignmentState[];
  readonly roomingReceived: boolean;
}
/** Aggregate result. The four Blocked/can flags are const literals: readiness ≠ issuance permission. */
export interface DocumentReadinessResult {
  readonly categories: readonly DocumentReadinessCategory[];
  readonly supplierReady: boolean;
  readonly roomingReceived: boolean;
  readonly readyForFinalItinerary: boolean;
  readonly readyForInvoice: boolean;
  readonly finalItineraryHardBlocked: false;
  readonly invoiceHardBlocked: false;
  readonly canGenerateFinalItinerary: true;
  readonly canIssueInvoice: true;
  readonly issues: readonly DocumentReadinessIssue[];
}
/**
 * Compute document readiness from supplier-assignment state + the rooming flag. PURE / deterministic:
 * reuses B1 readiness, never mutates inputs, emits categories in canonical order
 * (hotel, transport, guide, restaurant) and issues in canonical order followed by the rooming issue.
 */
export function computeDocumentReadiness(input: DocumentReadinessInput): DocumentReadinessResult {
  const categories: readonly DocumentReadinessCategory[] = SUPPLIER_ASSIGNMENT_CATEGORIES.map(
    (cat): DocumentReadinessCategory => {
      const matching = input.categoryStates.filter((s) => s.category === cat);
      // Invariant 21: a category is resolvable ONLY with EXACTLY ONE state row. Missing (0) or duplicate
      // (>1) rows are UNRESOLVED at category level, mirroring isReservationSupplierReady (states.length
      // !== 1 → not ready) so the per-category view can never contradict the aggregate supplierReady.
      const hasExactlyOneState = matching.length === 1;
      const state: SupplierCategoryState = matching[0] ?? { category: cat, status: "not_started" };
      const active = activeAssignmentsForCategory(input.assignments, cat);
      const confirmedActiveCount = active.filter((a) => a.status === "confirmed").length;
      const unresolvedActiveCount = active.length - confirmedActiveCount;
      const ready = hasExactlyOneState && isSupplierCategoryReady(state, input.assignments);
      const isNA = hasExactlyOneState && state.status === "na";
      const finalDisposition: FinalDisposition =
        cat === "transport" ? "internal_only" : isNA ? "na" : ready ? "confirmed" : "tba";
      return {
        category: cat,
        status: state.status,
        ready,
        isNA,
        activeCount: active.length,
        confirmedActiveCount,
        unresolvedActiveCount,
        finalDisposition,
      };
    },
  );
  const supplierReady = isReservationSupplierReady(input.categoryStates, input.assignments);
  const readyForFinalItinerary = supplierReady && input.roomingReceived;
  const readyForInvoice = supplierReady && input.roomingReceived;

  const issues: DocumentReadinessIssue[] = [];
  for (const category of categories) {
    if (!category.ready) issues.push({ code: "SUPPLIER_CATEGORY_UNRESOLVED", category: category.category });
  }
  if (!input.roomingReceived) issues.push({ code: "ROOMING_NOT_RECEIVED" });

  return {
    categories,
    supplierReady,
    roomingReceived: input.roomingReceived,
    readyForFinalItinerary,
    readyForInvoice,
    finalItineraryHardBlocked: false,
    invoiceHardBlocked: false,
    canGenerateFinalItinerary: true,
    canIssueInvoice: true,
    issues,
  };
}