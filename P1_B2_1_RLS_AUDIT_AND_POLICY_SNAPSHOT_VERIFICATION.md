# P1-B2.1 — RLS Audit + Policy Snapshot: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — read-only audit complete, snapshot + structural tests green.
**Scope discipline:** no migration created/run, no RLS/policy changed, no staging data modified, production untouched, no dependency added, nothing committed. B2.2+ not started.

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch / commit | `p0-implementation` @ `8856e82` (tracked clean before work) |
| Staging access | **Read-only**: `pg_policies`, `pg_proc`, `pg_class`/`pg_namespace` (rowsecurity), `office` metadata — SELECT only |
| Production | untouched (never connected) |
| New files | `karven-app/src/lib/db/policySpec.ts` · `karven-app/src/lib/db/policySpec.test.ts` (29 tests) · this report |
| Modified files | none — zero app-behavior change |
| Migrations / policies | none created, none run, none changed (guard-verified: `supabase/migrations/**` zero diff) |

## 2. Staging read-only inspection summary

- **48 public tables, RLS enabled on all 48.** 93 policies over 47 tables; **invoice_counter = deny-all by design** (RLS on, zero policies; only the SECURITY DEFINER numbering function touches it).
- **Helper functions (private schema, all SECURITY DEFINER, search_path pinned):** `auth_tenant_id`, `auth_role`, `auth_office_id`, `auth_can_see_office`, `auth_can_manage_office`, `next_invoice_number`, `set_invoice_number`, `audit_capture`, `block_archived_edit`, `archive_due_reservations`.
- **AM under GE confirmed live:** `office` row "Armenia (virtual)", `kind=virtual`, `parent_office_id → GE`. Subtree rule in `auth_can_see_office`: own office ∨ admin ∨ (master|finance ∧ child office). **Admin is the only tenant-wide role.**
- **TR confirmed absent** (removed by migration 0005; not part of B2, per D4).
- **Privilege escalation closed since 0011:** authenticated may UPDATE only `profile.full_name` (column grant), helpers immune to spoofing.
- Notable structure documented in the spec: `reservation_segment` uses a **hybrid** predicate (subtree ∨ segments of own-office reservations — multi-office tours); `reservation_note` keeps the 3-policy visibility design; `itinerary_plan_item` / `landmark_combo_member` / `optional_catalog_cost` inherit via parent-EXISTS.

## 3. Findings (flags pinned in code + tests)

| Flag | Finding | Tables | B2.1 disposition |
|---|---|---|---|
| **G1** | Pre-0032 rule — master/finance see these **tenant-wide**, contradicting the subtree model | allotment, allotment_movement, hotel_rate, partner, partner_contact, program_template(+version), stop_sale, supplier, supplier_contact (**10**) | Flagged; harmonization = **B2.2** (approved direction per D3) |
| **G2** | Money WRITE policies have **no DB role gate** (office scope only; time-based `canEditMoney` lives in app) | payment, invoice, reservation_cost, reservation_commission, guide_cash, optional_tour, reservation_hold (+ reservation_segment hybrid) | Flagged; design = **B2.3**, owner-gated |
| **G3** | audit_log readable tenant-wide by admin/master/finance (no office column) | audit_log | Unchanged per D11; later owner-gated slice |
| **G4** | Shared tenant-wide catalogues — **intentional for now** per D11 | guide(+rate), restaurant(+contact,menu), transport_company(+contact,route), vehicle_type, landmark(+combo,member), optional_catalog(+cost), extra_service (**15**) | Documented as by-design; do not "fix" |
| **G5** | blackout SELECT tenant-wide (write admin/master/supervisor) | blackout | Documented, accepted |

**Correction vs the B2 plan (§2 G1 list):** the plan guessed `landmark`/`optional_catalog`/`extra_service` might be G1 — live dump shows they are **G4 tenant-wide catalogues**, and adds `allotment_movement`, `partner_contact`, `supplier_contact`, `program_template_version`, `stop_sale` to G1. The spec reflects the live truth; B2.2 scope should use the pinned `G1_PRE_0032_TABLES` (10 tables).

## 4. Owner decisions applied (D1–D11)

D1 slices approved (this is B2.1 only) ✔ · D2 role=capability, office=scope — encoded in spec docs ✔ · D3 subtree model confirmed; G1 flagged toward subtree harmonization ✔ · D4 AM-under-GE documented, TR absent ✔ · D5 finance = read subtree money, no operational writes (can_manage excludes finance — verified in helper def) ✔ · D6 admin only tenant-wide ✔ · D7 no new users created ✔ · D8 small per-slice migrations later; none now ✔ · D9 production deferred ✔ · D10 no migration ⇒ no rollback block needed for B2.1; future slices will carry old-DDL headers + this snapshot as baseline ✔ · D11 G3/G4 documented as owner-gated later slices, untouched ✔.

## 5. What was built

- **`policySpec.ts`** — byte-accurate snapshot of all 93 policies (USING + WITH CHECK verbatim from pg_policies, exact-string builders for the repeated patterns), deny-all list, helper semantics, `classifyQual()` classifier, and pinned flag lists (G1/G2/G3/G4/G5 + tenant-wide settings + core 0032/0033 expectations). Header documents the office model and owner decisions.
- **`policySpec.test.ts`** — 29 structural tests: exact shape (93/47/48); every expected table covered; no duplicate policies; USING/WITH CHECK command semantics; every predicate tenant- or identity-anchored; invoice_counter deny-all; AM-rule documented; core tables pinned to can_see/can_manage (incl. via-parent and hybrid); **G1 derived-set ≡ pinned set** (a policy changing class breaks the test); G2 derived-set ≡ pinned set + no `auth_role` in money writes; audit_log single tenant-wide SELECT; tenant-wide SELECT set ≡ exactly G4+settings+blackout; catalogue writes keep supervisor, settings writes admin/master only, tenant table read-only; profile/reservation_note specials. **Drift in any policy or silent change of any known risk fails the suite.**

## 6. Tests / build / lint

`npm test` ✅ **419 passed / 48 files** (baseline 390 + 29 new; no existing test weakened or touched). `npm run build` ✅ exit 0, compiled successfully. `npm run lint` ✅ exit 0 — 0 errors, 39 warnings, **all pre-existing** (img/no-unused-vars baseline; none in the new files).

## 7. State docs

`CURRENT_STATE_FOR_OWNER.md` was **not** modified (kept the diff strictly to the two new lib files per minimal-scope discipline). Suggested one-liner for the next docs housekeeping: *"B2.1 policy snapshot lives in `lib/db/policySpec.ts` (48 RLS tables, flags G1–G5); B2.2 (G1 harmonization migration) is the first approved migration slice; AM is virtual under GE; TR absent; A4.4 still deferred pending real stamp URLs."*

## 8. Duplicate raw report note

`karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` (sub-agent's raw app-layer sweep from the planning batch) **remains untracked and must not be committed**; not deleted/renamed without owner approval.

## 9. Acceptance checklist

- [x] Snapshot covers all 48 public tables incl. allotment/stop_sale/landmark/optional_catalog/itinerary_plan(+item)/extra_service/contacts/finance/settings/audit/blackout/notes
- [x] RLS enabled everywhere; invoice_counter deny-all pinned
- [x] Core reservation/quotation/finance tables pinned to 0032/0033 helpers
- [x] G1 flagged (10 tables, exact-set test); G2 flagged (7+1 tables, exact-set test); G3/G4/G5 documented per D11
- [x] No secrets / connection strings / JWT / cookies in any new file
- [x] 419 tests, build, lint green; no dependency added; no app behavior change
- [x] No migration, no policy change, no staging write, no production access, nothing committed; B2.2+ not started

*B2.1 complete. Nothing committed. Awaiting owner/auditor review.*
