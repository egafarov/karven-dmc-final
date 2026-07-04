# P1-B2.3 — Money-Write RLS Hardening: PLAN (plan only — nothing implemented)

**Date:** 2 July 2026 · Branch `p0-implementation` @ `e847c3f` (tracked clean) · Staging read-only inspected (live = committed policySpec, zero drift on the 8 money tables) · Production untouched.
**PERMANENT HARD RULE honored:** this plan changes **authorization only** (who may write). It does not and will not touch how anything is calculated — pricing engine, tiers, markup, FX, FOC, child pricing, cost aggregation, totals, invoices, payments, commissions, guide cash, reports all keep their exact logic and outputs. Any slice below that could even *look* like it alters a calculation path is flagged for explicit owner sign-off first.

## 1. Executive summary

**What B2.3 fixes (G2):** the 8 money tables' WRITE policies are office-scoped but have **no DB role/phase gate** — a regular user with a raw API client could insert/update/delete payments, invoices, costs, commissions and guide cash in their own office at any time, bypassing the app's `canEditMoney` guard.

**Why high-risk:** these tables carry the company's money records; a wrong predicate can block legitimate daily work (costs are entered by ANY staff pre-start — by design) or silently allow tampering. The app rule is **time-based** («до старта тура — все; после — только admin/master/finance + причина в аудит»), and RLS has no native notion of "tour started" — it must join the reservation, duplicating `phase.ts` semantics in SQL. **Blind duplication is exactly what the owner forbade**; any SQL mirror must be proven equivalent by parity tests and separately approved.

**Migration likely needed?** Yes — but split into small slices, and the first *policy* slice (deny DELETE on payment/invoice) is tiny and matches both current app behavior and the owner's standing rule «voided payments are never deleted». Production deferred (unchanged rule).

## 2. Current policy inventory (live re-dump today = policySpec, zero drift)

All 8 tables: **direct `office_id`**, SELECT = `tenant + auth_can_see_office`, WRITE = one `FOR ALL` policy, `WITH CHECK = USING`, **no role gate anywhere**. `reservation_segment` uses the hybrid predicate (subtree ∨ segments of own-office reservation) for both. Supporting DB machinery already in place: 0036 audit triggers on money tables; **0037 archived hard-lock trigger** (blocks UPDATE/DELETE of financial rows of archived reservations for *everyone*); 0038 invoice numbering (deny-all counter + trigger) and `cancel_invoice` RPC (**SECURITY INVOKER** → inherits RLS); 0039 correction RPCs (SECURITY INVOKER, require reason, write audit_log.reason).

| Table | Sensitivity | Note |
|---|---|---|
| payment | **finance** | supplier + client payments; app voids, never deletes |
| invoice | **finance/client-facing** | numbering trigger; cancel-with-reason RPC; draft-only edits |
| reservation_cost | finance | cost sheet lines |
| reservation_commission | finance | partner commissions |
| guide_cash | finance/operational | guide advances |
| optional_tour | operational + price fields | |
| reservation_hold | operational (release dates) | money-adjacent only |
| reservation_segment | operational + selling price | hybrid office predicate — do not disturb (multi-office tours) |

## 3. Current app-layer write rules (verified in code today)

| Action family | Server guard | Pre-start | Post-start | Archived |
|---|---|---|---|---|
| reservation_cost add/update/delete, commission add/update/delete, segment money fields | `assertCanEditMoney` in costActions/segmentActions | **any role** (own office) | **admin/master/finance only** + mandatory reason → SECURITY INVOKER correction RPC → audit_log.reason | 0037 trigger blocks UPDATE/DELETE for everyone; adjustments-only |
| supplier payment add / void (`paymentActions.ts`) | **none** (actionContext only) | any role | any role (!) | 0037 covers payment rows |
| invoice create/update(draft-only)/status/cancel/addPayment/voidPayment (`invoices/actions.ts`) | **none**; state machine draft→sent→paid; cancel only via reason-RPC; **no delete path** | any role | any role (!) | 0037 |
| guide_cash add/update/delete (`guideCashActions.ts`) | **none** | any role | any role (!) | 0037 |
| optional_tour / hold actions | operational actions, no role gate | any role | any role | — |

**New finding for the owner (F1):** the app's `canEditMoney` phase rule is enforced server-side **only** for costs/commissions/segments. Payments, invoices and guide_cash have *no server-side phase/role gate* — the UI hides buttons, but the server actions would execute for any role at any phase. This is an app-layer inconsistency discovered during inspection — flagged per the standing "re-confirm contradictions" rule; fixing it (Q4/Q5) is an authorization change, not a calculation change.

## 4. Gap analysis

| Table / verb | DB allows now | App allows now | Desired defense-in-depth | Risk if unchanged | Risk if over-tightened |
|---|---|---|---|---|---|
| payment DELETE | any role, own office | **never** (void-only) | **deny for all** (admin incl. — service_role unaffected) | tampering: delete a payment silently | none found — app has no delete path |
| invoice DELETE | any role | **never** (cancel-only, numbering continuity) | **deny for all** | delete a numbered invoice → numbering gap | none found |
| cost/commission/segment UPDATE/DELETE | any role any phase | any role pre-start; AMF+reason post-start | phase-aware SQL mirror of `canEditMoney` (Option D, slice B2.3.3) | regular can tamper post-start via API | SQL/TS drift breaks legit pre-start edits — needs parity tests |
| cost/commission INSERT | any role | any role pre-start; AMF post-start (adjustments) | same phase helper (INSERT included) | post-start fake lines by regular | blocking regular pre-start = broken daily flow |
| payment/guide_cash/invoice INSERT+UPDATE | any role | any role, any phase (F1) | **owner decision** — mirror F1 fix or keep | tampering window | if gated at DB before the app is gated, UI flows of regular users could break |
| optional_tour / hold writes | any role | any role | keep as-is (operational), document | low | needless breakage |

## 5. Strategy options

| Option | Content | Verdict |
|---|---|---|
| **A** document-only | keep app-layer, add tests | ❌ leaves G2 fully open |
| **B** coarse AMF-only writes | all money writes admin/master/finance | ❌ **breaks core daily flow** — regular staff enter costs/payments pre-start by design |
| **C** INSERT broad, UPDATE/DELETE strict AMF | keeps entry, blocks edits | ❌ still breaks regular's legit pre-start edit/delete of own cost lines |
| **D** phase-aware SQL helper mirroring `canEditMoney` | precise; correction RPCs inherit it automatically (SECURITY INVOKER) | ✅ for cost/commission/segment — **with mandatory TS↔SQL parity tests**; timezone/status semantics must match `phase.ts` exactly |
| **E** table-by-table | different rule per table per its real flow | ✅ **recommended frame**: E composed of «deny-DELETE» (payment/invoice), D (cost/commission/segment), owner-gated F1 mirror (payment/invoice/guide_cash INSERT/UPDATE), keep (optional_tour/hold) |

**Recommended: Option E** in the slice order below — start with the only change that has *zero* legitimate-flow overlap.

## 6. Proposed B2.3 slices (each: plan-approved → implement → SQL matrix → QA → report → HARD STOP → commit)

- **B2.3.1 — Design freeze + tests, no migration.** Pin the target write matrix in policySpec-style tests; build the TS↔SQL parity test harness for `tourStarted` (same fixtures as `phase.test.ts` run against the SQL helper via staging read-only `select private.auth_can_edit_money_preview(...)`-style dry calls at implementation time only). Rollback: n/a.
- **B2.3.2 — Deny DELETE on payment + invoice** (migration ~0054): split each `FOR ALL` policy into `FOR INSERT` + `FOR UPDATE` (same predicate as today) and **create no DELETE policy** (default-deny). App unaffected (no delete paths); voids/cancels are UPDATEs. Rollback: recreate the original FOR ALL policy (DDL embedded). Risk: minimal; blast radius 2 tables.
- **B2.3.3 — Phase-aware gate for reservation_cost / reservation_commission (+ segment money-writes)** (migration ~0055): new helper `private.auth_can_edit_money(p_reservation_id uuid)` = `role IN (admin,master,finance) OR NOT tour_started(reservation)`, where tour_started = `status in ('in_operation','completed','archived') or start_date <= current_date` — **byte-semantics of phase.ts**, plus documented timezone note (app "today" = server date; SQL `current_date` = DB timezone; acceptance requires proving both agree on staging or pinning an explicit timezone). Apply to INSERT/UPDATE/DELETE via WITH CHECK/USING alongside the existing office predicate. 0037 archived-lock stays as the stricter outer guard. Rollback: drop new policies, restore FOR ALL, drop helper.
- **B2.3.4 — F1 closure for payment / invoice / guide_cash (owner-gated Q4/Q5):** either (a) app-layer `assertCanEditMoney` added to payment/guide-cash/invoice actions (authorization-only app change — separate explicit approval since it changes who can click what), then (b) matching DB phase gate as in B2.3.3. Not started until the owner decides the intended business rule.
- **B2.3.5 — optional_tour / reservation_hold:** recommend **defer/keep** (operational; segment hybrid untouched). Documented decision only.
- **B2.3.6 — Full SQL + browser matrix** closing B2.3 (personas × verbs × phase fixtures).

## 7. Desired policy design proposal (target end-state; NOT written yet)

| Table | SELECT | INSERT | UPDATE | DELETE | Helper |
|---|---|---|---|---|---|
| payment | keep `can_see` | office-pred (Q4 may add phase/role) | office-pred (voids are updates) | **none → deny** | — (B2.3.2) |
| invoice | keep | office-pred | office-pred (draft rule stays app+state machine) | **none → deny** | — (B2.3.2) |
| reservation_cost | keep | office ∧ `can_edit_money(res)` | same | same | new (B2.3.3) |
| reservation_commission | keep | same | same | same | new |
| reservation_segment | keep hybrid | hybrid ∧ money-phase? — **careful**: segments carry structure + price; proposal: keep hybrid, add phase gate only if segmentActions analysis confirms no operational post-start edits by regular (verify at B2.3.3) | | | new |
| guide_cash | keep | Q5 decision | Q5 | Q5 (app currently deletes — cannot deny without Q5) | — |
| optional_tour / hold | keep | unchanged | unchanged | unchanged | — |

WITH CHECK always mirrors USING. Admin bypass lives in role check; **service_role unaffected** (unused for money paths anyway). No calculation function/trigger is touched anywhere.

## 8. SQL impersonation test plan (implementation-time; all writes BEGIN/ROLLBACK only)

Personas: admin AZ, master GE, finance GE, supervisor GE, regular GE, regular AZ, regular AM (существующие). Fixtures needed: one **pre-start** and one **post-start** reservation per office AZ/GE (post-start = status `in_operation` or past start_date; use existing R-260702-* fixtures where possible — phase flip via status would mutate staging data, so prefer selecting naturally-dated fixtures or a temporary fixture created and recorded, not deleted, per standing rules — to be decided at implementation, Q9).

Per table × verb × persona grid (examples): regular AZ INSERT cost on pre-start AZ reservation → PASS; regular AZ UPDATE cost on post-start AZ reservation → FAIL (after B2.3.3); finance GE UPDATE cost post-start GE → PASS; regular GE DELETE payment (any) → FAIL (after B2.3.2); admin DELETE payment → FAIL (deny-all DELETE); master GE UPDATE payment GE (void) → PASS; cross-office writes → FAIL (unchanged 0032/0053 logic); correction RPC as regular post-start → FAIL, as finance + reason → PASS with audit_log.reason recorded (read-only check). BEFORE matrices captured first, exactly as in B2.2.

## 9. Browser QA plan (staging only, after each migration slice)

Reservation card as admin / regular AZ (+ regular AM empty-office control): cost line add/edit/delete pre-start; post-start reservation — regular sees blocked edits (existing UI) and API-level block (verify via action error, not raw API); payments add + void; invoice issue → draft edit → send → record payment → void payment → cancel-with-reason; guide cash add/edit; commissions; **reports and reservation P&L totals byte-identical before/after** (calculation freeze proof); quotations untouched. Master/finance behavior — SQL matrix (browser optional if owner approves a temp staging password reset).

## 10. Risk assessment

| Risk | Level | Mitigation |
|---|---|---|
| Breaking legit pre-start money entry (core daily flow) | **High if careless** | slice order (deny-DELETE first), phase helper parity tests, BEFORE/AFTER matrices |
| SQL ≠ TS phase semantics (timezone, status list drift) | Medium | parity test harness (B2.3.1), pinned status list, timezone check on staging, structural tests fail on drift |
| Calculation change (forbidden) | — | **no calculation code/trigger touched**; reports/P&L before-after equality is an acceptance gate |
| Invoice numbering/trigger interference | Low | 0038 trigger untouched; deny-DELETE actually protects numbering continuity |
| Correction RPC breakage | Low | SECURITY INVOKER → inherits new policies; matrix includes RPC cases |
| Voiding payments blocked by mistake | Low | voids are UPDATEs — explicitly tested |
| Rollback | Low | old FOR ALL DDL embedded per slice; policySpec snapshot = drift detector |
| Production | None | staging-only; deferred |

## 11. Owner decisions required (Q1–Q10)

- **Q1 (pre-start writes):** подтвердить: regular/supervisor сохраняют ПОЛНОЕ право денежных записей (insert/update/delete cost/commission) в своём офисе **до старта тура** — как в приложении сейчас. (Рекомендую: да.)
- **Q2 (фаза в БД):** кодировать ли pre/post-start в RLS через SQL-зеркало `canEditMoney` (Option D, слайс B2.3.3) с обязательными parity-тестами, или фаза остаётся только app-layer (тогда G2 закрывается лишь частично)? (Рекомендую: да, но только для cost/commission/segment и только после parity-доказательства.)
- **Q3 (DELETE строже INSERT/UPDATE):** одобрить **deny DELETE для payment и invoice для всех ролей** (совпадает с приложением и вашим правилом «voided never deleted»)? (Рекомендую: да — первый слайс.)
- **Q4 (F1, payments/invoices):** сервер сейчас НЕ ограничивает платежи/инвойсы по фазе/роли (гейтит только UI). Какое правило верное: (a) как cost — все до старта, AMF после; (b) всегда любой роли (текущее поведение); (c) только AMF всегда? От ответа зависит и app-фикс, и DB-гейт B2.3.4.
- **Q5 (guide_cash):** finance-sensitive (гейтить как cost) или operational (оставить всем в своём офисе)? В приложении сейчас гейта нет, включая delete.
- **Q6 (optional_tour/hold/segment):** optional_tour и hold оставить без изменений (рекомендую); segment — включать ли его денежные поля в фазовый гейт B2.3.3?
- **Q7 (сплит миграций):** подтвердить отдельные малые миграции по слайсам (0054 deny-DELETE; 0055 phase-gate; далее по решению Q4/Q5). (Рекомендую: да.)
- **Q8:** production остаётся отложенным — подтвердить.
- **Q9 (фикстуры):** для матрицы нужен post-start кейс: использовать существующие резервации с прошедшими датами / создать новую записанную фикстуру (не удаляется) / временный флип статуса с восстановлением и SELECT-доказательством? Укажите допустимый способ.
- **Q10 (rollback):** прежний стандарт — старый DDL в шапке миграции + snapshot-тесты + явный rollback-блок в отчёте — подтвердить.

## 12. Acceptance checklist (gate for each B2.3 implementation slice)

- [ ] Q1–Q10 answered; slice scope pinned (tables/verbs/policies enumerated)
- [ ] Preflight zero drift vs policySpec; BEFORE matrix captured
- [ ] Migration staging-only; old DDL embedded; policy count & names verified after
- [ ] AFTER matrix exact (personas × verbs × phase); all write tests BEGIN/ROLLBACK, zero leftovers; row counts unchanged
- [ ] TS↔SQL parity tests green (for B2.3.3); 0037/0038/0039 untouched (structural + guard-diff)
- [ ] **Reports / reservation P&L outputs identical before/after (calculation freeze)**
- [ ] npm test/build/lint green, no weakened assertions; policySpec updated deliberately
- [ ] Browser QA per §9; verification report with rollback block; guard-diff clean; no secrets; HARD STOP before commit

## 13. Final recommendation

B2.3 becomes implementable **after Q1–Q10**. Safest first slice: **B2.3.1 (design freeze + parity harness, no migration)**, immediately followed by **B2.3.2 (deny DELETE on payment/invoice)** — the only hardening with zero overlap with legitimate flows and direct alignment with the owner's standing no-delete rule. B2.3.3 (phase mirror) proceeds only with Q2 approved and parity proven; B2.3.4 waits for the F1 business decision (Q4/Q5). Migration required: yes (0054+, small, staged). Before any implementation: verify staging DB timezone vs app "today" semantics, and capture pre/post-start fixture inventory (Q9).

*Plan complete. No code/migrations/policies/data touched, nothing committed. B2.4+ not started. Awaiting owner answers Q1–Q10.*
