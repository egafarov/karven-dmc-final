# P2.1C-B2 — Staging Migration Apply + Smoke Report (partner invoice numbering)

**Date:** 8 July 2026 · Risk tier: **RED — staging only** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. This order executes step 2 of the rollout plan in the merged spec (PR #12): staging-first apply of migration 0060 + smoke, on the local implementation from P2.1C-B1 (commit `a542208`, tests 776/776). Staging ref matches the known fixture project (`karven-staging`). No push/PR/deploy; production explicitly excluded.

## 2. Preflight

- Git: branch `feat/p2-1c-partner-invoice-numbering`, HEAD `a542208f962364e16ad876d19ebad41c6ddb5f23` (= B1 commit), tracked tree clean, no locks, ahead 1 / behind 0 vs `origin/p0-implementation`, feature branch NOT on remote (no push) ✓.
- Host git used; sandbox git untouched.

## 3. Staging target confirmation

- Target: **`gkdevhytpemrziqxzyeq` — "karven-staging"**, status ACTIVE_HEALTHY, Postgres 17 (verified via project lookup before any write).
- Migration history before apply: 0001…**0059** (fully up to date; 0060 is the natural next).
- **Production ref `urlwatjtibfloefdbizd` was never passed to any tool call in this task.**

## 4. Migration apply result

`0060_partner_invoice_numbering` applied to staging: **success**. Object verification (read-only):

| Check | Result |
|---|---|
| `partner_invoice_counter` exists, RLS enabled | ✓ `relrowsecurity = true` |
| Deny-all (zero policies on the counter) | ✓ policy count = 0 |
| `private.next_partner_invoice_number` exists | ✓ |
| `private.set_invoice_number_v2` exists; trigger `invoice_set_number` points to it | ✓ |
| Send-guard trigger `invoice_block_generic_send` exists | ✓ |
| 0038 `private.next_invoice_number` untouched and still present | ✓ |

## 5. Smoke test results

Fixture: 2 tenants (T1 = MICE&Travel …0001, TB = "Tenant B (isolation test)" …00b1). All test rows carried the marker **TEST P2.1C-B2**; issue dates set explicitly for determinism.

| # | Behavior | Expected | Actual | Verdict |
|---|---|---|---|---|
| 1 | 3 invoices, partner WGN, issue 27 Jun | WGN-2706-01/02/03 | `WGN-2706-01`, `WGN-2706-02`, `WGN-2706-03` | **PASS** |
| 2 | Partner isolation (TPL, same tenant) | TPL starts at 01, WGN unaffected | `TPL-2706-01` | **PASS** |
| 3 | Tenant isolation (tenant B, same code WGN) | independent seq from 01 | `WGN-2706-01` (tenant B) | **PASS** |
| 4 | Partner-less internal draft (0038 fallback) | INV-xxxxx | `INV-00001` | **PASS** |
| 5 | Cancel 03 (with TEST reason) → re-issue | next = 04, 03 never reused | cancelled `WGN-2706-03` → re-issue `WGN-2706-04` | **PASS** |
| 6 | DDMM follows issue/create date | 5 Jan → 0501, seq continues (no reset on date change) | `WGN-0501-05` | **PASS** |
| 7 | Invalid partner code (`X`) blocks invoice creation | clear exception | `INVALID_PARTNER_CODE: partner code must be 2-5 characters A-Z/0-9…` | **PASS** |
| 8 | Send guard: INV-% → sent | blocked | `GENERIC_NUMBER_NOT_SENDABLE: internal INV- numbers cannot be sent…` | **PASS** |
| 9 | Partner number → sent | allowed | `WGN-2706-01` → status `sent` | **PASS** |
| 10 | Sequence boundary after 99 (counter forced to 99 on TEST partner) | 99 → 100, no lpad truncation | `TPL-2806-99` → `TPL-2806-100` | **PASS** |
| 11 | Quotation/reservation numbering unaffected | no related DB objects touched by 0060 | verified by migration content + 776/776 local tests incl. P1-A3 regression pin | **PASS** |
| 12 | Existing (pre-0060) sent invoice untouched | guard not retroactive | fixture invoice `INV-261101-AUD1 / sent` intact before and after | **PASS** |

**12 / 12 PASS. No issues found.**

## 6. Test data created and cleanup status

Created (all with fixed `e2e00000-…` UUIDs and TEST P2.1C-B2 labels): 4 partners (WGN, TPL, X, WGN-tenantB), 5 reservations, 8 invoices; counter rows for 3 partners; 1 `invoice_counter` row (T1) from the fallback test; TPL counter force-set to 99 for the boundary test.

**Cleanup: fully deleted and verified** — 8 invoices, 5 reservations, 3 partner-counter rows, 4 partners, 1 invoice_counter row removed. Post-cleanup counts match the pre-smoke baseline exactly: 1 partner (WIN/WINGON), 10 reservations, 1 invoice (`INV-261101-AUD1`, sent, intact), `partner_invoice_counter` = 0 rows, `invoice_counter` = 0 rows. The only intentional residue: **audit_log rows produced by the smoke** (append-only audit design — deleting audit history would violate audit rules; rows reference TEST ids only).

## 7. Production untouched

Confirmed: every tool call in this task targeted `gkdevhytpemrziqxzyeq` only; no call used the production ref; no production data, settings, or migrations were touched; migration 0060 exists in production only as a file in the local feature branch.

## 8. No secrets printed

No connection strings, keys, tokens, passwords, hashes, bank values or IBANs were printed or stored. Report secret-scan: clean.

## 9. Issues found

None. (Operational note for B3: the DB error text for blocked sends is technical (`GENERIC_NUMBER_NOT_SENDABLE…`); the app-side guard in `setInvoiceStatus` already fronts it with the friendlier message, so staff normally never see the raw DB text.)

## 10. Final verdict

**READY_FOR_P2_1C_B3_PUSH_PR.**

## 11. Next recommendation

**P2.1C-B3:** push `feat/p2-1c-partner-invoice-numbering` (commits `a542208` + this report), open a protected PR into `p0-implementation`, merge after CI PASS. After merge: production migration apply and first live invoice remain separate owner-approved RED orders (per spec §8).

---
*P2.1C-B2 recorded. Staging only; production untouched; no push/PR/deploy. HARD STOP after commit.*
