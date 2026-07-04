# P1-B2.3.3 — Phase-gate for reservation_cost / reservation_commission: Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — helper parity 18/18, full SQL matrix exact, zero permanent staging changes.
**Scope:** production touched: **No** · staging migration applied: **Yes (0055)** · schema changes: **No** · data changes: **No** · **permanent staging data changes: No (proven — all flips in-transaction only, per D2/D3)** · dependencies: **No** · **calculation logic touched: No** · nothing committed · B2.3.4+/B2.4+ not started · reservation_segment / payment / invoice / guide_cash / optional_tour / reservation_hold **untouched**.

## 1. Environment & owner decisions

Branch `p0-implementation` @ `be1b657` (tracked clean before work). D1 scope = exactly the 2 tables ✔ · D2/D3 **no committed flip** — every post-start case used an in-transaction status flip rolled back with the test ✔ · D4 timezone recorded ✔ (§4) · D5 staging-only ✔ · D6 rollback block embedded ✔.

## 2. Preflight (zero drift)

Live = policySpec byte-for-byte: both tables SELECT `can_see` + FOR ALL write `can_see` (WITH CHECK = USING); helper `auth_can_edit_money` absent; 4 triggers (2×audit 0036 + 2×archived-lock 0037) present; 3 correction RPCs (0039) present; payment/invoice = 6 policies (B2.3.2 state); total policies 95. BEFORE counts: reservation_cost **25**, reservation_commission **2**. Fixture baselines: AUDIT-VISUAL-001 (AZ, confirmed/2026-11-08, 6 costs + 2 comm), GE-001 (confirmed/2026-09-01, 1 cost), AM-001 (confirmed/2026-09-10, 1 cost).

## 3. Migration

`karven-app/supabase/migrations/0055_phase_gate_cost_commission.sql` — one transaction: helper `private.auth_can_edit_money(uuid)` (SECURITY DEFINER, `search_path=public`, **authorization-only**: AMF always ∨ reservation NOT started, `status in ('in_operation','completed','archived') or coalesce(start_date <= current_date, false)`); per table drop FOR ALL → create INSERT/UPDATE/DELETE with `tenant + can_see_office(office_id) + can_edit_money(reservation_id)`, WITH CHECK = USING for INSERT/UPDATE. SELECT untouched. Full rollback DDL in header (old policies verbatim + drop helper).

## 4. Post-apply verification & timezone proof

8 policies across the 2 tables (delete/insert/select/update each), predicates byte-verified; old FOR ALL gone; total policies 95→**99**; helper exists, `prosecdef=true`, `search_path=public`; payment/invoice still 6 policies; segment still 2 (untouched); triggers still 4; row counts unchanged (25/2). **Timezone: `current_setting('TimeZone') = 'UTC'`, `current_date = 2026-07-03` ≡ app "today" (`new Date().toISOString().slice(0,10)` = UTC date) — equivalent by construction.**

## 5. Helper parity — **18/18 PASS**

Phase branch replayed under the **regular persona** (role branch deterministically false) with in-transaction state changes of AUDIT-VISUAL-001, all rolled back: f1 option/future→true, f2 confirmed/future→true, **f3 confirmed/start-TODAY (boundary)→false**, f4 confirmed/past→false, f5 in_operation/future-date (status wins)→false, f6 completed/null→false, f7 archived/null→false, f8 option/null→true — all clean booleans ≡ `phase.ts`. Role branch on post-start state: admin/master/finance→true, supervisor/regular→false; pre-start: supervisor/regular→true. *Documented nuance:* for profile-less callers (`auth_role()` NULL) the helper yields NULL on started reservations — in policy context NULL ≡ deny; real authenticated users always have a role; service_role bypasses RLS regardless (first postgres-role probe showed this; the definitive run used authenticated personas).

## 6. SQL impersonation matrix — **PASS** (all writes + flips inside BEGIN…ROLLBACK)

| Case | Expected | Result |
|---|---|---|
| regular AZ **pre-start** AUDIT: ins/upd/del cost + ins/upd comm | all PASS (Q1) | ✅ 1/1/1/1/1 |
| supervisor GE **pre-start** GE-001: ins/upd cost; delete-only rerun | PASS | ✅ 1/1; del 1 (initial del=0 was a same-row CTE artifact — GE-001 has a single cost line updated+deleted in one statement; standalone DELETE passed) |
| regular AM pre-start: upd own cost | PASS | ✅ 1 |
| cross-office (supervisor GE → AZ costs) | 0 rows | ✅ 0 |
| admin AZ **post-start** (in-txn flip): ins/upd/del cost + upd/del comm | all PASS | ✅ 1/1/1/1/1 |
| finance GE post-start (flip GE-001): ins/upd cost | PASS | ✅ 1/1 |
| master GE post-start on flipped **AM-001** (virtual child) | PASS (subtree+role) | ✅ 1 |
| regular AZ post-start: upd/del | **0 rows** (USING excludes; SELECT still shows all 6 rows — reads untouched) | ✅ 0/0, visible 6 |
| regular AZ post-start INSERT cost / supervisor GE post-start INSERT comm | **FAIL** | ✅ 42501 / 42501 |
| RPC `correct_reservation_cost` as **finance GE post-start** + reason | PASS; reason in audit_log | ✅ note applied, `audit_log.reason` recorded, rolled back |
| RPC as **regular AZ post-start** | FAIL | ✅ explicit `P0001 Not found or not permitted` (RPC found-check + inherited policy) |
| archived (in-txn flip): UPDATE cost as **admin** | FAIL by 0037 | ✅ `23514 Reservation is archived — financial values are locked` |

**Zero-leftover proof:** costs 25 / commissions 2 unchanged; artifacts (`B233%` in costs/commissions/audit_log.reason): **0**; all three fixtures byte-identical to baseline (`confirmed` + original dates).

## 7. Specs / tests update (deliberate, no weakening)

policySpec: header note; `Q_SEE_MONEY` + `del` builder; cost/commission rows → 4 verb policies each; new class `money_phase` (classifier checks it first); helper documented in HELPERS; `G2_MONEY_WRITE_NO_ROLE_GATE` → remaining 3 (guide_cash, optional_tour, reservation_hold); new `G2_PHASE_GATED_TABLES`; CORE rows adjusted. Tests: shape 95→99; new test pins DELETE/INSERT/SELECT/UPDATE shape, `money_phase` classes, WITH CHECK mirrors, both `auth_can_see_office` **and** `auth_can_edit_money(reservation_id)` present in every write predicate, SELECT stays `can_see`. moneyWriteSpec: cost/commission marked implemented (`currentDbWrite: "money_phase"`); B2.3.3 slice = implemented/0055/staging/**exactly 2 tables** (test-pinned); segment moved to `keep` with the §5a exclusion comment (ownerGated + caution intact); F1/guide_cash still owner-gated; slice-discipline test allows implemented ∈ {B2.3.2, B2.3.3} only.

## 8. Tests / build / lint

`npm test` ✅ **444 passed / 49 files** (was 443; policySpec 40→41). `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 pre-existing warnings).

## 9. Browser smoke (staging, admin, read-only — no flips per D2)

Invoice INV-261101-AUD1 renders with totals/paid/balance + Void/Cancel buttons (untouched flows); /reports loads (10 rows); reservation card loads without errors, cost/commission UI visible. No mutations. Post-start browser QA skipped per D2 (SQL matrix authoritative).

## 10. Rollback section

- **What:** run the 0055 header ROLLBACK BLOCK — drop the 6 verb policies, recreate both old FOR ALL policies verbatim, `drop function private.auth_can_edit_money(uuid)`.
- **When:** if pre-start cost/commission entry regresses for any role, correction RPCs misbehave, or on owner request.
- **Verify:** pg_policies shows {select, write(ALL)} per table with the old md5 again; helper gone; §6 pre-0055 behavior reproduces (regular post-start writes PASS again); git-revert the 4 spec/test files so the suite matches the DB.

## 11. Known limitations

1. Helper returns NULL (≡ deny) for profile-less authenticated callers — impossible for real users (profile always exists); documented in §5.
2. Post-start browser QA intentionally skipped (D2); SQL matrix covers it.
3. F1 (payment/invoice INSERT/UPDATE role rule) and guide_cash remain owner-gated; segment excluded pending a separate STOP-and-ask plan.
4. `current_date` ≡ app-today relies on DB TimeZone=UTC (recorded); a future timezone change would surface at the next audit re-dump.

## 12. Files changed & git summary

```
?? karven-app/supabase/migrations/0055_phase_gate_cost_commission.sql   (new)
 M karven-app/src/lib/db/policySpec.ts
 M karven-app/src/lib/db/policySpec.test.ts
 M karven-app/src/lib/db/moneyWriteSpec.ts
 M karven-app/src/lib/db/moneyWriteSpec.test.ts
?? P1_B2_3_3_PHASE_GATE_COST_COMMISSION_VERIFICATION.md                 (untracked)
 Guard paths: app actions, pricing/rates/quote/reservation/invoice/payment/commission/guide-cash/report code, prior migrations (incl. 0036–0039, 0054) — zero diff.
```

## 13. Acceptance checklist

- [x] Preflight zero drift; scope exactly 2 tables / 2 dropped + 6 created policies + 1 helper; names as planned
- [x] Staging-only apply; SELECT untouched; TimeZone=UTC recorded; helper SECURITY DEFINER + pinned search_path
- [x] Helper parity 18/18 ≡ phase.ts (incl. boundary + status-wins + null-date cases + all 5 roles both phases)
- [x] Matrix exact: pre-start all roles PASS (Q1); post-start AMF PASS, regular/supervisor FAIL (42501 / 0 rows); cross-office/subtree/RPC/archived rows all correct; **no committed flip anywhere**
- [x] Zero leftovers; row counts 25/2 unchanged; fixtures byte-identical
- [x] Specs updated deliberately; 444/444 tests, build, lint green; B2.3.2/0036–0039/segment untouched (test-proven)
- [x] Calculation freeze honored (no calc file touched; invoice totals/reports render unchanged)
- [x] Rollback block embedded + recipe; no secrets; nothing committed; B2.3.4+/D-G not started

*B2.3.3 complete. Nothing committed. Awaiting owner/auditor review.*
