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
 * ── Office model (owner decisions D2–D6, confirmed live) ──────────────────────
 * Role decides capability; office membership decides record scope.
 * Offices: AZ (real), GE (real), AM = "Armenia (virtual)" with
 * office.parent_office_id → GE. TR does not exist (removed by migration 0005).
 * `private.auth_can_see_office(target)` = own office ∨ admin ∨ (master|finance
 * and target is a virtual CHILD of my office). So a GE master/finance sees
 * GE + AM but never AZ; ADMIN IS THE ONLY TENANT-WIDE ROLE.
 * `private.auth_can_manage_office` = the same minus finance (finance reads, but
 * does not create/edit operational records).
 *
 * ── Known-gap flags (owner-gated; see P1_B2_MULTI_OFFICE_RLS_PLAN.md §2) ─────
 * G1 pre-0032 families — master/finance see these TENANT-WIDE, contradicting the
 *    subtree rule above. Harmonization approved as future slice B2.2 (D3).
 * G2 money writes have no DB-level role gate (app's canEditMoney is the only
 *    gate). Future slice B2.3, design owner-gated.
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
const qPre0032 = (roles: string[]) =>
  `(${T} AND ((office_id = private.auth_office_id()) OR ${roleAny(roles)}))`;
const Q_SEE = `(${T} AND private.auth_can_see_office(office_id))`;
const Q_MANAGE = `(${T} AND private.auth_can_manage_office(office_id))`;

const AM = ["admin", "master"];
const AMF = ["admin", "master", "finance"];
const AMS = ["admin", "master", "supervisor"];

const sel = (table: string, qual: string, policy = `${table}_select`): PolicyRow => ({ table, policy, cmd: "SELECT", qual, withCheck: null });
const all = (table: string, qual: string, policy = `${table}_write`): PolicyRow => ({ table, policy, cmd: "ALL", qual, withCheck: qual });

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
const Q_PROFILE_SELF = `((id = auth.uid()) OR (${T} AND ${roleAny(AMF)}))`;

/** All live policies, ordered by table then policy name (as pg_policies returns). */
export const POLICIES: PolicyRow[] = [
  sel("allotment", qPre0032(AMF)), all("allotment", qPre0032(AM)),
  sel("allotment_movement", qPre0032(AMF)), all("allotment_movement", qPre0032(AM)),
  sel("audit_log", qRole(AMF)),
  sel("blackout", T), all("blackout", qRole(AMS)),
  sel("brand", T), all("brand", qRole(AM)),
  sel("extra_service", T), all("extra_service", qRole(AMS)),
  sel("guide", T), all("guide", qRole(AMS)),
  sel("guide_cash", Q_SEE), all("guide_cash", Q_SEE),
  sel("guide_rate", T), all("guide_rate", qRole(AMS)),
  sel("hotel_rate", qPre0032(AMF)), all("hotel_rate", qPre0032(AM)),
  sel("invoice", Q_SEE), all("invoice", Q_SEE),
  sel("itinerary_day", Q_SEE), all("itinerary_day", Q_MANAGE),
  sel("itinerary_plan", Q_SEE), all("itinerary_plan", Q_MANAGE),
  sel("itinerary_plan_item", Q_PLAN_ITEM_SEE), all("itinerary_plan_item", Q_PLAN_ITEM_MANAGE),
  sel("landmark", T), all("landmark", qRole(AMS)),
  sel("landmark_combo", T), all("landmark_combo", qRole(AMS)),
  sel("landmark_combo_member", Q_COMBO_MEMBER_SEL), all("landmark_combo_member", Q_COMBO_MEMBER_WRITE),
  sel("office", T), all("office", qRole(AM)),
  sel("optional_catalog", T), all("optional_catalog", qRole(AMS)),
  sel("optional_catalog_cost", Q_OCC_SEL), all("optional_catalog_cost", Q_OCC_WRITE),
  sel("optional_tour", Q_SEE), all("optional_tour", Q_SEE),
  sel("partner", qPre0032(AMF)), all("partner", qPre0032(AM)),
  sel("partner_contact", qPre0032(AMF)), all("partner_contact", qPre0032(AM)),
  sel("payment", Q_SEE), all("payment", Q_SEE),
  sel("profile", Q_PROFILE_SELF, "profile_self"),
  { table: "profile", policy: "profile_self_update", cmd: "UPDATE", qual: "(id = auth.uid())", withCheck: null },
  sel("program_template", qPre0032(AMF)), all("program_template", qPre0032(AM)),
  sel("program_template_version", qPre0032(AMF), "ptv_select"), all("program_template_version", qPre0032(AM), "ptv_write"),
  sel("quotation", Q_SEE), all("quotation", Q_MANAGE),
  sel("reservation", Q_SEE), all("reservation", Q_MANAGE),
  sel("reservation_commission", Q_SEE), all("reservation_commission", Q_SEE),
  sel("reservation_cost", Q_SEE), all("reservation_cost", Q_SEE),
  sel("reservation_hold", Q_SEE), all("reservation_hold", Q_SEE),
  { table: "reservation_note", policy: "reservation_note_delete", cmd: "DELETE", qual: Q_NOTE_DELETE, withCheck: null },
  { table: "reservation_note", policy: "reservation_note_insert", cmd: "INSERT", qual: null, withCheck: Q_NOTE_INSERT },
  sel("reservation_note", Q_NOTE_SELECT),
  sel("reservation_segment", Q_SEGMENT), all("reservation_segment", Q_SEGMENT),
  sel("restaurant", T), all("restaurant", qRole(AMS)),
  sel("restaurant_contact", T), all("restaurant_contact", qRole(AMS)),
  sel("restaurant_menu", T), all("restaurant_menu", qRole(AMS)),
  sel("stop_sale", qPre0032(AMF)), all("stop_sale", qPre0032(AM)),
  sel("supplier", qPre0032(AMF)), all("supplier", qPre0032(AM)),
  sel("supplier_contact", qPre0032(AMF)), all("supplier_contact", qPre0032(AM)),
  sel("tenant", "(id = private.auth_tenant_id())"),
  sel("tenant_settings", T), all("tenant_settings", qRole(AM)),
  sel("transport_company", T), all("transport_company", qRole(AMS)),
  sel("transport_company_contact", T), all("transport_company_contact", qRole(AMS)),
  sel("transport_route", T), all("transport_route", qRole(AMS)),
  sel("traveler", Q_SEE), all("traveler", Q_MANAGE),
  sel("vehicle_type", T), all("vehicle_type", qRole(AMS)),
];

/** RLS enabled but ZERO policies = deny-all to API clients on purpose.
 *  Only the SECURITY DEFINER numbering function (0038/0040) touches it. */
export const DENY_ALL_TABLES = ["invoice_counter"];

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
    "own office OR admin OR (master|finance AND target is a virtual child of my office) — GE sees GE+AM, never AZ",
  auth_can_manage_office: "same as can_see minus finance (finance cannot write operational records)",
  next_invoice_number: "per-tenant sequential INV-00001 via deny-all invoice_counter",
  set_invoice_number: "BEFORE INSERT trigger filling invoice.number",
  audit_capture: "generic audit trigger writing audit_log",
  block_archived_edit: "locks financial rows of archived reservations (0037)",
  archive_due_reservations: "cron: completed + 14 days → archived",
};

export type PolicyClass =
  | "custom_identity"       // profile / reservation_note — auth.uid()-based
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
  if (q.includes("auth_can_manage_office")) return viaParent ? "can_manage_via_parent" : "can_manage";
  if (q.includes("auth_can_see_office")) {
    if (viaParent) return "can_see_via_parent";
    return q.includes("reservation_id IN") ? "can_see_hybrid" : "can_see";
  }
  if (q.includes("(office_id = private.auth_office_id()) OR (private.auth_role()")) return "pre_0032";
  if (q.includes("auth_role")) return viaParent ? "role_gated_via_parent" : "role_gated_tenant";
  return viaParent ? "tenant_only_via_parent" : "tenant_only";
}

/* ── Risk flags (owner decisions D1–D11, 2 July 2026) ── */

/** G1 — pre-0032 families: master/finance currently tenant-wide. B2.2 will
 *  harmonize these to auth_can_see_office / role-kept writes (approved D3). */
export const G1_PRE_0032_TABLES = [
  "allotment", "allotment_movement", "hotel_rate", "partner", "partner_contact",
  "program_template", "program_template_version", "stop_sale", "supplier", "supplier_contact",
].sort();

/** G2 — money/finance tables whose WRITE policy has NO role gate at DB level
 *  (office scope only; the time-based canEditMoney rule lives in the app). */
export const G2_MONEY_WRITE_NO_ROLE_GATE = [
  "guide_cash", "invoice", "optional_tour", "payment",
  "reservation_commission", "reservation_cost", "reservation_hold",
].sort();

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

/** Core 0032/0033 families expected to stay on the subtree helpers. */
export const CORE_SUBTREE_EXPECTATIONS: Array<{ table: string; select: PolicyClass; write: PolicyClass | null }> = [
  { table: "quotation", select: "can_see", write: "can_manage" },
  { table: "reservation", select: "can_see", write: "can_manage" },
  { table: "traveler", select: "can_see", write: "can_manage" },
  { table: "itinerary_day", select: "can_see", write: "can_manage" },
  { table: "itinerary_plan", select: "can_see", write: "can_manage" },
  { table: "itinerary_plan_item", select: "can_see_via_parent", write: "can_manage_via_parent" },
  { table: "payment", select: "can_see", write: "can_see" },
  { table: "invoice", select: "can_see", write: "can_see" },
  { table: "reservation_cost", select: "can_see", write: "can_see" },
  { table: "reservation_commission", select: "can_see", write: "can_see" },
  { table: "reservation_hold", select: "can_see", write: "can_see" },
  { table: "guide_cash", select: "can_see", write: "can_see" },
  { table: "optional_tour", select: "can_see", write: "can_see" },
  { table: "reservation_segment", select: "can_see_hybrid", write: "can_see_hybrid" },
];
