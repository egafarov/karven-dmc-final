# P1-B2.3.2 — Deny DELETE on payment/invoice: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS**.
**Scope:** production touched: **No** · staging migration applied: **Yes (0054)** · schema changes: **No** · data changes: **No** (proven) · dependencies: **No** · **calculation logic touched: No** (authorization only; totals/numbering/void/cancel flows byte-identical) · nothing committed · B2.3.3+/B2.4+ not started.

## 1. Environment & owner decisions

Branch `p0-implementation` @ `622555a` (tracked clean before work). Owner scope: deny DELETE on payment+invoice for all client roles; INSERT/UPDATE keep the exact previous behavior; no app changes; no phase gate; F1/guide_cash stay owner-gated; staging only (production deferred).

## 2. Preflight (zero drift)

Live re-dump of payment/invoice policies = committed policySpec byte-for-byte: `*_select` (can_see) + `*_write` (FOR ALL can_see, WITH CHECK = USING); **no DELETE-specific policies existed**; invoice_counter deny-all (0 policies) and both numbering functions present; total policies 93. BEFORE counts: payments 2, invoices 1. App delete paths: none (pinned earlier by moneyWriteSpec `appDeletePath=false` tests; void/cancel are UPDATEs/RPC).

## 3. Migration

`karven-app/supabase/migrations/0054_deny_delete_payment_invoice.sql` — one transaction; per table: drop `*_write` FOR ALL → create `*_insert` (FOR INSERT, WITH CHECK = old predicate) + `*_update` (FOR UPDATE, USING = WITH CHECK = old predicate); **no DELETE policy created** (default deny). SELECT untouched. No schema/table/data/grant/trigger/helper/numbering change. Full rollback DDL embedded in the header.

## 4. Post-apply verification

6 policies across the 2 tables: `invoice_insert/select/update`, `payment_insert/select/update` — every predicate byte-equal to the old one (qual_ok/wc_ok all true); **DELETE policies: 0**; old FOR ALL policies gone; total policies 93→**95** (−2 ALL, +4 split) as expected; row counts unchanged (2/1); invoice_counter still deny-all; invoice triggers unchanged (3, incl. 0038 numbering + audit + archived-lock).

## 5. SQL dry-runs (all inside BEGIN…ROLLBACK; DELETE with no policy = 0 rows affected)

| Persona | Case | Expected | Result |
|---|---|---|---|
| admin AZ | DELETE payment / DELETE invoice | **0 rows (denied, even admin)** | ✅ 0 / 0 |
| admin AZ | UPDATE payment (void-like `voided=true`) / UPDATE invoice | PASS (preserved) | ✅ 1 / 1, rolled back |
| regular AZ | DELETE payment | 0 rows | ✅ 0 |
| regular AZ | INSERT payment (own office) | PASS (preserved) | ✅ 1, rolled back |
| regular AZ | INSERT invoice (own office) | PASS + **0038 trigger numbered it INV-00001 inside the rolled-back txn** | ✅ |
| regular AZ | INSERT payment stamped GE office | FAIL (cross-office, unchanged) | ✅ 42501 |
| master GE | DELETE payment / UPDATE AZ invoice (cross-office) | 0 / 0 (unchanged invisibility) | ✅ 0 / 0 |
| finance GE | DELETE payment / INSERT GE payment (own office) | 0 / PASS (preserved) | ✅ 0 / 1, rolled back |

**Rollback proof:** payments 2, invoices 1, voided 0, no `INV-00001` row, `invoice_counter` empty (its dry-run row rolled back with the transaction) — zero artifacts, counter continuity intact.

## 6. policySpec / moneyWriteSpec updates (deliberate, no weakening)

policySpec: header note; `ins`/`upd` builders; payment/invoice rows split (INSERT/SELECT/UPDATE, comments "DELETE denied (0054)"); `G2_MONEY_WRITE_NO_ROLE_GATE` shrunk to the remaining 5 FOR-ALL tables; new `G2_DELETE_DENIED_TABLES = [invoice, payment]`; CORE rows for payment/invoice now select-only with split-writes asserted separately. Tests: shape 93→95; new assertion — payment/invoice have exactly INSERT/SELECT/UPDATE, predicates class `can_see`, UPDATE WITH CHECK = USING, **no role gate (F1 stays owner-gated)**, no DELETE/ALL. moneyWriteSpec: B2.3.2 marked `implemented` (0054, staging); linkage test updated to check split-writes for the 2 tables; slice-discipline test now requires "not created" for every unimplemented slice. G4/G5/G1-harmonized/deny-all/0036–0039 assertions untouched.

## 7. Tests / build / lint

`npm test` ✅ **443 passed / 49 files** (was 442; policySpec 39→40). `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 pre-existing warnings).

## 8. Browser smoke (staging, admin, read-only)

Invoice `INV-261101-AUD1` page renders: totals/paid/balance present and unchanged, Void and Cancel buttons present (flows conceptually intact — not exercised to avoid mutations); /reports loads (10 rows); reservation card loads without errors. No data created/deleted.

## 9. Rollback section

- **What:** run the ROLLBACK BLOCK from the 0054 header — drop `payment_insert`/`payment_update`/`invoice_insert`/`invoice_update`, recreate `payment_write`/`invoice_write` FOR ALL with the old predicate (DDL verbatim in the header).
- **When:** if any INSERT/UPDATE flow regresses (payments can't be added/voided, invoices can't be issued/edited/cancelled), or on owner request.
- **Verify:** pg_policies shows exactly {select, write(ALL)} per table again with `with_check = qual`; a rolled-back own-office DELETE dry-run affects 1 row again; policySpec/moneyWriteSpec edits reverted via git so the suite matches the DB.

## 10. Known limitations

1. DELETE denial applies to client roles; `service_role` bypasses RLS by definition (not used in money paths; documented, unchanged).
2. INSERT/UPDATE remain role-ungated (F1) — deliberately, per Q4 pending.
3. Browser smoke was admin-only and read-only; the SQL dry-run matrix is the authoritative evidence.

## 11. Files changed & git summary

```
?? karven-app/supabase/migrations/0054_deny_delete_payment_invoice.sql   (new)
 M karven-app/src/lib/db/policySpec.ts
 M karven-app/src/lib/db/policySpec.test.ts
 M karven-app/src/lib/db/moneyWriteSpec.ts
 M karven-app/src/lib/db/moneyWriteSpec.test.ts
?? P1_B2_3_2_DENY_DELETE_PAYMENT_INVOICE_VERIFICATION.md                 (untracked)
 Guard paths: app actions, pricing/rates/quote/reservation/invoice/payment/commission/guide-cash/report code, prior migrations (incl. 0038) — zero diff.
```

## 12. Acceptance checklist

- [x] Preflight zero drift; scope exactly payment+invoice / 2 dropped + 4 created policies; names as approved
- [x] Staging-only apply; DELETE denied for ALL tested roles incl. admin; INSERT/UPDATE byte-preserved incl. cross-office denials
- [x] Numbering trigger proven alive (INV-00001 inside rolled-back txn) and untouched; counter continuity intact
- [x] Row counts unchanged; zero dry-run artifacts; no schema/data/grant/trigger changes
- [x] policySpec/moneyWriteSpec updated deliberately; 443/443 tests, build, lint green; nothing weakened
- [x] Browser smoke PASS; calculation freeze honored (no calc file touched; totals render unchanged)
- [x] Rollback block embedded + recipe; no secrets; nothing committed; B2.3.3+/D-G not started

*B2.3.2 complete. Nothing committed. Awaiting owner/auditor review.*
