# P1-B2.2 — G1 RLS Harmonization: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — migration applied to staging, full SQL impersonation matrix exact, all write dry-runs correct and rolled back, tests/build/lint green, browser QA consistent.
**Scope:** production touched: **No** · staging migration applied: **Yes (0053)** · schema changes: **No** · data changes: **No** (proven below) · dependencies: **No** · nothing committed · B2.3+ not started.

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch / commit before work | `p0-implementation` @ `f2d1c27` (tracked clean) |
| Migration file | `karven-app/supabase/migrations/0053_g1_subtree_visibility.sql` (new; rollback block in header) |
| Modified files | `karven-app/src/lib/db/policySpec.ts`, `karven-app/src/lib/db/policySpec.test.ts` |
| New docs | this report (untracked) |
| Staging | `gkdevhytpemrziqxzyeq` — `apply_migration` once; all other access read-only or BEGIN/ROLLBACK |

## 2. Owner decisions applied (Q1–Q7 + D3)

Q1 finance keeps own-office writes (role-independent own-office clause preserved by `can_manage`) ✔ · Q2 supervisor/regular unchanged ✔ · Q3 program_template stays office-scoped subtree ✔ · Q4 allotment/stop_sale keep direct `office_id` + subtree ✔ · Q5 one migration, exactly the 10 pinned tables / 20 policies, names preserved (incl. `ptv_select`/`ptv_write`) ✔ · Q6 master/finance narrowing accepted ✔ · Q7 staging-only, production deferred ✔.

## 3. Preflight (zero drift — hard rule 11 satisfied)

Re-dump before migration: 20 G1 policies, **1 distinct SELECT qual** (md5 `4fb91abe…` = pre-0032 amf), write md5 `9cf2bd8c…` (pre-0032 am), `auth_can_see_office` occurrences in G1: **0**, total policies 93 — byte-identical to committed `policySpec.ts`. Baseline row counts captured (see §6).

## 4. SQL impersonation matrix (7 personas × 6 table families, all inside BEGIN…ROLLBACK)

**BEFORE (gap visible):** master_GE and finance_GE saw AZ rows (partner 1, supplier 2, hotel_rate 4, template 1); supervisor/regular already own-office; admin all.

**AFTER — exact match with the target matrix:**

| Persona | AZ | GE | AM | Verdict |
|---|---|---|---|---|
| admin_AZ | ✅ (1/2/4/1) | ✅ (1 supplier, 1 rate) | 0 (no data) | unchanged ✔ |
| master_GE | **0 everywhere** | ✅ | 0-data (see dry-run b) | narrowed ✔ |
| finance_GE | **0 everywhere** | ✅ | 0-data | narrowed ✔ |
| superv_GE | 0 | ✅ | 0 | unchanged ✔ |
| regular_GE | 0 | ✅ | 0 | unchanged ✔ |
| regular_AZ | ✅ | 0 | 0 | unchanged ✔ |
| regular_AM | 0 | 0 | 0 (AM empty) | unchanged ✔ |

*AM data note: all G1 tables have zero AM rows on staging, so AM-column visibility for master/finance is proven by dry-run (b) below (a successful AM INSERT inside a rolled-back transaction), not by counts.*

## 5. Write dry-runs (each inside BEGIN…ROLLBACK; errors auto-abort)

| # | Case | Expected | Result |
|---|---|---|---|
| a | master GE → INSERT partner in **AZ** | FAIL | ✅ `42501 new row violates row-level security policy for table "partner"` |
| b | master GE → INSERT partner in **AM** | PASS then rollback | ✅ returned id, rolled back |
| c | regular GE → INSERT partner in **GE** | PASS (unchanged) | ✅ returned id, rolled back |
| d | finance GE → INSERT supplier in **GE** | PASS (Q1) | ✅ returned id, rolled back |
| e | finance GE → INSERT supplier in **AM** | FAIL (`can_manage` excludes finance subtree) | ✅ 42501 |
| f | regular GE → INSERT partner stamped **AZ** office | FAIL (WITH CHECK) | ✅ 42501 |

## 6. Data unchanged (rollback proof)

Row counts identical before/after migration **and** after all dry-runs: allotment 0, allotment_movement 0, hotel_rate 5, partner 1, partner_contact 1, program_template 1, program_template_version 2, stop_sale 0, supplier 3, supplier_contact 0. Leftover scan for dry-run artifacts (`B22DRY%` / `B22 dryrun%`): **0 rows**. No schema change (policies only), no grants/helper changes.

## 7. Post-migration policy verification

20 G1 policies exist; **10/10 SELECT** quals byte-equal `((tenant_id = private.auth_tenant_id()) AND private.auth_can_see_office(office_id))`; **10/10 write** quals byte-equal `…auth_can_manage_office(office_id))` with WITH CHECK = USING; total public policies still **93**; policy names preserved.

## 8. policySpec + tests update

`policySpec.ts`: the 10 tables moved to `Q_SEE`/`Q_MANAGE`; `qPre0032` builder removed; `G1_PRE_0032_TABLES = []` kept as a **regression guard** (any table sliding back to the old rule fails the suite); new `HARMONIZED_G1_TABLES` (10); the 10 tables added to `CORE_SUBTREE_EXPECTATIONS`; header updated. `policySpec.test.ts`: pre-0032 derived set must be empty; 10 harmonized tables pinned to can_see/can_manage with mirrored WITH CHECK and no residual role lists. **No assertion weakened** — G4 catalogues tenant-wide, G5 blackout, invoice_counter deny-all, core 0032/0033 families, 93/47/48 shape: all still asserted and green.

## 9. Tests / build / lint

`npm test` ✅ **429 passed / 48 files** (was 419; policySpec 29→39 tests). `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 pre-existing warnings, none in changed files).

## 10. Browser QA (staging; dev server against migrated staging)

Personas with available sessions: **admin** (fresh cookie session), **regular AZ** (`test-regular-audit@karven.local`), **regular AM** (`test-b1-ban@karven.local`) — master/finance GE have no known staging passwords, their behavior is covered by the SQL matrix (§4). Results: admin — partners 1, hotels 3, library 6, reservations 7, quotations 8, quote-builder partner dropdown = placeholder + AZ partner; regular AZ — hotels **2** (the GE hotel hidden), reservations 5, quotations 7, partners 1 (AZ), dropdown = placeholder + AZ partner; regular AM — all lists empty-state, dropdown = placeholder only. All pages render without errors; reservations/quotations/reports tables (0032 family, untouched) load normally. No screenshots taken (SQL matrix is the primary evidence); can capture on request.

## 11. Rollback section (D10)

- **What:** run the ROLLBACK BLOCK DDL from the header of `0053_g1_subtree_visibility.sql` (drop-if-exists + recreate loop restoring the pre-0032 predicates for all 20 policies) via staging `execute_sql`.
- **When:** if any §4 persona row deviates in later QA, if quotation building/pricing regressions surface for master/finance workflows, or on owner request.
- **Verify:** the 10 SELECT quals share md5 `4fb91abe61623a6841655f4deb130f93` and the 10 write quals share `9cf2bd8c614afdfca2f100c9055fc35a` again; re-run the §4 sweep expecting the BEFORE matrix (master/finance see AZ); revert the two policySpec files (git) so the suite matches the DB again.

## 12. Known limitations

1. Browser QA lacks master/finance GE logins (SQL-covered); optional later: owner-approved temp password reset for `master@a.test` on staging.
2. AM office has no G1 data — AM visibility proven via dry-run (b) rather than counts (fixture creation deliberately avoided: "no permanent staging data changes").
3. G2 (money-write role gates), G3 (audit_log), G4/G5 remain as documented — future owner-gated slices, untouched here (structural tests prove untouched).

## 13. Files changed & git summary

```
?? karven-app/supabase/migrations/0053_g1_subtree_visibility.sql   (new)
 M karven-app/src/lib/db/policySpec.ts
 M karven-app/src/lib/db/policySpec.test.ts
?? P1_B2_2_G1_RLS_HARMONIZATION_VERIFICATION.md                    (this report, untracked)
 Guard paths: app features, pricing, quote/reservation/invoice libs, users, settings — zero diff.
```

## 14. Acceptance checklist

- [x] Preflight zero drift; scope exactly 10 tables / 20 policies; names preserved
- [x] Staging-only apply; production untouched; no schema/data/grant/helper changes
- [x] AFTER impersonation matrix exact for all 7 personas; 6/6 write dry-runs correct, all rolled back, zero leftovers
- [x] Row counts byte-identical before/after
- [x] policySpec harmonized + regression guard; 429/429 tests, build, lint green; no weakening
- [x] Browser QA consistent for available personas; core lists unaffected
- [x] Rollback block embedded + verification recipe; no secrets in any file; nothing committed; B2.3+/D/E/F/G not started

*B2.2 implementation complete. Nothing committed. Awaiting owner/auditor review.*
