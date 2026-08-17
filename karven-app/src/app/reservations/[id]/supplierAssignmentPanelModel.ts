// P2-CORE-3A B3 — PURE view-model/adapter for the reservation supplier-assignment panel.
// No React, no Supabase, no Next, no server actions, no env, no DB access (tested in
// SupplierAssignmentPanel.test.tsx). It maps the raw DB rows locked by migration 0064 plus the
// per-category catalogues into a presentational model, and derives ALL readiness strictly from the
// B1 pure domain model (isSupplierCategoryReady / isReservationSupplierReady). Ledger money columns
// are never carried here — AQA-030/AQA-031 financial separation.
// Relative import (not "@/") so the pure module resolves in node vitest without alias config,
// matching the repo's test-touched pure modules (participantEditorLogic.ts).

import {
  SUPPLIER_ASSIGNMENT_CATEGORIES,
  isSupplierAssignmentCategory,
  isSupplierCategoryStatus,
  isSupplierAssignmentStatus,
  isSupplierCategoryReady,
  isReservationSupplierReady,
  markCategoryComplete,
  markCategoryNA,
  type SupplierAssignmentCategory,
  type SupplierCategoryStatus,
  type SupplierAssignmentStatus,
  type SupplierCategoryState,
  type SupplierAssignmentState,
} from "../../../lib/reservation/supplierAssignment";

/* ─── injected server actions (bound in the connected wrapper; mocked in tests) ─────────────────
 * A local structural mirror of the B2 action result keeps this pure module free of any server-
 * directive import; the real B2 actions (SupplierAssignmentActionResult) are structurally assignable. */
export type SupplierActionOutcome<T = undefined> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly code: string; readonly message: string };

export interface AssignSupplierArgs {
  reservationId: string; category: string; targetId: string;
  restaurantMenuId?: string | null; note?: string | null;
}
export interface UpdateAssignmentArgs extends AssignSupplierArgs { assignmentId: string }

export interface SupplierPanelActions {
  assignReservationSupplier(input: AssignSupplierArgs): Promise<SupplierActionOutcome<{ id: string }>>;
  updateReservationSupplierAssignment(input: UpdateAssignmentArgs): Promise<SupplierActionOutcome>;
  confirmReservationSupplierAssignment(assignmentId: string, reservationId: string): Promise<SupplierActionOutcome>;
  unconfirmReservationSupplierAssignment(assignmentId: string, reservationId: string): Promise<SupplierActionOutcome>;
  cancelReservationSupplierAssignment(assignmentId: string, reservationId: string): Promise<SupplierActionOutcome>;
  markReservationSupplierCategoryComplete(reservationId: string, category: string): Promise<SupplierActionOutcome>;
  markReservationSupplierCategoryNA(reservationId: string, category: string): Promise<SupplierActionOutcome>;
  reopenReservationSupplierCategory(reservationId: string, category: string): Promise<SupplierActionOutcome>;
  updateReservationSupplierCategoryNote(reservationId: string, category: string, noteText: string | null): Promise<SupplierActionOutcome>;
}

/* ─── raw DB row shapes (only the fields the panel needs; no money/audit columns) ─────────────── */

export interface CategoryRow { category: string; status: string; note: string | null }
export interface AssignmentRow {
  id: string; category: string; status: string;
  hotel_supplier_id: string | null; restaurant_id: string | null; restaurant_menu_id: string | null;
  guide_id: string | null; transport_company_id: string | null; note: string | null;
}
export interface HotelRow { id: string; name: string; city: string | null; active: boolean }
// RP4: halal + capacity are OPTIONAL so existing callers/fixtures that omit them still type-check;
// the reservation loader supplies them so the picker can show suitability at selection time.
export interface RestaurantRow { id: string; name: string; city: string | null; active: boolean; halal?: string | null; capacity?: number | null }
export interface MenuRow { id: string; restaurant_id: string; name: string; menu_type: string; applies: string; active: boolean }
export interface GuideRow { id: string; first_name: string; last_name: string; nickname: string | null; active: boolean }
export interface TransportRow { id: string; name: string; city: string | null; active: boolean }

export interface SupplierCatalogues {
  hotels: readonly HotelRow[];
  restaurants: readonly RestaurantRow[];
  menus: readonly MenuRow[];
  guides: readonly GuideRow[];
  transports: readonly TransportRow[];
}

/** The full read-only payload the loader hands to the panel (server truth; never mutated). */
export interface SupplierPanelData extends SupplierCatalogues {
  categoryRows: readonly CategoryRow[];
  assignmentRows: readonly AssignmentRow[];
  roomingReceived: boolean;
}

/* ─── rooming mapping (external reservation concern; consumed read-only per §5) ────────────────
 * "Rooming received" for document readiness = the list actually arrived (received, or received and
 * already forwarded to the hotel). partial / not_received are NOT received. */
export function isRoomingReceived(status: string | null | undefined): boolean {
  return status === "received" || status === "sent_to_hotel";
}

/* ─── labels + role capability sets (UI convenience only; RLS 0064 + guards 0065 are the boundary) ── */

export const CATEGORY_LABEL: Record<SupplierAssignmentCategory, string> = {
  hotel: "Hotel", transport: "Transport", guide: "Guide", restaurant: "Restaurants",
};
export const CATEGORY_STATUS_LABEL: Record<SupplierCategoryStatus, string> = {
  not_started: "Not started", in_progress: "In progress", complete: "Complete", na: "N/A",
};
export const ASSIGNMENT_STATUS_LABEL: Record<SupplierAssignmentStatus, string> = {
  assigned: "Assigned", confirmed: "Confirmed", cancelled: "Cancelled",
};

// Regular/Supervisor/Master/Admin may add + edit assigned + cancel assigned + edit the note.
const ROLES_CAN_ASSIGN: ReadonlySet<string> = new Set(["regular", "supervisor", "master", "admin"]);
// Only Master/Admin may confirm/unconfirm, Complete/N-A/reopen, and cancel a confirmed row.
const ROLES_CAN_MANAGE: ReadonlySet<string> = new Set(["master", "admin"]);

/* ─────────────────────────────────────────────────────────────────────────────
   INV-READY-02 — SAYING WHO CONFIRMS, TO THE ROLES THAT CANNOT.
   ─────────────────────────────────────────────────────────────────────────────
   THE DEFECT, from Round 2/3 alpha. A supervisor assigned all four categories, set rooming to
   received, reconciled the cost lines, and watched "Suppliers ready" and "Operationally ready to
   invoice" stay No. They were doing everything they were allowed to do — and everything they were
   NOT allowed to do had simply vanished from the screen. `{row.canConfirm && <button…>}` renders
   nothing for a supervisor: no control, no greyed control, no reason. The panel names the rule in
   the abstract ("suppliers confirmed & rooming received") but never says WHO confirms, so the only
   available reading was that the feature is broken.
   
   THE CURE, and its limits. Nothing about permissions, readiness or invoicing changes — the rule
   is the owner's and it stands. What changes is that a role which cannot pass the gate is TOLD
   the gate exists, who holds it, and what they themselves can still do. That is the pattern the
   reservations cockpit already uses for the invoice button: rendered, disabled, with the reason on
   it, rather than absent.

   WHO SEES IT. Exactly the roles that can assign but cannot manage — Regular and Supervisor — and
   only while the reservation is live. Master/Admin have the real controls and need no sentence.
   Finance is not in ROLES_CAN_ASSIGN at all, so it is untouched by construction: this slice must
   not hand Finance a supplier affordance it never had, not even a disabled one. An archived or
   cancelled reservation already carries `lockedReason`, and a second explanation there would be
   noise arguing with the banner above it. */

/** The one explanation, and the only place it is spelled. It says what the operator CAN do first —
 *  they have just done a real piece of work and the screen should not open by refusing them — then
 *  who finishes it. "Ask an Admin or Master" is the same real-world next move the template and
 *  account refusals already use; KARVEN has no in-app request or hand-off queue, and promising one
 *  here would send an operator hunting for a button that does not exist. */
export const SUPPLIER_CONFIRM_GATE =
  "You can add, change and cancel suppliers here. Confirming them — and marking a category "
  + "complete or N/A — is done by an Admin or Master. Ask one to review this reservation once the "
  + "suppliers are final.";

/** On the disabled control itself. Short, because it sits in a `title` beside a button. */
export const SUPPLIER_CONFIRM_GATE_SHORT =
  "Only an Admin or Master can confirm a supplier.";
export const SUPPLIER_COMPLETE_GATE_SHORT =
  "Only an Admin or Master can mark a category complete or N/A.";
/** NIT-1 — a category that is already complete or N/A has no Complete button to offer, for anybody.
 *  A Master sees Reopen there; a gated role saw a disabled "Mark complete" on something already
 *  complete, which is a control that would be meaningless even if they could press it. The two
 *  footers now branch the same way, so the gated screen is the manager's screen with the power
 *  taken out — not a different screen. */
export const SUPPLIER_REOPEN_GATE_SHORT =
  "Only an Admin or Master can reopen a completed category.";

/** Beside the readiness figures, because that is where an operator looks when asking why the flag
 *  has not moved. It restates the FORMULA — every assignment confirmed, all four categories
 *  complete or N/A — and does not mention invoicing: who may issue an invoice is a separate rule
 *  on a separate screen, and conflating them is what produced the original report. */
export const SUPPLIER_READINESS_GATE_NOTE =
  "“Suppliers ready” turns to Yes once every assignment is confirmed and all four "
  + "categories are marked complete or N/A — both done by an Admin or Master.";

/** Every sentence this gate can put in front of an operator, so the bans below are executed over
 *  ALL of them rather than over whichever ones a test remembered. */
export const SUPPLIER_GATE_SENTENCES: readonly string[] = Object.freeze([
  SUPPLIER_CONFIRM_GATE, SUPPLIER_CONFIRM_GATE_SHORT, SUPPLIER_COMPLETE_GATE_SHORT,
  SUPPLIER_REOPEN_GATE_SHORT, SUPPLIER_READINESS_GATE_NOTE,
]);

/** Guide display name: nickname when present, else "First Last". Never blank. */
export function guideDisplayName(g: { first_name: string; last_name: string; nickname: string | null }): string {
  const nick = (g.nickname ?? "").trim();
  if (nick) return nick;
  return `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Guide";
}

/** NIT-1 — a category whose disposition has been DECIDED: Complete or N/A. The only footer control
 *  it has is Reopen, for anyone. Named once so the manager branch and the gated branch cannot
 *  drift into disagreeing about which of the two footers a category gets. */
const settled = (s: SupplierCategoryStatus): boolean => s === "complete" || s === "na";

const asCategoryStatus = (s: string): SupplierCategoryStatus => (isSupplierCategoryStatus(s) ? s : "not_started");
const asAssignmentStatus = (s: string): SupplierAssignmentStatus => (isSupplierAssignmentStatus(s) ? s : "assigned");

/* ─── view-model shapes ───────────────────────────────────────────────────────────────────────── */

export interface CatalogueOption { readonly id: string; readonly label: string; readonly sublabel: string | null }
export interface MenuOption { readonly id: string; readonly restaurantId: string; readonly label: string }

export interface AssignmentRowVM {
  readonly id: string;
  readonly category: SupplierAssignmentCategory;
  readonly status: SupplierAssignmentStatus;
  readonly statusLabel: string;
  readonly targetId: string;          // catalogue id — used only to prefill the edit form, never rendered
  readonly targetName: string;
  readonly menuId: string | null;
  readonly menuName: string | null;
  readonly note: string | null;
  readonly canConfirm: boolean;
  readonly canUnconfirm: boolean;
  readonly canEdit: boolean;
  readonly canCancel: boolean;
  /** INV-READY-02 — this row is waiting for a confirmation THIS viewer may not give. Never true at
   *  the same time as `canConfirm`: one of them renders a live button, the other a disabled one
   *  carrying the reason. Both false means there is nothing to say (already confirmed, cancelled,
   *  a locked reservation, or a viewer with no business here at all). */
  readonly confirmGated: boolean;
}

export interface CategoryVM {
  readonly category: SupplierAssignmentCategory;
  readonly label: string;
  readonly status: SupplierCategoryStatus;
  readonly statusLabel: string;
  readonly ready: boolean;
  readonly note: string;
  readonly activeRows: readonly AssignmentRowVM[];
  readonly cancelledRows: readonly AssignmentRowVM[];
  readonly options: readonly CatalogueOption[];   // active catalogue, minus already-active targets
  readonly menuOptions: readonly MenuOption[];     // restaurant only (active); filtered by restaurant in the View
  readonly canAdd: boolean;
  readonly canEditNote: boolean;
  readonly canManage: boolean;    // Master/Admin on a live reservation → sees Complete/N-A/Reopen affordances
  readonly canMarkComplete: boolean;
  readonly canMarkNA: boolean;
  readonly canReopen: boolean;
  /** INV-READY-02 — the Complete / N-A footer belongs to a role this viewer is not. Never true at
   *  the same time as `canManage`, and — NIT-1 — never at the same time as `reopenGated`: they are
   *  the two halves of the manager footer's own branch, seen from the other side of the gate. */
  readonly manageGated: boolean;
  /** NIT-1 — the category is already complete or N/A, so the only control that exists there is
   *  Reopen, and it is not this viewer's to press. */
  readonly reopenGated: boolean;
}

export interface DocReadiness {
  readonly supplierReady: boolean;
  readonly roomingReceived: boolean;
  readonly finalItineraryReady: boolean;
  readonly invoiceReady: boolean;
}

export interface SupplierPanelModel {
  readonly categories: readonly CategoryVM[];
  readonly readyCount: number;
  readonly totalCategories: number;
  readonly supplierReady: boolean;
  readonly doc: DocReadiness;
  readonly lockedReason: string | null;   // archived/cancelled banner (null when live)
  readonly isFinance: boolean;
  /** INV-READY-02 — the explanation for a viewer who can assign suppliers but cannot confirm them.
   *  Null for everyone else, which is what keeps Master/Admin and Finance byte-identical. */
  readonly confirmGate: string | null;
}

/* ─── name resolution + catalogue options (pure) ──────────────────────────────────────────────── */

interface MenuInfo { name: string; applies: string; restaurantId: string }
interface NameMaps {
  hotels: Map<string, string>; restaurants: Map<string, string>;
  guides: Map<string, string>; transports: Map<string, string>; menus: Map<string, MenuInfo>;
}

/** Operational menu label: "<name> · <Lunch|Dinner|Both>" (meal period; never cost/currency). */
export const menuOptionLabel = (m: { name: string; applies: string }): string => `${m.name} · ${m.applies}`;

/** Resolve the catalogue target of one assignment row for the current category. Falls back to a
 *  neutral operational label when the catalogue row is not visible (RLS) or was deactivated. */
function targetInfo(row: AssignmentRow, cat: SupplierAssignmentCategory, names: NameMaps):
  { targetId: string; targetName: string; menuId: string | null; menuName: string | null } {
  if (cat === "hotel") {
    const id = row.hotel_supplier_id ?? "";
    return { targetId: id, targetName: names.hotels.get(id) ?? "Hotel supplier", menuId: null, menuName: null };
  }
  if (cat === "transport") {
    const id = row.transport_company_id ?? "";
    return { targetId: id, targetName: names.transports.get(id) ?? "Transport company", menuId: null, menuName: null };
  }
  if (cat === "guide") {
    const id = row.guide_id ?? "";
    return { targetId: id, targetName: names.guides.get(id) ?? "Guide", menuId: null, menuName: null };
  }
  // restaurant (+ optional menu belonging to that restaurant)
  const id = row.restaurant_id ?? "";
  const menuId = row.restaurant_menu_id ?? null;
  const info = menuId ? names.menus.get(menuId) ?? null : null;
  return {
    targetId: id, targetName: names.restaurants.get(id) ?? "Restaurant",
    menuId, menuName: info ? menuOptionLabel(info) : null,
  };
}

/** RP4 — operator-facing restaurant picker sublabel: "city · ≤N pax · <halal>". These are the
 *  suitability signals a group operator needs while CHOOSING a restaurant (capacity fit + halal),
 *  surfaced at selection time, not only in the catalogue list. Purely presentational — never any
 *  cost / commission / financial data (AQA-030/031). Missing parts drop out; null when nothing. */
export function restaurantPickerSublabel(r: { city: string | null; halal?: string | null; capacity?: number | null }): string | null {
  const parts = [
    (r.city ?? "").trim() || null,
    typeof r.capacity === "number" && r.capacity > 0 ? `≤${r.capacity} pax` : null,
    (r.halal ?? "").trim() || null,
  ].filter(Boolean) as string[];
  return parts.length ? parts.join(" · ") : null;
}

/** Active catalogue rows for a category, excluding ids already assigned as an active target (§9). */
function catalogueOptions(cat: SupplierAssignmentCategory, data: SupplierCatalogues, exclude: ReadonlySet<string>): CatalogueOption[] {
  if (cat === "hotel") return data.hotels.filter((h) => h.active && !exclude.has(h.id)).map((h) => ({ id: h.id, label: h.name, sublabel: h.city }));
  if (cat === "transport") return data.transports.filter((t) => t.active && !exclude.has(t.id)).map((t) => ({ id: t.id, label: t.name, sublabel: t.city }));
  if (cat === "guide") return data.guides.filter((g) => g.active && !exclude.has(g.id)).map((g) => ({ id: g.id, label: guideDisplayName(g), sublabel: null }));
  return data.restaurants.filter((r) => r.active && !exclude.has(r.id)).map((r) => ({ id: r.id, label: r.name, sublabel: restaurantPickerSublabel(r) }));
}

/* ─── the builder: raw rows + catalogues + role + status → presentational model ────────────────── */

export interface BuildInput {
  data: SupplierPanelData;
  role: string;
  archived: boolean;
  cancelled: boolean;
}

export function buildSupplierPanelModel({ data, role, archived, cancelled }: BuildInput): SupplierPanelModel {
  const isFinance = role === "finance";
  const writable = !archived && !cancelled;           // reservation-level editability (DB blocks archived)
  const canAssignRole = writable && ROLES_CAN_ASSIGN.has(role);
  const canManageRole = writable && ROLES_CAN_MANAGE.has(role);
  // INV-READY-02 — "can do the work, cannot close it". Derived from the SAME two role sets the
  // controls are derived from, so the explanation cannot appear for a role that has the buttons,
  // nor go missing for a role that does not. Finance fails `canAssignRole` and is untouched.
  const gated = canAssignRole && !canManageRole;
  const lockedReason = archived
    ? "This reservation is archived — supplier assignment is locked."
    : cancelled ? "This reservation is cancelled — supplier assignment is locked." : null;

  const names: NameMaps = {
    hotels: new Map(data.hotels.map((h) => [h.id, h.name])),
    restaurants: new Map(data.restaurants.map((r) => [r.id, r.name])),
    guides: new Map(data.guides.map((g) => [g.id, guideDisplayName(g)])),
    transports: new Map(data.transports.map((t) => [t.id, t.name])),
    menus: new Map(data.menus.map((m) => [m.id, { name: m.name, applies: m.applies, restaurantId: m.restaurant_id }])),
  };

  // B1 shapes. Missing category rows are intentionally NOT synthesized into categoryStates so that
  // isReservationSupplierReady applies its own "missing category → not ready" rule (§17.13). Per-row
  // note + a not_started fallback for display are handled per category below.
  const stateByCat = new Map<SupplierAssignmentCategory, SupplierCategoryState>();
  const noteByCat = new Map<SupplierAssignmentCategory, string>();
  for (const row of data.categoryRows) {
    if (!isSupplierAssignmentCategory(row.category)) continue;
    if (!stateByCat.has(row.category)) stateByCat.set(row.category, { category: row.category, status: asCategoryStatus(row.status) });
    noteByCat.set(row.category, row.note ?? "");
  }
  const categoryStates: SupplierCategoryState[] = [...stateByCat.values()];
  const assignments: SupplierAssignmentState[] = data.assignmentRows
    .filter((a) => isSupplierAssignmentCategory(a.category))
    .map((a) => ({ id: a.id, category: a.category as SupplierAssignmentCategory, status: asAssignmentStatus(a.status) }));

  const categories: CategoryVM[] = SUPPLIER_ASSIGNMENT_CATEGORIES.map((cat) => {
    const state: SupplierCategoryState = stateByCat.get(cat) ?? { category: cat, status: "not_started" };
    const ready = isSupplierCategoryReady(state, assignments);
    const rowsForCat = data.assignmentRows.filter((a) => a.category === cat);

    const toVM = (a: AssignmentRow): AssignmentRowVM => {
      const st = asAssignmentStatus(a.status);
      const t = targetInfo(a, cat, names);
      const isAssigned = st === "assigned";
      const isConfirmed = st === "confirmed";
      return {
        id: a.id, category: cat, status: st, statusLabel: ASSIGNMENT_STATUS_LABEL[st],
        targetId: t.targetId, targetName: t.targetName, menuId: t.menuId, menuName: t.menuName, note: a.note,
        canConfirm: canManageRole && isAssigned,
        canUnconfirm: canManageRole && isConfirmed,
        canEdit: canAssignRole && isAssigned,                                   // confirmed → must unconfirm first (§9)
        canCancel: isAssigned ? canAssignRole : isConfirmed ? canManageRole : false, // never on cancelled
        confirmGated: gated && isAssigned,   // exactly where `canConfirm` would have been true
      };
    };

    const activeRows = rowsForCat.filter((a) => asAssignmentStatus(a.status) !== "cancelled").map(toVM);
    const cancelledRows = rowsForCat.filter((a) => asAssignmentStatus(a.status) === "cancelled").map(toVM);
    const activeTargetIds = new Set(activeRows.map((r) => r.targetId).filter(Boolean));

    const menuOptions: MenuOption[] = cat === "restaurant"
      ? data.menus.filter((m) => m.active).map((m) => ({ id: m.id, restaurantId: m.restaurant_id, label: menuOptionLabel(m) }))
      : [];

    return {
      category: cat, label: CATEGORY_LABEL[cat], status: state.status, statusLabel: CATEGORY_STATUS_LABEL[state.status],
      ready, note: noteByCat.get(cat) ?? "", activeRows, cancelledRows,
      options: catalogueOptions(cat, data, activeTargetIds), menuOptions,
      canManage: canManageRole,
      canAdd: canAssignRole && state.status !== "na",                           // na → reopen first (§11)
      canEditNote: canAssignRole,
      canMarkComplete: canManageRole && state.status !== "complete" && markCategoryComplete(state, assignments).ok,
      canMarkNA: canManageRole && state.status !== "na" && markCategoryNA(state, assignments).ok,
      // NIT-1 — the SAME branch the manager footer takes, from the other side. `settled` is the
      // condition `canReopen` already uses, spelled once and used by both.
      canReopen: canManageRole && settled(state.status),
      manageGated: gated && !settled(state.status),
      reopenGated: gated && settled(state.status),
    };
  });

  const readyCount = categories.filter((c) => c.ready).length;
  const supplierReady = isReservationSupplierReady(categoryStates, assignments);
  return {
    categories, readyCount, totalCategories: SUPPLIER_ASSIGNMENT_CATEGORIES.length, supplierReady,
    doc: {
      supplierReady, roomingReceived: data.roomingReceived,
      finalItineraryReady: supplierReady && data.roomingReceived,
      invoiceReady: supplierReady && data.roomingReceived,
    },
    lockedReason, isFinance,
    confirmGate: gated ? SUPPLIER_CONFIRM_GATE : null,
  };
}

/** Menus belonging to a selected restaurant, for the dependent restaurant→menu picker (§9). Empty
 *  when no restaurant is chosen — so a menu from another restaurant can never remain selectable. */
export function menusForRestaurant(menus: readonly MenuOption[], restaurantId: string): MenuOption[] {
  return restaurantId ? menus.filter((m) => m.restaurantId === restaurantId) : [];
}
