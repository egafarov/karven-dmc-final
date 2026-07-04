# P1-B2.3.4.1 — Payment/Invoice/Guide-cash authorization SPEC FREEZE: Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — D1–D5 targets frozen in spec/tests; runtime behavior unchanged.
**Scope discipline:** no migration created/run · no RLS/policy change · **no app-action/behavior change** · no staging writes (Supabase MCP not used at all) · production touched: **No** · dependencies: **No** · **calculation logic touched: No** · invoice numbering (0038) untouched · reservation_segment excluded · nothing committed · B2.3.4.2/B2.3.4.3/B2.4+ not started.

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch / commit | `p0-implementation` @ `05ba54b` (tracked clean before work) |
| Modified files | `karven-app/src/lib/db/moneyWriteSpec.ts` · `moneyWriteSpec.test.ts` — **only** |
| New docs | this report (untracked) |
| policySpec / migrations / app code | untouched (guard-verified) |

## 2. Owner decisions applied (D1–D10)

D1 payment: INSERT = phase-gated (pre-start все в своём офисе, post-start AMF); UPDATE/void = **AMF only всегда** ✔ · D2 invoice: create/draft-update/status/send/paid-state = **AMF only** (client-facing finance document) ✔ · D3 invoice cancel = AMF only ✔ · D4 payment void = AMF only (это UPDATE — покрыт D1-UPDATE) ✔ · D5 guide_cash = **операционные деньги**: INSERT/UPDATE — текущее own-office поведение во всех фазах (координаторы вносят авансы в живой операционке), DELETE = AMF only; 0037 остаётся внешним hard-lock ✔ · D6 последовательность: 4.1 spec → 4.2 app-guards → 4.3 RLS mirror ✔ (закреплена slice-тестом) · D7 RLS отдельным слайсом ✔ · D8 0037 не менялся ✔ · D9 записано для будущих QA ✔ · D10 production deferred ✔.

## 3. Frozen target matrix (encoded in `MONEY_TABLES.target` — NOT enforced)

| Table | INSERT | UPDATE (incl. void/cancel/status) | DELETE |
|---|---|---|---|
| payment | `phase_gated` | `amf_only` | `deny_all` (уже enforced 0054) |
| invoice | `amf_only` | `amf_only` | `deny_all` (0054) |
| guide_cash | `keep_current` | `keep_current` | `amf_only` |
| cost / commission | — implemented 0055 (`phase_gated`, unchanged here) | | |
| optional_tour / hold | `keep_current` (unchanged) | | |
| segment | excluded — STOP-and-ask (unchanged) | | |

Spec changes: new `TargetRule` value **`amf_only`**; `F1_DECIDED_NOT_ENFORCED = true` marker with the D6/D7 sequence documented; payment/invoice/guide_cash `ownerGated → false` (решение принято); guide_cash sensitivity → `operational` (D5); `FUTURE_SLICES` теперь содержит **B2.3.4.1 (implemented, spec-freeze, без миграции by design), B2.3.4.2 (app guards — future, approved=false), B2.3.4.3 (~0056 RLS mirror — future, approved=false)**.

## 4. Tests (per ordered checklist B1–B16)

moneyWriteSpec.test.ts 13→**15** tests: D1/D2+D3/D4/D5 targets pinned exactly (три отдельных `toEqual` на весь target-объект); **"decided but NOT enforced"** — живой снапшот по-прежнему показывает pre-B2.3.4 предикаты (payment/invoice: только INSERT/SELECT/UPDATE с чистым `can_see`, без `auth_role`/`auth_can_edit_money`; guide_cash: прежний FOR ALL `can_see`; app-гейты в спеке не изменены) — тест упадёт, если 4.2/4.3 начнут без обновления спеки; slice-discipline тест: implemented ∈ {B2.3.2, B2.3.3, B2.3.4.1}, у 4.1 «spec/tests freeze», у будущих 4.2/4.3 — «not created» + «app-action guards»/«RLS mirror»; словарь target-правил расширен `amf_only`. Не ослаблено ничего: calculation-freeze, 0036–0039 out-of-scope, segment-caution, optional/hold keep, B2.3.2/B2.3.3 пины, parity-фикстуры — все прежние тесты зелёные без правок семантики.

## 5. Tests / build / lint

`npm test` ✅ **446 passed / 49 files** (было 444; +2). `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 pre-existing warnings).

## 6. Guard paths & confirmations

`git diff` затрагивает **только** 2 moneyWriteSpec-файла: app/**, все actions (payment/invoice/guide_cash/cost/commission/segment), reports, pricing/rates/quote, policySpec, migrations (0036–0039, 0053–0055) — ноль диффа. Никаких вызовов Supabase (ни чтения, ни записи) — staging не тронут вовсе. Runtime-поведение приложения байт-идентично.

## 7. Future implementation sequence (по D6/D7 — НЕ начато)

**B2.3.4.2** — app-action guards + UI disable: `addSupplierPayment`/`voidReservationPayment`/invoice-actions (`create/update/setStatus/cancel/addPayment/voidPayment`)/`deleteGuideCash` получают авторизационные проверки по замороженной матрице; UI-контролы дизейблятся симметрично cost-инпутам. **Первый app-behavior слайс серии — отдельное одобрение владельца.** Rollback = git-revert. · **B2.3.4.3** — RLS-зеркало (~0056): payment INSERT → `can_see + can_edit_money`, payment/invoice UPDATE и guide_cash DELETE → AMF-роль-гейт (мини-helper или inline), guide_cash INSERT/UPDATE не трогаются; rollback-DDL в шапке; SQL-матрица с in-txn флипами; invoice-lifecycle dry-run + numbering-continuity; **reports/P&L equality**. Открытый пункт перед 4.3: проверить nullability `payment.reservation_id` (клиентские платежи через invoice) — заметка из плана §7 остаётся в силе.

## 8. Risk notes

Слом потока минимизирован дизайном D1/D5 (pre-start вставка платежей и весь guide-cash INSERT/UPDATE сохранены за regular); главный поведенческий сдвиг будущих слайсов — **regular/supervisor потеряют** post-start вставку платежей, любые void/cancel/invoice-операции и удаление guide cash; это осознанное решение владельца (D1–D5), зафиксированное тестами до какого-либо кода.

## 9. Acceptance checklist

- [x] D1–D5 закодированы точно и полностью (per-verb `toEqual`); D6/D7 последовательность закреплена; D8 0037 не тронут
- [x] Runtime не изменён: живой снапшот-пин + app-гейты без изменений; no migration / no RLS / no staging access / no production
- [x] Расчёты не тронуты (ни одного файла вне moneyWriteSpec); numbering/0038 out of scope; segment excluded; optional/hold unchanged
- [x] 446/446 tests, build, lint green; ничего не ослаблено; B2.3.2/B2.3.3 пины целы
- [x] Nothing committed; B2.3.4.2/4.3/B2.4+/D-G not started

**Next recommended slice:** B2.3.4.2 (app-action guards + UI disable) — по отдельной команде владельца, как первый app-behavior слайс.

*B2.3.4.1 complete. Nothing committed. Awaiting owner/auditor review.*
