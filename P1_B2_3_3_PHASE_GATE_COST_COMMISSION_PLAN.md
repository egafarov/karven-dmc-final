# P1-B2.3.3 — Phase-aware money-write gate for reservation_cost / reservation_commission: PLAN (plan only — nothing implemented)

**Date:** 3 July 2026 · Branch `p0-implementation` @ `be1b657` (tracked clean) · Staging read-only inspected · Production untouched · No migration/policy/app/data change made by this plan.
**PERMANENT HARD RULE honored:** authorization only. The proposed helper answers a true/false «может ли эта роль сейчас писать деньги этой резервации» — it computes no amounts and touches no pricing/costs/margins/totals/reports logic. Calculation freeze is an acceptance gate (§14).

## 1. Executive summary

B2.3.3 mirrors the app's `canEditMoney` rule into RLS for **exactly two tables**: `reservation_cost` and `reservation_commission`. Today the DB lets any own-office role write them at any phase; the app blocks regular/supervisor **after tour start**. The gate closes that raw-API window without changing any legitimate flow: pre-start everyone keeps full own-office insert/update/delete (Q1); post-start only admin/master/finance (matching `phase.ts` PRIVILEGED), with the existing correction-reason RPCs (SECURITY INVOKER) inheriting the new policies automatically. **Excluded:** payment/invoice (B2.3.2 done; F1 owner-gated Q4), guide_cash (Q5), optional_tour/hold (Q6), and **reservation_segment — analysis in §5a concludes it MUST stay out** (mixed money + operational columns). High-care because a wrong phase predicate breaks the daily pre-start cost entry; therefore implementation is gated on the TS↔SQL parity proof (Q2). Migration needed later: **yes, one small `0055`** (not created). Production deferred (Q8).

## 2. Current state (verified today)

- **TS rule (`phase.ts`, pure, tested):** `tourStarted` = status ∈ {in_operation, completed, archived} ∨ `start_date <= today`; `canEditMoney` = `!tourStarted` → anyone; else role ∈ {admin, master, finance}.
- **App guards:** every cost/commission action calls `assertCanEditMoney` (re-selects the reservation under RLS, `today = new Date().toISOString().slice(0,10)` — **UTC date**); post-start edits additionally demand a reason and go through `correct_reservation_cost/commission` RPCs (0039, SECURITY INVOKER → RLS applies to the caller); archived rows are hard-locked by the 0037 trigger for everyone; 0036 audit triggers record all changes.
- **Current RLS (live = policySpec, zero drift):** both tables: SELECT `tenant+can_see`, one FOR ALL write `tenant+can_see`, WITH CHECK = USING, **no role/phase gate** — the G2 window.
- **Gap:** regular/supervisor could post-start insert/update/delete cost/commission rows via raw API in their own office.

## 3. Phase semantics parity (exact)

TS truth to mirror (already pinned by `PHASE_PARITY_FIXTURES` in `moneyWriteSpec.ts` — 8 fixtures × 5 roles, committed in B2.3.1):

| Aspect | TS semantics | Proposed SQL mirror |
|---|---|---|
| Post-start statuses | `in_operation`, `completed`, `archived` | `r.status in ('in_operation','completed','archived')` |
| Date rule | `start_date <= today` (string compare of YYYY-MM-DD; null start ⇒ not started by date) | `r.start_date <= current_date` (null-safe: `coalesce(r.start_date <= current_date, false)`) |
| Boundary | start today ⇒ started | same (`<=`) |
| Pre-start | everyone may write | `... or private.auth_role() = any(array['admin','master','finance'])` |

Proposed helper (**PLAN ONLY, not created**):

```sql
create or replace function private.auth_can_edit_money(p_reservation_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select private.auth_role() = any (array['admin','master','finance'])
      or not exists (
           select 1 from public.reservation r
            where r.id = p_reservation_id
              and (r.status in ('in_operation','completed','archived')
                   or coalesce(r.start_date <= current_date, false)));
$$;
```

Notes: SECURITY DEFINER only to read the reservation row regardless of caller's row visibility (same pattern as the existing helpers); returns **authorization only**; a reservation_id pointing at a *missing* reservation ⇒ «not started» ⇒ true — acceptable because the office predicate (ANDed) plus FK already exclude cross-tenant/foreign rows. Parity acceptance: at implementation, each of the 8 pinned fixtures is replayed against the helper via read-only `select private.auth_can_edit_money(...)` on rows staged inside BEGIN…ROLLBACK, expecting byte-equal outcomes to `phase.test.ts`.

## 4. Timezone analysis — **parity already proven**

App "today" = `new Date().toISOString().slice(0,10)` = **UTC calendar date** (verified in costActions.ts:27 and reservation page). Staging DB: `TimeZone = UTC`, `current_date = 2026-07-03 = utc_date` (checked live today). **⇒ `current_date` ≡ app-today on staging by construction; no pinning needed.** Safeguard for the future: the B2.3.3 verification will record `current_setting('TimeZone') = 'UTC'` as an acceptance line, and the helper comment will state the assumption; if the project's DB timezone is ever changed, the next audit re-dump fails the snapshot review. No owner decision needed here (D-question dropped).

## 5. Desired policy design (both tables identical)

- **SELECT:** unchanged (`tenant + can_see`).
- **INSERT:** WITH CHECK `tenant + can_see_office(office_id) AND private.auth_can_edit_money(reservation_id)`.
- **UPDATE:** USING = WITH CHECK = same combined predicate.
- **DELETE:** USING = same combined predicate (pre-start delete by any own-office role preserved — Q1; post-start delete only AMF, matching app's `deleteCostLine`/`deleteCommission` behind `assertCanEditMoney`).
- Untouched: 0036 audit triggers, 0037 archived lock (stays the stricter outer guard for UPDATE/DELETE of archived rows even for AMF), 0038, 0039 RPC bodies (they inherit the policies), payment/invoice (B2.3.2 state), all calculation code.

### 5a. reservation_segment — analysis only (Q6) → **EXCLUDE, STOP-and-ask confirmed**

Live columns: money = `segment_sell`, `currency`; **non-money operational = `country`, `label`, `note`, `is_lead`**. `segmentActions.updateSegment` edits structural fields directly even post-start (only the sell-price correction routes through the reason RPC). A table-level phase gate would therefore **block legitimate post-start operational edits by regular/supervisor** (e.g. relabeling a segment, fixing a country). Conclusion per owner rule: reservation_segment stays OUT of B2.3.3; any future inclusion needs either column-level design (trigger comparing OLD/NEW money fields) or an owner-approved business decision — separate slice, separate plan.

## 6. Migration sketch — future `0055_phase_gate_cost_commission.sql` (**PLAN ONLY, not created**)

```sql
-- PLAN ONLY — DO NOT APPLY. Header will carry this exact rollback block:
--   drop function if exists private.auth_can_edit_money(uuid);  -- (after policies below)
--   drop policy if exists reservation_cost_write on public.reservation_cost;      -- new split, if renamed
--   ... recreate the pre-0055 FOR ALL policies verbatim:
--   create policy reservation_cost_write on public.reservation_cost for all
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--   create policy reservation_commission_write on public.reservation_commission for all
--     using (...) with check (...);  -- identical predicate
begin;
-- 1) helper (§3)
-- 2) per table: drop the FOR ALL write policy; create INSERT/UPDATE/DELETE policies
--    with (tenant + can_see_office(office_id) + auth_can_edit_money(reservation_id)),
--    WITH CHECK mirroring USING for INSERT/UPDATE.
commit;
```

No schema/data/grants change; no trigger change; no calculation change; segment untouched; policy count 95 → 99 (−2 FOR ALL, +6 verb policies), helper +1.

## 7. Temporary fixture flip plan (Q9 Variant A — **not executed now**)

**Recommended candidate: `AUDIT-VISUAL-001` (AZ)** — the only fixture with BOTH cost lines (6) and commission rows (2); payments (2) useful as collateral no-change check. Snapshot before flip: `id, code, status='confirmed', start_date='2026-11-08', end_date='2026-11-11', updated_at='2026-07-01 07:54:41.359722+00'` + full row `to_jsonb` capture. **Flip = status → `'in_operation'`** (single field; makes `tourStarted` true regardless of dates; dates untouched). Restore = status → `'confirmed'`; SELECT proof = `to_jsonb(row)` byte-compare before/after + row-count sweep + artifact scan (no B233* rows).

**Improvement over a committed flip — two-tier approach:**
1. **SQL matrix (§8): flip INSIDE each BEGIN…ROLLBACK dry-run** (`update reservation set status='in_operation' where id=…;` then persona checks, then ROLLBACK). The flip never commits ⇒ zero restore burden, zero audit_log rows, zero risk. This covers the entire impersonation matrix.
2. **Browser QA (§9): one short COMMITTED flip + exact restore** (Q9-A as approved) — needed only because the UI reads over separate connections. **Side-effect to accept (D2):** `reservation` carries the 0036 audit trigger, so the committed flip+restore appends **2 audit_log rows** (by-design audit of the QA itself; records status change only, no money values). Alternative if unacceptable: skip post-start browser step, rely on SQL matrix + unit parity.

## 8. SQL impersonation test plan (implementation-time; ALL writes BEGIN/ROLLBACK; flips in-transaction per §7.1)

Personas: admin AZ, master GE, finance GE, supervisor GE, regular GE, regular AZ, regular AM. Tables: reservation_cost, reservation_commission. Phases: pre-start (fixtures as-is: AZ-001/AUDIT-VISUAL-001, GE-001, AM-001) and post-start (in-txn flip of AUDIT-VISUAL-001; for GE persona checks — in-txn flip of GE-001).

| Case (own office unless noted) | pre-start | post-start |
|---|---|---|
| regular/supervisor INSERT/UPDATE/DELETE cost & commission | **PASS** (Q1, unchanged) | **FAIL 42501 / 0 rows** |
| admin/master/finance INSERT/UPDATE/DELETE | PASS | **PASS** |
| any persona, cross-root-office (e.g. regular GE → AZ rows) | FAIL/0 rows (unchanged 0032/0053) | FAIL/0 rows |
| master GE → AM reservation cost (subtree) | PASS | PASS (role branch) |
| correction RPC `correct_reservation_cost` as regular post-start | — | **FAIL** (SECURITY INVOKER inherits policy) |
| correction RPC as finance + reason, post-start | — | **PASS**, audit reason recorded (read-back inside txn, then ROLLBACK) |
| archived row UPDATE by admin | — | **FAIL by 0037 trigger** (unchanged, in-txn archived flip) |
| helper parity | 8 pinned fixtures replayed via `select private.auth_can_edit_money(...)` ≡ `phase.test.ts` outcomes | — |

BEFORE matrix (current policies) captured first; zero leftovers + row-count equality after every call.

## 9. App/browser QA plan (staging only; post-start via §7.2 committed flip + exact restore)

Reservation card `AUDIT-VISUAL-001`: pre-start — admin and regular AZ edit/add a cost line via UI (restored after; recorded); post-start (flipped) — regular AZ sees blocked money edits (existing UI lock) AND server action rejection; admin edits with reason prompt → audit reason recorded → change reverted; commissions same; **reports and reservation P&L byte-identical before/after the whole exercise** (calculation freeze proof); payments/invoice untouched visual check. Master/finance GE — SQL-covered (no staging passwords; unchanged limitation). Then restore per §7 with byte-proof.

## 10. Test updates (same future commit as 0055)

policySpec: cost/commission rows → INSERT/UPDATE/DELETE with combined predicate class (new `can_see_plus_money_phase` classification); counts 95→99; helper added to HELPERS. moneyWriteSpec: B2.3.3 marked implemented for the 2 tables only (segment stays owner-gated caution); target `phase_gated` becomes current. New parity test wiring: the 8 pinned fixtures asserted against the SQL helper during implementation verification (documented in report; unit suite keeps TS-side parity). Untouched assertions re-run green: B2.3.2 split/deny, G4/G5, 0037/0038/0039 out-of-scope pins, calculation freeze. **No weakening.**

## 11. Risk assessment

| Risk | Level | Mitigation |
|---|---|---|
| Breaking pre-start cost entry (daily flow) | **High if predicate wrong** | Q1 pinned; §8 pre-start PASS rows are acceptance-blocking; parity fixtures |
| TS/SQL phase drift | Medium | single source list in moneyWriteSpec; helper replay vs 8 fixtures; status list pinned by tests |
| Timezone | **Closed** | both sides UTC (proven §4); recorded as acceptance line |
| 0037 interaction | Low | trigger fires before/independent of RLS; archived case explicitly in matrix |
| Correction RPC breakage | Low | SECURITY INVOKER inherits; both RPC cases in matrix |
| Calculation freeze | — | no calc file touched; reports/P&L before-after equality gate |
| Rollback | Low | old FOR ALL DDL verbatim in header; drop helper; policySpec snapshot detects partial states |
| Production | None | staging only (Q8) |

## 12. Rollback plan (for the future 0055)

Run header block: drop the 6 new verb policies, recreate the two old FOR ALL policies verbatim, `drop function private.auth_can_edit_money(uuid)`. Verify: pg_policies md5s match the B2.3.2-era snapshot again; §8 BEFORE matrix reproduces; git-revert the spec/test edits so the suite matches the DB; if the §9 committed flip was interrupted mid-QA — restore `AUDIT-VISUAL-001.status='confirmed'` immediately and byte-verify.

## 13. Owner decisions / blockers before implementation (D1–D6)

- **D1.** Подтвердить scope: только reservation_cost + reservation_commission; segment исключён (анализ §5a) — payment/invoice/guide_cash/optional_tour/hold не трогаются.
- **D2.** Флип-фикстура: **AUDIT-VISUAL-001 (AZ)**, флип только `status confirmed→in_operation`, восстановление байт-в-байт. Принять side-effect браузерного шага: **2 audit_log-записи** о флипе/восстановлении (0036-триггер, денежных значений не содержат)? Если нет — пост-стартовый browser-шаг пропускаем, SQL-матрицы достаточно.
- **D3.** Подтвердить SQL-матрицу через **флипы внутри BEGIN…ROLLBACK** (§7.1 — флип не коммитится вообще) как основной метод.
- **D4.** Timezone: подтверждений не требуется (UTC≡UTC доказано) — возражения?
- **D5.** Подтвердить staging-only `apply_migration` 0055 при старте реализации; production отложен.
- **D6.** Подтвердить rollback-стандарт Q10 (старый DDL в шапке + snapshot-тесты + rollback-блок в отчёте + drop helper).

## 14. Acceptance checklist (gate for B2.3.3 implementation PASS)

- [ ] D1–D6 answered; preflight zero drift vs policySpec (cost/commission + helper absence)
- [ ] 0055 staging-only; 99 policies + helper exist; old FOR ALL gone; SELECT untouched; names as planned
- [ ] Helper parity: 8 pinned fixtures ≡ TS outcomes; `TimeZone='UTC'` recorded
- [ ] §8 matrix exact (7 personas × 2 tables × 3 verbs × 2 phases + RPC + archived + subtree rows); all writes rolled back, zero leftovers, row counts unchanged
- [ ] §9 browser QA per D2 decision; fixture restored byte-for-byte; **reports/P&L identical before/after**
- [ ] policySpec/moneyWriteSpec updated deliberately; tests ≥443 green, nothing weakened; 0036/0037/0038/0039 and B2.3.2 state untouched (test-proven)
- [ ] Verification report with rollback block; guard-diff clean; no secrets; nothing committed; HARD STOP before commit

## 15. Final recommendation

B2.3.3 is **ready for implementation once D1–D6 are answered** — parity groundwork is already committed (B2.3.1), timezone parity is proven, the fixture candidate covers both tables, and the in-transaction-flip technique removes almost all data-safety risk from the SQL matrix. Exact first implementation step: preflight re-dump (zero drift) → BEFORE matrix → create+apply 0055 → helper parity replay → AFTER matrix → specs/tests → browser QA per D2 → report → HARD STOP. Migration required: yes (0055, single small file). Must be verified before applying: zero drift, BEFORE matrix captured, fixture snapshot taken.

*Plan complete. No code/migration/policy/data change, no fixture flip, nothing committed. B2.3.4+/B2.4+/D-G not started. Awaiting owner answers D1–D6.*
