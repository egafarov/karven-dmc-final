"use server";

// CORE-3A B2 — supplier-assignment server actions. Thin, secure wrappers over the atomic RPCs in
// migration 0065: they resolve the signed-in user (never service-role), validate input, call ONLY the
// approved transaction-safe RPCs (never independent multi-step table writes), map stable DB/domain error
// codes to a structured result, and revalidate the reservation page. Role/office/archived/transition
// enforcement lives in the DB (RLS 0064 + capability guards 0065) — these actions never re-decide it.
// No cost-line logic, no rooming readiness, no UI. Domain rules come from the B1 pure model.

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { cap } from "@/lib/validate";
import { isSupplierAssignmentCategory, type SupplierAssignmentCategory } from "@/lib/reservation/supplierAssignment";

export type SupplierAssignmentActionErrorCode =
  | "CATEGORY_NOT_FOUND" | "CATEGORY_IS_NA" | "ACTIVE_ASSIGNMENTS_EXIST" | "NO_ACTIVE_ASSIGNMENTS"
  | "UNCONFIRMED_ASSIGNMENTS_EXIST" | "ASSIGNMENT_NOT_FOUND" | "ASSIGNMENT_NOT_CONFIRMED"
  | "ASSIGNMENT_ALREADY_CONFIRMED" | "ASSIGNMENT_ALREADY_CANCELLED" | "INVALID_CATEGORY_STATE"
  | "ROLE_NOT_ALLOWED" | "OFFICE_NOT_ALLOWED" | "RESERVATION_ARCHIVED" | "INVALID_TARGET"
  | "DUPLICATE_ACTIVE_TARGET" | "NOT_SIGNED_IN" | "INVALID_INPUT" | "ERROR";

export type SupplierAssignmentActionResult<T = undefined> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly code: SupplierAssignmentActionErrorCode; readonly message: string };

const FRIENDLY: Record<SupplierAssignmentActionErrorCode, string> = {
  CATEGORY_NOT_FOUND: "Reservation or category not found.",
  CATEGORY_IS_NA: "This category is marked N/A — reopen it first.",
  ACTIVE_ASSIGNMENTS_EXIST: "Cancel or clear the assignments first.",
  NO_ACTIVE_ASSIGNMENTS: "Add at least one supplier first.",
  UNCONFIRMED_ASSIGNMENTS_EXIST: "Every supplier in this category must be confirmed first.",
  ASSIGNMENT_NOT_FOUND: "Assignment not found or not permitted.",
  ASSIGNMENT_NOT_CONFIRMED: "This assignment is not confirmed.",
  ASSIGNMENT_ALREADY_CONFIRMED: "This assignment is already confirmed.",
  ASSIGNMENT_ALREADY_CANCELLED: "This assignment is already cancelled.",
  INVALID_CATEGORY_STATE: "That change is not allowed in the current state.",
  ROLE_NOT_ALLOWED: "Your role cannot perform this action.",
  OFFICE_NOT_ALLOWED: "This reservation belongs to another office.",
  RESERVATION_ARCHIVED: "This reservation is archived and locked.",
  INVALID_TARGET: "Invalid supplier selection for this category.",
  DUPLICATE_ACTIVE_TARGET: "That supplier is already assigned in this category.",
  NOT_SIGNED_IN: "Please sign in again.",
  INVALID_INPUT: "The request was invalid.",
  ERROR: "The operation could not be completed.",
};

const KNOWN_CODES = new Set<string>(Object.keys(FRIENDLY));
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

/** Map a Supabase/Postgres error to a stable, non-leaking action error (never exposes SQL/internals). */
function fail(error: unknown): SupplierAssignmentActionResult<never> {
  const e = error as { message?: string; code?: string } | null;
  const raw = (e?.message ?? "").toString();
  for (const code of KNOWN_CODES) {
    if (raw === code || raw.includes(code)) {
      const c = code as SupplierAssignmentActionErrorCode;
      return { ok: false, code: c, message: FRIENDLY[c] };
    }
  }
  if (e?.code === "42501") return { ok: false, code: "OFFICE_NOT_ALLOWED", message: FRIENDLY.OFFICE_NOT_ALLOWED };
  if (e?.code === "23505") return { ok: false, code: "DUPLICATE_ACTIVE_TARGET", message: FRIENDLY.DUPLICATE_ACTIVE_TARGET };
  if (e?.code === "23514" || e?.code === "23503") return { ok: false, code: "INVALID_TARGET", message: FRIENDLY.INVALID_TARGET };
  return { ok: false, code: "ERROR", message: FRIENDLY.ERROR };
}
const bad = (code: SupplierAssignmentActionErrorCode): SupplierAssignmentActionResult<never> => ({ ok: false, code, message: FRIENDLY[code] });
const note = (n: unknown): string | null => { const t = cap(n, 1000); return t.length ? t : null; };

/** Route a single catalogue target id to the category-specific RPC columns (exactly one populated). */
function routeTarget(category: SupplierAssignmentCategory, targetId: string, menuId: string | null) {
  return {
    p_hotel_supplier_id: category === "hotel" ? targetId : null,
    p_restaurant_id: category === "restaurant" ? targetId : null,
    p_restaurant_menu_id: category === "restaurant" ? menuId : null,
    p_guide_id: category === "guide" ? targetId : null,
    p_transport_company_id: category === "transport" ? targetId : null,
  };
}

export interface AssignSupplierInput {
  reservationId: string; category: string; targetId: string; restaurantMenuId?: string | null; note?: string | null;
}

/** 8.1 — assign a supplier (regular/supervisor/master/admin). Creates/updates the category atomically. */
export async function assignReservationSupplier(input: AssignSupplierInput): Promise<SupplierAssignmentActionResult<{ id: string }>> {
  if (!isUuid(input?.reservationId)) return bad("INVALID_INPUT");
  if (!isSupplierAssignmentCategory(input?.category)) return bad("INVALID_TARGET");
  if (!isUuid(input?.targetId)) return bad("INVALID_TARGET");
  if (input.restaurantMenuId != null && input.category !== "restaurant") return bad("INVALID_TARGET");
  if (input.restaurantMenuId != null && !isUuid(input.restaurantMenuId)) return bad("INVALID_TARGET");
  const menu = input.category === "restaurant" && isUuid(input.restaurantMenuId) ? input.restaurantMenuId : null;
  let supabase; try { ({ supabase } = await actionContext()); } catch { return bad("NOT_SIGNED_IN"); }
  const { data, error } = await supabase.rpc("core3a_assign_supplier", {
    p_reservation_id: input.reservationId, p_category: input.category,
    ...routeTarget(input.category, input.targetId, menu), p_note: note(input.note),
  });
  if (error) return fail(error);
  revalidatePath(`/reservations/${input.reservationId}`);
  return { ok: true, data: { id: data as string } };
}

export interface UpdateAssignmentInput {
  assignmentId: string; reservationId: string; category: string; targetId: string; restaurantMenuId?: string | null; note?: string | null;
}

/** 8.2 — edit an UNCONFIRMED assignment's target/menu/note (category & reservation immutable). */
export async function updateReservationSupplierAssignment(input: UpdateAssignmentInput): Promise<SupplierAssignmentActionResult> {
  if (!isUuid(input?.assignmentId) || !isUuid(input?.reservationId)) return bad("INVALID_INPUT");
  if (!isSupplierAssignmentCategory(input?.category)) return bad("INVALID_TARGET");
  if (!isUuid(input?.targetId)) return bad("INVALID_TARGET");
  if (input.restaurantMenuId != null && input.category !== "restaurant") return bad("INVALID_TARGET");
  if (input.restaurantMenuId != null && !isUuid(input.restaurantMenuId)) return bad("INVALID_TARGET");
  const menu = input.category === "restaurant" && isUuid(input.restaurantMenuId) ? input.restaurantMenuId : null;
  let supabase; try { ({ supabase } = await actionContext()); } catch { return bad("NOT_SIGNED_IN"); }
  const { error } = await supabase.rpc("core3a_update_assignment", {
    p_assignment_id: input.assignmentId, ...routeTarget(input.category, input.targetId, menu), p_note: note(input.note),
  });
  if (error) return fail(error);
  revalidatePath(`/reservations/${input.reservationId}`);
  return { ok: true, data: undefined };
}

/** shared runner for single-assignment RPCs (confirm/unconfirm/cancel). */
async function assignmentOp(rpc: string, assignmentId: string, reservationId: string): Promise<SupplierAssignmentActionResult> {
  if (!isUuid(assignmentId) || !isUuid(reservationId)) return bad("INVALID_INPUT");
  let supabase; try { ({ supabase } = await actionContext()); } catch { return bad("NOT_SIGNED_IN"); }
  const { error } = await supabase.rpc(rpc, { p_assignment_id: assignmentId });
  if (error) return fail(error);
  revalidatePath(`/reservations/${reservationId}`);
  return { ok: true, data: undefined };
}

/** shared runner for category-state RPCs (complete/na/reopen). */
async function categoryOp(rpc: string, reservationId: string, category: string): Promise<SupplierAssignmentActionResult> {
  if (!isUuid(reservationId)) return bad("INVALID_INPUT");
  if (!isSupplierAssignmentCategory(category)) return bad("INVALID_TARGET");
  let supabase; try { ({ supabase } = await actionContext()); } catch { return bad("NOT_SIGNED_IN"); }
  const { error } = await supabase.rpc(rpc, { p_reservation_id: reservationId, p_category: category });
  if (error) return fail(error);
  revalidatePath(`/reservations/${reservationId}`);
  return { ok: true, data: undefined };
}

/** 8.3 — confirm (master/admin). */
export async function confirmReservationSupplierAssignment(assignmentId: string, reservationId: string): Promise<SupplierAssignmentActionResult> {
  return assignmentOp("core3a_confirm_assignment", assignmentId, reservationId);
}
/** 8.4 — unconfirm (master/admin); reverts a complete category. */
export async function unconfirmReservationSupplierAssignment(assignmentId: string, reservationId: string): Promise<SupplierAssignmentActionResult> {
  return assignmentOp("core3a_unconfirm_assignment", assignmentId, reservationId);
}
/** 8.5 — cancel (assigned by any office writer; confirmed by master/admin). */
export async function cancelReservationSupplierAssignment(assignmentId: string, reservationId: string): Promise<SupplierAssignmentActionResult> {
  return assignmentOp("core3a_cancel_assignment", assignmentId, reservationId);
}
/** 8.6 — mark category Complete (master/admin). */
export async function markReservationSupplierCategoryComplete(reservationId: string, category: string): Promise<SupplierAssignmentActionResult> {
  return categoryOp("core3a_mark_category_complete", reservationId, category);
}
/** 8.7 — mark category N/A (master/admin). */
export async function markReservationSupplierCategoryNA(reservationId: string, category: string): Promise<SupplierAssignmentActionResult> {
  return categoryOp("core3a_mark_category_na", reservationId, category);
}
/** 8.8 — reopen a complete/na category (master/admin). */
export async function reopenReservationSupplierCategory(reservationId: string, category: string): Promise<SupplierAssignmentActionResult> {
  return categoryOp("core3a_reopen_category", reservationId, category);
}
/** 8.9 — update a category note (regular+); never changes readiness status. */
export async function updateReservationSupplierCategoryNote(reservationId: string, category: string, noteText: string | null): Promise<SupplierAssignmentActionResult> {
  if (!isUuid(reservationId)) return bad("INVALID_INPUT");
  if (!isSupplierAssignmentCategory(category)) return bad("INVALID_TARGET");
  let supabase; try { ({ supabase } = await actionContext()); } catch { return bad("NOT_SIGNED_IN"); }
  const { error } = await supabase.rpc("core3a_update_category_note", { p_reservation_id: reservationId, p_category: category, p_note: note(noteText) });
  if (error) return fail(error);
  revalidatePath(`/reservations/${reservationId}`);
  return { ok: true, data: undefined };
}
