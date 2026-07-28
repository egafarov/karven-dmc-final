/**
 * P1-B2.3.1 — Money-write authorization DESIGN FREEZE (spec only — enforces nothing).
 *
 * This file pins the TARGET authorization matrix for the G2 money tables and the
 * slice plan approved by the owner (Q1–Q10, 2 July 2026). No policy, migration,
 * app action or calculation is changed by this file; `moneyWriteSpec.test.ts`
 * asserts the spec stays consistent with the live policy snapshot (policySpec)
 * and with the app's phase rule (phase.ts) until a future approved slice
 * deliberately updates both.
 *
 * ── PERMANENT HARD RULE (owner) ──────────────────────────────────────────────
 * CALCULATION LOGIC MUST NOT CHANGE. B2.3 restricts WHO may write money records;
 * it must never change HOW prices, costs, margins, totals, invoices, payments,
 * commissions, guide cash or reports are calculated. Any slice that could touch
 * a calculation path stops and asks the owner first.
 */

import type { PolicyClass } from "./policySpec";

export const CALCULATION_FREEZE =
  "authorization-only: no pricing/tier/markup/FX/FOC/child/cost-aggregation/invoice/payment/commission/guide-cash/report calculation may change" as const;

/** Explicitly out of scope for all of B2.3 (structural test pins this). */
export const OUT_OF_SCOPE = [
  "invoice numbering (0038 trigger + deny-all invoice_counter)",
  "archived-lock trigger (0037)",
  "audit triggers (0036)",
  "correction-reason RPCs (0039, SECURITY INVOKER)",
  "any calculation logic (see CALCULATION_FREEZE)",
] as const;

/** Migrations created by B2.3.1 — must stay empty (design freeze only). */
export const B2_3_1_MIGRATIONS: string[] = [];

/** Tour-started statuses — MUST equal the phase.ts rule (parity-pinned in tests). */
export const TOUR_STARTED_STATUSES = ["archived", "completed", "in_operation"] as const;
export const POST_START_ROLES = ["admin", "finance", "master"] as const; // = phase.ts PRIVILEGED

/**
 * Phase parity fixtures: the SAME cases must hold for TS `tourStarted`/`canEditMoney`
 * today and for any future SQL helper (B2.3.3) before it may ship. The boundary
 * case startDate === today is deliberately included; the SQL side must evaluate
 * dates in the same calendar as the app's `today` (timezone note: app passes a
 * server-local YYYY-MM-DD string; SQL `current_date` uses the DB timezone —
 * equivalence on staging must be PROVEN at B2.3.3, not assumed).
 */
export interface PhaseFixture { status: string; startDate: string | null; today: string; started: boolean }
export const PHASE_PARITY_FIXTURES: PhaseFixture[] = [
  { status: "option", startDate: "2026-07-10", today: "2026-07-02", started: false },
  { status: "confirmed", startDate: "2026-07-10", today: "2026-07-02", started: false },
  { status: "confirmed", startDate: "2026-07-02", today: "2026-07-02", started: true }, // boundary: start today
  { status: "confirmed", startDate: "2026-06-30", today: "2026-07-02", started: true },
  { status: "in_operation", startDate: "2026-08-01", today: "2026-07-02", started: true }, // status wins
  { status: "completed", startDate: null, today: "2026-07-02", started: true },
  { status: "archived", startDate: null, today: "2026-07-02", started: true },
  { status: "option", startDate: null, today: "2026-07-02", started: false },
  // 0074 — direct-reservation DRAFT is a setup state: past/boundary dates never lock it
  // (backfill rule; SQL twin = the draft arm in private.auth_can_edit_money, 0074).
  { status: "draft", startDate: "2026-06-30", today: "2026-07-02", started: false },
  { status: "draft", startDate: "2026-07-02", today: "2026-07-02", started: false },
];

export type Verb = "SELECT" | "INSERT" | "UPDATE" | "DELETE";
export type Phase = "pre_start" | "post_start";
/** Target write rule per verb (authorization only). */
export type TargetRule =
  | "office_scope_any_role"   // current behavior: own office (0032 helpers), no role gate
  | "phase_gated"             // own office AND (pre-start: any role | post-start: admin/master/finance) — mirrors canEditMoney
  | "amf_only"                // own office AND role in (admin, master, finance) — at ALL phases (B2.3.4 D2–D4)
  | "deny_all"                // no policy for this verb (default deny; service_role unaffected)
  | "keep_current"            // explicitly unchanged
  | "owner_gated_tbd";        // business rule not decided — no change until owner decides

/** B2.3.4.1 (owner D1–D10, 3 July 2026): the F1 targets below are DECIDED and frozen.
 *  B2.3.4.2 enforced them at the APP layer (server-action guards in paymentActions /
 *  invoices/actions / guideCashActions + UI disable — see lib/reservation/moneyGuards).
 *  The RLS mirror (B2.3.4.3, ~0056) is still pending — DB policies stay pre-B2.3.4. */
export const F1_APP_ENFORCED_RLS_PENDING = true;

export interface MoneyTableSpec {
  table: string;
  sensitivity: "finance" | "operational" | "money_adjacent";
  /** Server-side app gate today. "b2342_guards" = moneyGuards enforced per the
   *  frozen D1–D5 targets (B2.3.4.2); for guide_cash the guard covers DELETE only. */
  appGate: "canEditMoney" | "none" | "state_machine_only" | "b2342_guards" | "holdGuards";
  /** Does the app have ANY delete path for this table? */
  appDeletePath: boolean;
  /** Current DB write-policy class (must match policySpec until a migration changes it). */
  currentDbWrite: PolicyClass;
  /** Future slice that may change this table (approved plan §6). */
  futureSlice: "B2.3.2" | "B2.3.3" | "B2.3.4" | "keep";
  /** True while the business rule awaits an owner decision (Q4/Q5/Q6). */
  ownerGated: boolean;
  /** Segment caution (Q6): table-level RLS could hit non-money operational edits. */
  cautionNonMoneyEdits?: boolean;
  /** TARGET end-state per verb (INSERT/UPDATE/DELETE; SELECT never changes in B2.3). */
  target: Record<Exclude<Verb, "SELECT">, TargetRule>;
}

export const MONEY_TABLES: MoneyTableSpec[] = [
  {
    table: "payment", sensitivity: "finance", appGate: "b2342_guards", appDeletePath: false,
    // B2.3.2 (0054): DELETE denied. B2.3.4.3b (0057) IMPLEMENTED: INSERT phase-gated on
    // the null-safely resolved reservation (direct or via invoice); UPDATE/void AMF-only.
    // Target fully mirrored in RLS.
    currentDbWrite: "can_see_amf", futureSlice: "B2.3.4", ownerGated: false,
    target: { INSERT: "phase_gated", UPDATE: "amf_only", DELETE: "deny_all" },
  },
  {
    table: "invoice", sensitivity: "finance", appGate: "b2342_guards", appDeletePath: false, // state machine + numbering (0038) preserved beneath the guards
    // B2.3.2 (0054): DELETE denied. B2.3.4.3c (0058) IMPLEMENTED: INSERT AMF-only.
    // UPDATE mirror remains DEFERRED (owner D1 — syncInvoicePaidStatus derived update
    // runs under the payer's RLS); the app guard is the role gate for invoice UPDATE ops.
    currentDbWrite: "can_see", futureSlice: "B2.3.4", ownerGated: false,
    target: { INSERT: "amf_only", UPDATE: "amf_only", DELETE: "deny_all" },
  },
  {
    // B2.3.3 (0055) IMPLEMENTED: verb policies = office AND auth_can_edit_money (parity-proven).
    table: "reservation_cost", sensitivity: "finance", appGate: "canEditMoney", appDeletePath: true,
    currentDbWrite: "money_phase", futureSlice: "B2.3.3", ownerGated: false,
    target: { INSERT: "phase_gated", UPDATE: "phase_gated", DELETE: "phase_gated" },
  },
  {
    // B2.3.3 (0055) IMPLEMENTED.
    table: "reservation_commission", sensitivity: "finance", appGate: "canEditMoney", appDeletePath: true,
    currentDbWrite: "money_phase", futureSlice: "B2.3.3", ownerGated: false,
    target: { INSERT: "phase_gated", UPDATE: "phase_gated", DELETE: "phase_gated" },
  },
  {
    // B2.3.4.1 (D5): TARGET DECIDED, not enforced — guide cash is OPERATIONAL money:
    // INSERT/UPDATE keep current own-office behavior at all phases (coordinators enter
    // guide advances during live operations); DELETE = AMF only (sensitive). 0037
    // archived-lock remains the outer hard-lock.
    // B2.3.4.3a (0056) IMPLEMENTED: DELETE mirrored in RLS (can_see + AMF role);
    // INSERT/UPDATE byte-preserved (FOR ALL split). Target fully achieved.
    table: "guide_cash", sensitivity: "operational", appGate: "b2342_guards", appDeletePath: true,
    currentDbWrite: "can_see", futureSlice: "B2.3.4", ownerGated: false,
    target: { INSERT: "keep_current", UPDATE: "keep_current", DELETE: "amf_only" },
  },
  {
    table: "optional_tour", sensitivity: "operational", appGate: "none", appDeletePath: true,
    currentDbWrite: "can_see", futureSlice: "keep", ownerGated: false, // Q6: unchanged
    target: { INSERT: "keep_current", UPDATE: "keep_current", DELETE: "keep_current" },
  },
  {
    // S3e-2: APP-LEVEL guards are now live (lib/reservation/holdGuards + app/reservations/
    // holdActions): finance is read-only, extend/release/cancel need Supervisor+, physical
    // delete is Admin/Master only. The DB write policy is DELIBERATELY UNCHANGED (can_see, no
    // role gate) — DB-level tightening is deferred to a future backup-gated migration 0079.
    table: "reservation_hold", sensitivity: "money_adjacent", appGate: "holdGuards", appDeletePath: true,
    currentDbWrite: "can_see", futureSlice: "keep", ownerGated: false, // Q6: DB target revisited in 0079
    target: { INSERT: "keep_current", UPDATE: "keep_current", DELETE: "keep_current" },
  },
  {
    table: "reservation_segment", sensitivity: "operational", appGate: "canEditMoney", appDeletePath: true,
    // segmentActions gates MONEY fields via reason/phase, but segments also carry
    // non-money structure (routing, dates). A table-level phase gate could block
    // legitimate operational edits — Q6: analyze only; STOP-and-ask before any slice.
    // EXCLUDED from B2.3.3 per plan §5a (live columns country/label/note/is_lead are
    // operational). Any future slice requires a separate owner STOP-and-ask plan.
    currentDbWrite: "can_see_hybrid", futureSlice: "keep", ownerGated: true, cautionNonMoneyEdits: true,
    target: { INSERT: "owner_gated_tbd", UPDATE: "owner_gated_tbd", DELETE: "owner_gated_tbd" },
  },
];

/* ═══════════════════════════════════════════════════════════════════════════
 * F3.1D — itinerary_contribution NO-MONEY invariants (0059, staging-only).
 *
 * itinerary_contribution is deliberately NOT a money table and MUST NOT join
 * MONEY_TABLES: it carries operational itinerary content only. These pinned
 * invariants let structural tests prove (statically, from the committed 0059
 * migration source) that the no-money design cannot erode silently. The
 * CALCULATION_FREEZE hard rule applies unchanged: stage F is authorization/
 * collaboration only and never touches pricing/cost/invoice/payment/
 * commission/guide-cash/report calculations.
 * ═══════════════════════════════════════════════════════════════════════════ */
export const ITINERARY_CONTRIBUTION_NO_MONEY = {
  table: "itinerary_contribution",
  migration: "0059_itinerary_contribution (staging)",
  /** The table's full column list — money columns are absent BY DESIGN. */
  expectedColumns: [
    "id", "tenant_id", "object_type", "object_id", "stage", "office_id",
    "status", "days", "note", "returned_reason", "requested_by", "requested_at",
    "ready_by", "ready_at", "approved_by", "approved_at", "updated_by",
    "created_at", "updated_at",
  ],
  /** days jsonb guard: recursive; keys are normalized (lower-case, strip
   *  non-alphanumerics) and rejected when they EQUAL OR CONTAIN a money term. */
  moneyKeyGuardFunction: "private.jsonb_has_money_key",
  guardedMoneyTerms: [
    "price", "amount", "cost", "sell", "margin", "fx", "tier", "markup",
    "invoice", "payment", "commission", "guidecash", "segmentsell",
    "suppliercost", "results", "net", "gross", "currency", "rate",
    "total", "subtotal",
  ],
  /** days must be a JSON ARRAY (table CHECK, REV4). */
  daysShapeCheck: "jsonb_typeof(days) = 'array'",
  /** Read-view RPC whitelist: these keys must NEVER appear in its output
   *  (F3.0 §5 negative list; verified live in F3.1C, pinned statically here). */
  forbiddenReadviewKeys: [
    "results", "tiers", "fx", "markup", "sell", "price", "amount", "margin",
    "cost", "invoice", "payment", "commission", "guide_cash", "segment_sell",
    "report", "export",
  ],
  readviewFunction: "public.get_itinerary_readview",
} as const;

/** Slice plan. `implemented` = migration applied to staging (never production yet). */
export const FUTURE_SLICES: Record<string, { migration: string; tables: string[]; approved: boolean; implemented?: boolean }> = {
  "B2.3.2": { migration: "0054_deny_delete_payment_invoice (staging)", tables: ["invoice", "payment"], approved: true, implemented: true },  // Q3
  "B2.3.3": { migration: "0055_phase_gate_cost_commission (staging)", tables: ["reservation_cost", "reservation_commission"], approved: true, implemented: true }, // Q2 parity proven 2026-07-03; segment EXCLUDED (§5a)
  "B2.3.4.1": { migration: "none — spec/tests freeze only (not created)", tables: ["payment", "invoice", "guide_cash"], approved: true, implemented: true }, // D1–D10 decided, targets frozen
  "B2.3.4.2": { migration: "none — app-action guards + UI disable (app layer)", tables: ["payment", "invoice", "guide_cash"], approved: true, implemented: true }, // enforced 3 July 2026
  "B2.3.4.3a": { migration: "0056_guide_cash_delete_amf (staging)", tables: ["guide_cash"], approved: true, implemented: true }, // DELETE = AMF mirrored (owner D4/D5)
  "B2.3.4.3b": { migration: "0057_payment_rls_mirror (staging)", tables: ["payment"], approved: true, implemented: true }, // null-safe reservation resolve applied (owner D3)
  "B2.3.4.3c": { migration: "0058_invoice_insert_amf (staging)", tables: ["invoice"], approved: true, implemented: true }, // INSERT mirrored; invoice-UPDATE mirror stays DEFERRED per owner D1 (syncInvoicePaidStatus)
};
