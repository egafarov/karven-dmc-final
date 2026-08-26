/**
 * P1-B2.1 — Live RLS policy snapshot (read-only audit; no policy was changed).
 *
 * Source: staging `pg_policies` / `pg_proc` dump taken 2 July 2026 (all 48 public
 * tables have RLS enabled; 93 policies + 1 deny-all table). This file is the
 * checked-in baseline for drift detection: if a policy is added, dropped or its
 * predicate changes, the next audit dump will differ from this spec and
 * `policySpec.test.ts` pins today's classification so risk flags cannot change
 * silently. Future migration slices (B2.2+) must update this spec on purpose.
 *
 * ── Re-captures since that dump ─────────────────────────────────────────────
 * HOTEL-RLS-01 (migration 0083, applied to PRODUCTION 26 August 2026; DB head
 * 20260826185133 / 0083_hotel_catalogue_role_write): the four hotel catalogue WRITE
 * predicates — supplier_write, hotel_rate_write, stop_sale_write, supplier_contact_write —
 * were re-read verbatim from production pg_policies on 26 August 2026 and appear below in
 * that rendered form. Their four _select siblings were re-read at the same time and are
 * UNCHANGED. Nothing else in this file was re-captured, so every other row still carries
 * the 2 July staging text.
 *
 * ── Office model (owner decisions D2–D6; F1 canonical upgrade in migration 0066) ──
 * Role decides capability; office membership decides record scope.
 * Offices: AZ (real), GE (real), AM = "Armenia (virtual)" with
 * office.parent_office_id → GE. TR does not exist (removed by migration 0005).
 * F1 (0066, ROLE-001…005): `private.auth_can_see_office(target)` = own office ∨ admin ∨
 * (master|finance|supervisor and target inside my office SUBTREE — root + ALL descendants,
 * recursive, tenant-bounded, was: direct children only). A GE master/finance still sees
 * GE + AM but never AZ; ADMIN IS THE ONLY TENANT-WIDE ROLE.
 * `private.auth_can_manage_office` = the same minus finance on the tree part (tree writes =
 * master+supervisor; finance writes only its own office). New SQL primitives:
 * private.office_subtree_ids(root), private.auth_accessible_office_ids(), and the
 * office_parent_guard trigger (self-parent/cycle/cross-tenant rejection; FK now RESTRICT).
 * F1 rewrote exactly TWO policies: office_write → admin-only (INF-003) and profile_self →
 * self ∨ admin(tenant) ∨ master/finance over their office tree. Their quals below are the
 * byte-exact pg_policies rendering captured from the LOCAL DISPOSABLE verification DB
 * (0066 is not applied to staging yet — the next staging audit slice must re-verify totals).
 *
 * ── Known-gap flags (owner-gated; see P1_B2_MULTI_OFFICE_RLS_PLAN.md §2) ─────
 * G1 pre-0032 families — HARMONIZED by migration 0053 (B2.2, owner Q1–Q7): the 10
 *    tables now use auth_can_see_office / auth_can_manage_office like the core
 *    0032/0033 families. See HARMONIZED_G1_TABLES below.
 * G2 money writes have no DB-level role gate (app's canEditMoney is the only
 *    gate). Slice B2.3.2 (migration 0054) denied DELETE on payment/invoice for
 *    all client roles (the app only voids/cancels — never deletes); their old
 *    FOR ALL write policies were split into INSERT+UPDATE with byte-identical
 *    predicates. Slice B2.3.3 (migration 0055) added the phase-aware gate to
 *    reservation_cost/reservation_commission via private.auth_can_edit_money
 *    (mirrors app phase.ts: pre-start anyone in-office; post-start admin/master/
 *    finance only). Remaining G2 work (F1 payments/invoices, guide_cash) stays
 *    owner-gated; reservation_segment excluded (mixed money+operational columns).
 * G3 audit_log readable tenant-wide by admin/master/finance (no office column).
 *    Unchanged in B2.1; owner-gated later slice (D11).
 * G4 shared catalogues are tenant-wide BY DESIGN for now (D11) — do not "fix".
 * G5 blackout SELECT is tenant-wide (write admin/master/supervisor) — accepted.
 */

export type PolicyCmd = "SELECT" | "INSERT" | "UPDATE" | "DELETE" | "ALL";

export interface PolicyRow {
  table: string;
  policy: string;
  cmd: PolicyCmd;
  /** USING clause exactly as reported by pg_policies (null for INSERT). */
  qual: string | null;
  /** WITH CHECK clause exactly as reported (null when absent). */
  withCheck: string | null;
}

/* Exact predicate builders — reproduce pg_policies text byte-for-byte. */
const T = "(tenant_id = private.auth_tenant_id())";
const roleAny = (roles: string[]) =>
  `(private.auth_role() = ANY (ARRAY[${roles.map((r) => `'${r}'::text`).join(", ")}]))`;
const qRole = (roles: string[]) => `(${T} AND ${roleAny(roles)})`;
const Q_SEE = `(${T} AND private.auth_can_see_office(office_id))`;
const Q_MANAGE = `(${T} AND private.auth_can_manage_office(office_id))`;
/** B2.3.3 (0055): office scope AND phase-authorization (mirrors app canEditMoney). */
const Q_SEE_MONEY = `(${T} AND private.auth_can_see_office(office_id) AND private.auth_can_edit_money(reservation_id))`;
/** B2.3.4.3a (0056): office scope AND admin/master/finance role (RLS mirror of the app AMF guard). */
const Q_SEE_AMF = (roles: string[]) => `(${T} AND private.auth_can_see_office(office_id) AND ${roleAny(roles)})`;
/** B2.3.4.3b (0057): payment INSERT — office scope AND phase gate on the NULL-SAFELY
 *  resolved reservation (payment.reservation_id, else via invoice.reservation_id);
 *  unresolvable inserts are denied. Verbatim from pg_policies. */
const Q_PAYMENT_INSERT = `(${T} AND private.auth_can_see_office(office_id) AND (COALESCE(reservation_id, ( SELECT i.reservation_id\n   FROM invoice i\n  WHERE (i.id = payment.invoice_id))) IS NOT NULL) AND private.auth_can_edit_money(COALESCE(reservation_id, ( SELECT i.reservation_id\n   FROM invoice i\n  WHERE (i.id = payment.invoice_id)))))`;

const AM = ["admin", "master"];
const AMF = ["admin", "master", "finance"];
const AMS = ["admin", "master", "supervisor"];

/** HOTEL-RLS-01 (0083, APPLIED to production 26 August 2026) — the hotel catalogue write ROLE.
 *  Both forms keep the 0053 tenant and office terms byte-identical and ADD a role gate that
 *  fires ONLY on hotel rows: supplier decides hotel-ness on its own category, while the three
 *  child tables ask their PARENT supplier and are deny-by-default — a parent that is a hotel,
 *  sits in another tenant, or cannot be read at all yields false and the write is refused.
 *  Both strings reproduce production pg_policies byte-for-byte, read 26 August 2026. */
const Q_HOTEL_SUPPLIER_WRITE =
  "(" + T + " AND private.auth_can_manage_office(office_id)"
  + " AND ((category <> 'hotel'::text) OR " + roleAny(AMS) + "))";
const Q_HOTEL_CHILD_WRITE = (table: string): string =>
  "(" + T + " AND private.auth_can_manage_office(office_id) AND (" + roleAny(AMS)
  + " OR (EXISTS ( SELECT 1\n   FROM supplier s\n  WHERE ((s.id = " + table
  + ".supplier_id) AND (s.tenant_id = private.auth_tenant_id())"
  + " AND (s.category <> 'hotel'::text))))))";

const sel = (table: string, qual: string, policy = `${table}_select`): PolicyRow => ({ table, policy, cmd: "SELECT", qual, withCheck: null });
const all = (table: string, qual: string, policy = `${table}_write`): PolicyRow => ({ table, policy, cmd: "ALL", qual, withCheck: qual });
// B2.3.2 (0054): payment/invoice writes are split — INSERT + UPDATE, NO DELETE policy.
const ins = (table: string, qual: string): PolicyRow => ({ table, policy: `${table}_insert`, cmd: "INSERT", qual: null, withCheck: qual });
const upd = (table: string, qual: string): PolicyRow => ({ table, policy: `${table}_update`, cmd: "UPDATE", qual, withCheck: qual });
const del = (table: string, qual: string): PolicyRow => ({ table, policy: `${table}_delete`, cmd: "DELETE", qual, withCheck: null });

/* Verbatim custom predicates (multi-line exactly as pg_policies renders them). */
const Q_PLAN_ITEM_SEE = "(EXISTS ( SELECT 1\n   FROM itinerary_plan p\n  WHERE ((p.id = itinerary_plan_item.plan_id) AND (p.tenant_id = private.auth_tenant_id()) AND private.auth_can_see_office(p.office_id))))";
const Q_PLAN_ITEM_MANAGE = "(EXISTS ( SELECT 1\n   FROM itinerary_plan p\n  WHERE ((p.id = itinerary_plan_item.plan_id) AND (p.tenant_id = private.auth_tenant_id()) AND private.auth_can_manage_office(p.office_id))))";
const Q_COMBO_MEMBER_SEL = "(EXISTS ( SELECT 1\n   FROM landmark_combo c\n  WHERE ((c.id = landmark_combo_member.combo_id) AND (c.tenant_id = private.auth_tenant_id()))))";
const Q_COMBO_MEMBER_WRITE = "(EXISTS ( SELECT 1\n   FROM landmark_combo c\n  WHERE ((c.id = landmark_combo_member.combo_id) AND (c.tenant_id = private.auth_tenant_id()) AND (private.auth_role() = ANY (ARRAY['admin'::text, 'master'::text, 'supervisor'::text])))))";
const Q_OCC_SEL = "(EXISTS ( SELECT 1\n   FROM optional_catalog o\n  WHERE ((o.id = optional_catalog_cost.optional_id) AND (o.tenant_id = private.auth_tenant_id()))))";
const Q_OCC_WRITE = "(EXISTS ( SELECT 1\n   FROM optional_catalog o\n  WHERE ((o.id = optional_catalog_cost.optional_id) AND (o.tenant_id = private.auth_tenant_id()) AND (private.auth_role() = ANY (ARRAY['admin'::text, 'master'::text, 'supervisor'::text])))))";
/* Hybrid: own-subtree OR any segment of a reservation my office owns (multi-office tours). */
const Q_SEGMENT = `(${T} AND (private.auth_can_see_office(office_id) OR (reservation_id IN ( SELECT reservation.id\n   FROM reservation\n  WHERE (reservation.office_id = private.auth_office_id())))))`;
const Q_NOTE_SELECT = `(${T} AND ((${roleAny(AMF)}) OR (created_by = auth.uid()) OR ((visibility = 'office'::text) AND (office_id = private.auth_office_id())) OR ((visibility = 'shared'::text) AND (reservation_id IN ( SELECT reservation.id\n   FROM reservation)))))`;
const Q_NOTE_INSERT = `(${T} AND (created_by = auth.uid()) AND (office_id = private.auth_office_id()) AND (reservation_id IN ( SELECT reservation.id\n   FROM reservation)))`;
const Q_NOTE_DELETE = `(${T} AND ((created_by = auth.uid()) OR ${roleAny(AM)}))`;
/** F1 (0066): self OR admin(tenant) OR master/finance over their office TREE (byte-exact). */
const Q_PROFILE_SELF = `((id = auth.uid()) OR (${T} AND ((private.auth_role() = 'admin'::text) OR (${roleAny(["master", "finance"])} AND private.auth_can_see_office(office_id)))))`;
/** F1 (0066): org structure is Admin-only (INF-003). */
const Q_ADMIN_ONLY = `(${T} AND (private.auth_role() = 'admin'::text))`;

/** All live policies, ordered by table then policy name (as pg_policies returns). */
export const POLICIES: PolicyRow[] = [
  sel("allotment", Q_SEE), all("allotment", Q_MANAGE),
  sel("allotment_movement", Q_SEE), all("allotment_movement", Q_MANAGE),
  sel("audit_log", qRole(AMF)),
  sel("blackout", T), all("blackout", qRole(AMS)),
  sel("brand", T), all("brand", qRole(AM)),
  sel("extra_service", T), all("extra_service", qRole(AMS)),
  sel("guide", T), all("guide", qRole(AMS)),
  // B2.3.4.3a (0056): FOR ALL split; INSERT/UPDATE byte-preserved; DELETE gains the AMF role gate
  del("guide_cash", Q_SEE_AMF(AMF)), ins("guide_cash", Q_SEE), sel("guide_cash", Q_SEE), upd("guide_cash", Q_SEE),
  sel("guide_rate", T), all("guide_rate", qRole(AMS)),
  sel("hotel_rate", Q_SEE), all("hotel_rate", Q_HOTEL_CHILD_WRITE("hotel_rate")), // 0083
  // 0054: DELETE denied · 0058: INSERT AMF-only · UPDATE deliberately broad (deferred — syncInvoicePaidStatus)
  ins("invoice", Q_SEE_AMF(AMF)), sel("invoice", Q_SEE), upd("invoice", Q_SEE),
  sel("itinerary_day", Q_SEE), all("itinerary_day", Q_MANAGE),
  sel("itinerary_plan", Q_SEE), all("itinerary_plan", Q_MANAGE),
  sel("itinerary_plan_item", Q_PLAN_ITEM_SEE), all("itinerary_plan_item", Q_PLAN_ITEM_MANAGE),
  sel("landmark", T), all("landmark", qRole(AMS)),
  sel("landmark_combo", T), all("landmark_combo", qRole(AMS)),
  sel("landmark_combo_member", Q_COMBO_MEMBER_SEL), all("landmark_combo_member", Q_COMBO_MEMBER_WRITE),
  sel("office", T), all("office", Q_ADMIN_ONLY),
  sel("optional_catalog", T), all("optional_catalog", qRole(AMS)),
  sel("optional_catalog_cost", Q_OCC_SEL), all("optional_catalog_cost", Q_OCC_WRITE),
  sel("optional_tour", Q_SEE), all("optional_tour", Q_SEE),
  sel("partner", Q_SEE), all("partner", Q_MANAGE),
  sel("partner_contact", Q_SEE), all("partner_contact", Q_MANAGE),
  // 0054: DELETE denied · 0057: INSERT phase-gated (resolved reservation), UPDATE/void AMF-only
  ins("payment", Q_PAYMENT_INSERT), sel("payment", Q_SEE), upd("payment", Q_SEE_AMF(AMF)),
  sel("profile", Q_PROFILE_SELF, "profile_self"),
  { table: "profile", policy: "profile_self_update", cmd: "UPDATE", qual: "(id = auth.uid())", withCheck: null },
  sel("program_template", Q_SEE), all("program_template", Q_MANAGE),
  sel("program_template_version", Q_SEE, "ptv_select"), all("program_template_version", Q_MANAGE, "ptv_write"),
  sel("quotation", Q_SEE), all("quotation", Q_MANAGE),
  sel("reservation", Q_SEE), all("reservation", Q_MANAGE),
  // B2.3.3 (0055): phase-gated verb policies; SELECT untouched
  del("reservation_commission", Q_SEE_MONEY), ins("reservation_commission", Q_SEE_MONEY),
  sel("reservation_commission", Q_SEE), upd("reservation_commission", Q_SEE_MONEY),
  del("reservation_cost", Q_SEE_MONEY), ins("reservation_cost", Q_SEE_MONEY),
  sel("reservation_cost", Q_SEE), upd("reservation_cost", Q_SEE_MONEY),
  sel("reservation_hold", Q_SEE), all("reservation_hold", Q_SEE),
  { table: "reservation_note", policy: "reservation_note_delete", cmd: "DELETE", qual: Q_NOTE_DELETE, withCheck: null },
  { table: "reservation_note", policy: "reservation_note_insert", cmd: "INSERT", qual: null, withCheck: Q_NOTE_INSERT },
  sel("reservation_note", Q_NOTE_SELECT),
  sel("reservation_segment", Q_SEGMENT), all("reservation_segment", Q_SEGMENT),
  sel("restaurant", T), all("restaurant", qRole(AMS)),
  sel("restaurant_contact", T), all("restaurant_contact", qRole(AMS)),
  sel("restaurant_menu", T), all("restaurant_menu", qRole(AMS)),
  sel("stop_sale", Q_SEE), all("stop_sale", Q_HOTEL_CHILD_WRITE("stop_sale")), // 0083
  sel("supplier", Q_SEE), all("supplier", Q_HOTEL_SUPPLIER_WRITE), // 0083
  sel("supplier_contact", Q_SEE), all("supplier_contact", Q_HOTEL_CHILD_WRITE("supplier_contact")), // 0083
  sel("tenant", "(id = private.auth_tenant_id())"),
  sel("tenant_settings", T), all("tenant_settings", qRole(AM)),
  sel("transport_company", T), all("transport_company", qRole(AMS)),
  sel("transport_company_contact", T), all("transport_company_contact", qRole(AMS)),
  sel("transport_route", T), all("transport_route", qRole(AMS)),
  sel("traveler", Q_SEE), all("traveler", Q_MANAGE),
  sel("vehicle_type", T), all("vehicle_type", qRole(AMS)),
];

/** RLS enabled but ZERO policies = deny-all to API clients on purpose.
 *  Only the SECURITY DEFINER numbering functions (0038/0040, 0060) touch them. */
export const DENY_ALL_TABLES = ["invoice_counter", "partner_invoice_counter"];

/** Every public table confirmed RLS-enabled in the staging dump (48). */
export const EXPECTED_RLS_TABLES = [
  ...new Set(POLICIES.map((p) => p.table)),
  ...DENY_ALL_TABLES,
].sort();

/** SECURITY DEFINER helpers in the `private` schema (semantics, not full DDL). */
export const HELPERS: Record<string, string> = {
  auth_tenant_id: "tenant_id of the calling user's profile",
  auth_role: "role of the calling user's profile",
  auth_office_id: "office_id of the calling user's profile",
  auth_can_see_office:
    "F1 (0066): own office OR admin OR (master|finance|supervisor AND target inside my office SUBTREE — root + all descendants, tenant-bounded) — GE sees GE+AM, never AZ",
  auth_can_manage_office:
    "same as can_see minus finance on the tree part (tree writes = master+supervisor; finance cannot write operational records outside its own office)",
  office_subtree_ids:
    "F1 (0066): root + all descendant office ids, tenant-bounded, cycle-safe (path array), depth ≤ 64",
  auth_accessible_office_ids:
    "F1 (0066): admin → all tenant offices; master/finance/supervisor → own subtree; regular → exact office; null office/unknown role → empty",
  office_parent_guard:
    "F1 (0066): BEFORE trigger — rejects self-parent, cycles, cross-tenant parenting and cross-tenant child orphaning; parent FK is ON DELETE RESTRICT",
  auth_can_edit_money:
    "authorization only (0055): admin/master/finance always; others only while the reservation is NOT started (status in_operation/completed/archived or start_date <= current_date; UTC ≡ app today)",
  next_invoice_number: "per-tenant sequential INV-00001 via deny-all invoice_counter",
  next_partner_invoice_number:
    "P2.1C (0060): per tenant+partner CODE-DDMM-SEQ via deny-all partner_invoice_counter; validates partner.code ^[A-Z0-9]{2,5}$; DDMM = issue date (Asia/Baku fallback); min 2-digit seq, natural growth after 99, NO annual reset",
  set_invoice_number: "BEFORE INSERT trigger filling invoice.number (0060 v2: partner-linked → partner number, partner-less → 0038 INV fallback; app-supplied numbers pass through)",
  block_generic_invoice_send: "P2.1C (0060): BEFORE UPDATE trigger — INV-% numbers can never transition to sent",
  audit_capture: "generic audit trigger writing audit_log",
  block_archived_edit: "locks financial rows of archived reservations (0037)",
  archive_due_reservations: "cron: completed + 14 days → archived",
};

export type PolicyClass =
  | "custom_identity"       // profile / reservation_note — auth.uid()-based
  | "money_phase"           // B2.3.3: office scope AND auth_can_edit_money(reservation_id)
  | "can_see_amf"           // B2.3.4.3a: office scope AND admin/master/finance role
  | "can_manage_hotel_role"    // 0083: manage-office scope AND admin/master/supervisor on HOTEL rows
  | "can_manage_via_parent"
  | "can_see_via_parent"
  | "can_see_hybrid"        // reservation_segment: subtree OR own-reservation segments
  | "can_manage"
  | "can_see"
  | "pre_0032"              // G1: own office OR role IN (…) tenant-wide
  | "role_gated_via_parent"
  | "role_gated_tenant"
  | "tenant_only_via_parent"
  | "tenant_only";

/** Deterministic classification of a policy predicate (order matters). */
export function classifyQual(q: string): PolicyClass {
  const viaParent = q.startsWith("(EXISTS");
  if (q.includes("auth.uid()")) return "custom_identity";
  if (q.includes("auth_can_edit_money")) return "money_phase";
  if (q.includes("auth_can_manage_office")) {
    // 0083: the four hotel catalogue write policies keep the office scope and ADD a role term.
    // Nothing else in POLICIES carries both, so this branch is exactly those four.
    if (q.includes("auth_role")) return "can_manage_hotel_role";
    return viaParent ? "can_manage_via_parent" : "can_manage";
  }
  if (q.includes("auth_can_see_office")) {
    if (viaParent) return "can_see_via_parent";
    if (q.includes("reservation_id IN")) return "can_see_hybrid";
    return q.includes("auth_role") ? "can_see_amf" : "can_see"; // 0056: office + AMF role
  }
  if (q.includes("(office_id = private.auth_office_id()) OR (private.auth_role()")) return "pre_0032";
  if (q.includes("auth_role")) return viaParent ? "role_gated_via_parent" : "role_gated_tenant";
  return viaParent ? "tenant_only_via_parent" : "tenant_only";
}

/* ── Risk flags (owner decisions D1–D11, 2 July 2026) ── */

/** G1 — pre-0032 families: HARMONIZED by migration 0053 (B2.2). The list is kept
 *  (empty) so the structural test keeps proving no table regresses to the old rule. */
export const G1_PRE_0032_TABLES: string[] = [];

/** The 10 tables migrated by 0053 to the subtree helpers (B2.2, owner Q1–Q7).
 *  Four of them — the HOTEL_CATALOGUE_WRITE_TABLES — kept that SELECT rule but had a role term
 *  ADDED to their WRITE rule by 0083, so they are no longer plain can_manage. The other six
 *  still are. Both halves are asserted in policySpec.test.ts. */
export const HARMONIZED_G1_TABLES = [
  "allotment", "allotment_movement", "hotel_rate", "partner", "partner_contact",
  "program_template", "program_template_version", "stop_sale", "supplier", "supplier_contact",
].sort();

/** G2 — money/finance tables whose FOR ALL write policy has NO role gate at DB
 *  level (office scope only; the time-based canEditMoney rule lives in the app).
 *  payment/invoice left this list in B2.3.2 (0054): their writes are now split
 *  INSERT/UPDATE (same predicate, still no role gate) with DELETE denied. */
export const G2_MONEY_WRITE_NO_ROLE_GATE = [
  "optional_tour", "reservation_hold",
].sort();

/** B2.3.4.3a (0056) — guide_cash: INSERT/UPDATE keep the plain own-office predicate
 *  (operational money, D5); DELETE requires admin/master/finance. */
export const G2_GC_DELETE_AMF_TABLES = ["guide_cash"];

/** B2.3.3 (0055) — verb policies gated by office AND auth_can_edit_money
 *  (pre-start: any own-office role; post-start: admin/master/finance). */
export const G2_PHASE_GATED_TABLES = ["reservation_commission", "reservation_cost"];

/** B2.3.2 (0054) — DELETE denied for all client roles by absence of a DELETE
 *  policy; INSERT/UPDATE keep the exact pre-0054 predicate (no role gate). */
export const G2_DELETE_DENIED_TABLES = ["invoice", "payment"];

/** G2-adjacent: hybrid write predicate (still no role gate). */
export const G2_HYBRID_WRITE_TABLES = ["reservation_segment"];

/** G3 — audit_log: admin/master/finance read the WHOLE tenant (no office col). */
export const G3_TENANT_WIDE_AUDIT = ["audit_log"];

/** G4 — shared tenant-wide catalogues (intentional for now per D11). */
export const G4_SHARED_CATALOGUES = [
  "extra_service", "guide", "guide_rate", "landmark", "landmark_combo",
  "landmark_combo_member", "optional_catalog", "optional_catalog_cost",
  "restaurant", "restaurant_contact", "restaurant_menu",
  "transport_company", "transport_company_contact", "transport_route", "vehicle_type",
].sort();

/** Settings/infrastructure tables that are tenant-wide SELECT by design
 *  (needed for document rendering / pickers), writes role-gated admin/master. */
export const TENANT_WIDE_SETTINGS = ["brand", "office", "tenant", "tenant_settings"];

/** G5 — blackout: tenant-wide SELECT, write admin/master/supervisor (accepted). */
export const G5_TENANT_WIDE_BLACKOUT = ["blackout"];

/* ═══════════════════════════════════════════════════════════════════════════
 * F3.1D (0059, staging-only) — itinerary_contribution: ADDITIVE spec.
 *
 * Migration 0059 added table `itinerary_contribution` with EXACTLY 4 policies.
 * Verified live on staging (F3.1B apply report + F3.1C security matrix,
 * 5 July 2026): total policies 101 → 105; RLS tables 48 → 49; the fingerprint
 * of the 101 PRE-EXISTING policies stayed byte-identical
 * (md5 70b489b688459389b6ab8a2af5d78b0f) — NO old policy was touched, and
 * quotation_select / reservation_select were NOT expanded.
 *
 * WHY the 4 new policies are NOT in the byte-exact POLICIES array above:
 * POLICIES pins pg_policies-RENDERED text captured from a staging dump.
 * F3.1D is a local-only slice (no staging access allowed), so the predicates
 * below are pinned in MIGRATION-SOURCE form (0059 file = local source of
 * truth) and cross-checked against that file by itineraryContributionSpec
 * tests. The next staging audit slice must fold the verbatim pg_policies
 * text of these 4 policies into POLICIES and update the totals there.
 * ═══════════════════════════════════════════════════════════════════════════ */

export const ITINERARY_CONTRIBUTION_TABLE = "itinerary_contribution";

/** Live totals AFTER 0059 (documented from F3.1B/F3.1C reports — not re-queried). */
export const LIVE_TOTALS_AFTER_0059 = {
  policies: 105,
  rlsTables: 49,
  /** md5 over the 101 pre-0059 policies (policyname|table|qual|with_check, sorted) — unchanged. */
  pre0059FingerprintMd5: "70b489b688459389b6ab8a2af5d78b0f",
} as const;

export interface ContributionPolicySpec {
  policy: string;
  cmd: PolicyCmd;
  /** Fragments that MUST appear in the policy's predicate — in 0059 SOURCE form. */
  mustContain: string[];
}

/* 0059-source predicate fragments (shared by the 4 policies). */
const C_TENANT = "tenant_id = private.auth_tenant_id()";
const C_SEE = "coalesce(private.auth_can_see_office(office_id), false)";
const C_OWNER = "coalesce(private.is_itinerary_object_owner(object_type, object_id), false)";
const C_ADMIN = "coalesce(private.auth_role() = 'admin', false)";
const C_REQUESTED = "status = 'requested'";

/** The 4 policies created by 0059 — layered with the BEFORE-trigger state machine
 *  (private.itinerary_contribution_guard); RLS here is the coarse perimeter only. */
export const ITINERARY_CONTRIBUTION_POLICIES: ContributionPolicySpec[] = [
  // participant office (subtree) OR object-owner office OR admin
  { policy: "itinerary_contribution_select", cmd: "SELECT", mustContain: [C_TENANT, C_SEE, C_OWNER, C_ADMIN] },
  // only the OBJECT OWNER office (or admin) may create a request, always as 'requested'
  { policy: "itinerary_contribution_insert", cmd: "INSERT", mustContain: [C_TENANT, C_REQUESTED, C_OWNER, C_ADMIN] },
  // perimeter: participant OR owner OR admin — precise transitions live in the guard trigger
  { policy: "itinerary_contribution_update", cmd: "UPDATE", mustContain: [C_TENANT, C_SEE, C_OWNER, C_ADMIN] },
  // owner/admin only, and only untouched requests (guard re-checks status too)
  { policy: "itinerary_contribution_delete", cmd: "DELETE", mustContain: [C_TENANT, C_REQUESTED, C_OWNER, C_ADMIN] },
];

/** Core 0032/0033 families expected to stay on the subtree helpers. */
export const CORE_SUBTREE_EXPECTATIONS: Array<{ table: string; select: PolicyClass; write: PolicyClass | null }> = [
  { table: "quotation", select: "can_see", write: "can_manage" },
  { table: "reservation", select: "can_see", write: "can_manage" },
  { table: "traveler", select: "can_see", write: "can_manage" },
  { table: "itinerary_day", select: "can_see", write: "can_manage" },
  { table: "itinerary_plan", select: "can_see", write: "can_manage" },
  { table: "itinerary_plan_item", select: "can_see_via_parent", write: "can_manage_via_parent" },
  { table: "payment", select: "can_see", write: null },  // split INSERT/UPDATE — asserted separately (0054)
  { table: "invoice", select: "can_see", write: null },  // split INSERT/UPDATE — asserted separately (0054)
  { table: "reservation_cost", select: "can_see", write: null },       // phase-gated verbs — asserted separately (0055)
  { table: "reservation_commission", select: "can_see", write: null }, // phase-gated verbs — asserted separately (0055)
  { table: "reservation_hold", select: "can_see", write: "can_see" },
  { table: "guide_cash", select: "can_see", write: null }, // split verbs — asserted separately (0056)
  { table: "optional_tour", select: "can_see", write: "can_see" },
  { table: "reservation_segment", select: "can_see_hybrid", write: "can_see_hybrid" },
  // B2.2 (0053): the harmonized G1 families now follow the same subtree helpers.
  { table: "allotment", select: "can_see", write: "can_manage" },
  { table: "allotment_movement", select: "can_see", write: "can_manage" },
  { table: "hotel_rate", select: "can_see", write: "can_manage_hotel_role" }, // 0083
  { table: "partner", select: "can_see", write: "can_manage" },
  { table: "partner_contact", select: "can_see", write: "can_manage" },
  { table: "program_template", select: "can_see", write: "can_manage" },
  { table: "program_template_version", select: "can_see", write: "can_manage" },
  { table: "stop_sale", select: "can_see", write: "can_manage_hotel_role" }, // 0083
  { table: "supplier", select: "can_see", write: "can_manage_hotel_role" }, // 0083
  { table: "supplier_contact", select: "can_see", write: "can_manage_hotel_role" }, // 0083
];

/* ═══════════════════════════════════════════════════════════════════════════
 * HOTEL-RLS-01 (migration 0083) — APPLIED TO PRODUCTION 26 August 2026.
 *
 * WHAT 0083 DID. It replaced four write policies — supplier_write, hotel_rate_write,
 * stop_sale_write and supplier_contact_write — keeping their NAMES, keeping the 0053 tenant and
 * office terms byte-identical, and ADDING a role term so Finance and Regular can no longer write
 * hotel catalogue rows inside their own office. Reads were untouched: all four _select policies
 * still carry the plain can_see predicate, verified byte-unchanged after the apply.
 *
 * WHERE THE TRUTH LIVES NOW. In POLICIES above, in verbatim pg_policies form, re-read from
 * PRODUCTION on 26 August 2026. Between commit and apply this file also carried those predicates
 * a SECOND time in migration-SOURCE form, because POLICIES was then still describing a database
 * where 0083 did not exist. That temporary section is RETIRED: one policy, one truth. The
 * source-form fragments that cross-check the migration FILE now live in
 * hotelCatalogueWriteRlsHotelRls01.test.ts, which is the guard that reads that file — a
 * different question from what the database currently runs.
 *
 * WHAT REMAINS BELOW is the small set of facts about the applied baseline that more than one
 * test needs, plus the honest record of what 0083 did NOT do.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** The migration that made the four write predicates in POLICIES true. */
export const HOTEL_CATALOGUE_WRITE_MIGRATION = "0083_hotel_catalogue_role_write.sql";

/** The roles 0083 admits — the same three src/lib/hotel/editAccess.ts holds for the screen. */
export const HOTEL_CATALOGUE_WRITE_ROLES = ["admin", "master", "supervisor"] as const;

/** The four tables 0083 touched, and nothing else. */
export const HOTEL_CATALOGUE_WRITE_TABLES = [
  "hotel_rate", "stop_sale", "supplier", "supplier_contact",
] as const;

/** Their write policies by name. 0083 was a predicate change, not a rename, so pg_policies kept
 *  the same rows and drift detection kept its anchors. */
export const HOTEL_CATALOGUE_WRITE_POLICY_NAMES = [
  "hotel_rate_write", "stop_sale_write", "supplier_contact_write", "supplier_write",
] as const;

/** The four _select policies 0083 did NOT touch. Reads stay open to every role in scope. */
export const HOTEL_CATALOGUE_READ_POLICIES = [
  "hotel_rate_select", "stop_sale_select", "supplier_select", "supplier_contact_select",
] as const;

/** CARRIED FORWARD — NOT FIXED by 0083. These two still use the plain office-only write
 *  predicate (no role gate) that 0053 gave them, so Finance and Regular can still write allotment
 *  rows inside their own office. 0083 deliberately left them alone and this file does not claim
 *  otherwise; whether allotment writes should be role-gated too is a future owner decision. */
export const HOTEL_RLS_CARRIED_FORWARD_OLD_SHAPE = ["allotment", "allotment_movement"] as const;
