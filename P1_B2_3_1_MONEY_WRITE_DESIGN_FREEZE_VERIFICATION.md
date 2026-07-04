# P1-B2.3.1 — Money-Write Design Freeze: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — spec + 13 structural tests green; design frozen, nothing enforced.
**Scope discipline:** no migration created/run · no RLS/policy change · no app action/behavior change · no staging writes (read-only fixture inventory only) · production touched: **No** · dependencies: **No** · **calculation logic untouched** (permanent hard rule pinned in code + tests) · nothing committed · B2.3.2+ not started.

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch / commit | `p0-implementation` @ `e847c3f` (tracked clean before work) |
| New files | `karven-app/src/lib/db/moneyWriteSpec.ts` · `moneyWriteSpec.test.ts` (13 tests) · this report (untracked) |
| Modified files | none |
| Staging access | one read-only SELECT (reservation fixture inventory) |

## 2. Owner decisions applied (Q1–Q10)

Q1 pre-start writes for regular/supervisor preserved in the target matrix (`phase_gated` = any role pre-start) ✔ · Q2 SQL phase mirror only spec'd + parity fixtures pinned, **no helper/migration created** ✔ · Q3 deny-DELETE payment/invoice frozen as approved future slice B2.3.2 (`deny_all`), isolated by test ✔ · Q4 payment/invoice INSERT/UPDATE = `owner_gated_tbd`, no app/DB change ✔ · Q5 guide_cash fully `owner_gated_tbd` ✔ · Q6 optional_tour/hold `keep_current`; **reservation_segment flagged `cautionNonMoneyEdits` (STOP-and-ask before any slice)** ✔ · Q7 future split 0054/0055 named but "(not created)" — test-enforced ✔ · Q8 production deferred ✔ · Q9 inventory only, zero fixture mutations ✔ · Q10 rollback standard recorded for future slices ✔.

## 3. What was built

- **`moneyWriteSpec.ts`** — design-freeze spec: `CALCULATION_FREEZE` constant (permanent hard rule), `OUT_OF_SCOPE` (0036/0037/0038/0039/invoice_counter/calculations), `B2_3_1_MIGRATIONS = []`, `TOUR_STARTED_STATUSES` + `POST_START_ROLES` (= phase.ts PRIVILEGED), **8 `PHASE_PARITY_FIXTURES`** (incl. the startDate==today boundary + timezone note: SQL `current_date` vs app server-local "today" must be PROVEN equivalent at B2.3.3), the 8-table `MONEY_TABLES` matrix (sensitivity / appGate / appDeletePath / currentDbWrite / futureSlice / ownerGated / per-verb targets) and `FUTURE_SLICES` (B2.3.2 approved; B2.3.3 approved-after-parity-only; B2.3.4 undecided).
- **`moneyWriteSpec.test.ts`** — 13 tests covering the ordered checklist E1–E10 + §C: spec tables ≡ policySpec G2 flags; per-table `currentDbWrite` ≡ committed snapshot with **no role gate** (drift guard — a future migration must update both deliberately); migration list empty and future migrations marked "not created"; target vocabulary is authorization-only (calc freeze); deny-DELETE isolated to exactly invoice+payment with `appDeletePath=false` verified; F1 and guide_cash stay owner-gated; optional_tour/hold `keep_current`; segment caution + hybrid predicate pinned; 0036–0039 out of scope; phase parity — statuses, all 8 fixtures vs live `tourStarted`, and `canEditMoney` over **all 5 roles × 8 fixtures** (pre-start: everyone; post-start: admin/master/finance only).

## 4. Current app-layer money rules (verified in code — pinned in plan §3, unchanged)

cost/commission/segment-money: server `assertCanEditMoney` + post-start reason via SECURITY INVOKER RPCs (0039) + archived hard-lock (0037). payment/invoice/guide_cash: **no server phase/role gate (finding F1)** — UI-only; invoice has state machine + cancel-reason RPC + numbering trigger; payment void and invoice cancel are UPDATEs — **no delete paths**. optional_tour/hold: operational. Inspection matched the approved plan — no contradictions found (no STOP triggered).

## 5. Current DB gap (G2, unchanged in this slice)

All 8 money tables: WRITE = office-scope only (`can_see` / segment hybrid), zero role gates — re-verified live (read-only) during B2.3 planning; policySpec continues to reflect the live DB state (test-enforced).

## 6. Fixture inventory (read-only; zero mutations)

| Office | Code | Status | Start | Started now? | cost lines | payments |
|---|---|---|---|---|---|---|
| AM | AM-001 | confirmed | 2026-09-10 | no | 1 | 0 |
| AZ | R-260702-757C | option | 2026-07-10 | no | 0 | 0 |
| AZ | R-260702-ADF0 | option | 2026-07-10 | no | 15 | 0 |
| AZ | R-260702-4149 | option | 2026-07-10 | no | 0 | 0 |
| AZ | AZ-001 | confirmed | 2026-09-20 | no | 1 | 0 |
| AZ | AUDIT-VISUAL-001 | confirmed | 2026-11-08 | no | 6 | 2 |
| GE | GE-001 | confirmed | 2026-09-01 | no | 1 | 0 |
| HQB | B-001 | confirmed | 2026-09-01 | no | 1 | 0 |

**Conclusion:** pre-start fixtures exist for AZ/GE/AM (suitable for the B2.3.2/B2.3.3 "pre-start PASS" rows; AUDIT-VISUAL-001 also has payments for deny-DELETE checks). **No post-start fixture exists in any office** → before B2.3.3's post-start matrix rows, per Q9 I will STOP and ask the owner to choose: create a recorded post-start fixture, or a temporary status flip with restore + SELECT proof.

## 7. Tests / build / lint

`npm test` ✅ **442 passed / 49 files** (429 + 13 new; one intermediate failure was a spec-string inconsistency the new test itself caught — fixed in the spec, not the test). `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 pre-existing warnings, none in new files).

## 8. Guard paths & calculation freeze

`git diff` (tracked): **empty** — no app action, no lib, no migration, no policySpec change; pricing engine / rates / quote / reservation / invoice / payment / commission / guide-cash / reports code untouched (nothing modified at all — only 2 new spec/test files + this report). Calculation freeze additionally pinned as a test (`§E3`).

## 9. Future slice proposal (unchanged from approved plan)

**B2.3.2** deny DELETE payment/invoice (migration 0054; approved Q3; safest next) → **B2.3.3** phase gate cost/commission (0055; only after TS↔SQL parity proof on the pinned fixtures + timezone equivalence; segment only after the Q6 STOP-and-ask analysis) → **B2.3.4** F1 closure for payment/invoice/guide_cash (awaits Q4/Q5) → optional_tour/hold unchanged.

## 10. Acceptance checklist

- [x] Spec models exactly the 8 G2 tables; classifications complete (sensitivity/appGate/deletePath/slices/owner-gates)
- [x] Target matrix authorization-only; calculation freeze pinned in code + test
- [x] No migration / no RLS change / no app behavior change / no staging writes / no production / no dependencies
- [x] Phase parity fixtures pinned against live phase.ts (8 fixtures × 5 roles), boundary + timezone case included
- [x] Deny-DELETE isolated; F1/guide_cash owner-gated; optional_tour/hold unchanged; segment caution flagged
- [x] 0036/0037/0038/0039/invoice_counter out of scope (test-pinned)
- [x] 442/442 tests, build, lint green; no weakened assertions; policySpec untouched and still live-accurate
- [x] Fixture inventory complete; post-start gap documented for the Q9 STOP-and-ask
- [x] Nothing committed; B2.3.2+/B2.4+/D-G not started

**Next recommended slice:** B2.3.2 (deny DELETE on payment/invoice, migration 0054) — awaiting owner order.

*B2.3.1 complete. Nothing committed. Awaiting owner/auditor review.*
