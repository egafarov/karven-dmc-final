# P1-B2.3.4.3c — invoice INSERT RLS mirror (AMF-only): Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — последний RLS-слайс серии B2.3.4 завершён.
**Scope:** production touched: **No** · staging migration applied: **Yes (0058)** · schema changes: **No** · data changes: **No** · permanent staging data changes: **No** (все записи в BEGIN…ROLLBACK) · dependencies: **No** · **calculation logic touched: No** · **invoice UPDATE политика НЕ менялась** (deferred, owner D1) · invoice DELETE остаётся denied (0054) · payment (0057) / guide_cash (0056) / cost-commission (0055) **не тронуты** · 0038 numbering **не тронут** · app-код не менялся · nothing committed · B2.4+ not started.

## 1. Environment & owner decisions

Branch `p0-implementation` @ `946bb61` (tracked clean before work). Применено точно: invoice INSERT = AMF-only (клиентский финансовый документ); UPDATE — **сознательно broad** (`can_see`) из-за `syncInvoicePaidStatus` (derived-обновление идёт под RLS плательщика, включая легитимный pre-start клиентский платёж regular'а); DELETE-политика не создавалась; SELECT нетронут.

## 2. Preflight (zero drift)

Live = policySpec: invoice select/insert/update — plain `can_see`, DELETE отсутствует; payment 0057-предикаты на месте; guide_cash 0056 (4 политики); numbering-функции (2) целы, `invoice_counter` пуст; total policies 101. BEFORE: invoices 1 / payments 2.

## 3. Migration & post-apply

`karven-app/supabase/migrations/0058_invoice_insert_amf.sql` — одна транзакция: replace **только** `invoice_insert` (WITH CHECK = tenant + can_see_office + AMF-роль); UPDATE/SELECT не тронуты, DELETE не создан. Rollback-DDL в шапке; в шапке же явно задокументировано deferred-решение по UPDATE. Post-apply: предикаты байт-verified; total policies **101** (replace-in-place); invoice-триггеры 3 (0038 цел); payment/guide_cash/cost-commission без изменений; counter пуст.

## 4. SQL dry-runs (все в BEGIN…ROLLBACK)

| Case | Expected | Result |
|---|---|---|
| regular AZ: INSERT invoice own-office | **FAIL** | ✅ 42501 |
| finance GE: INSERT own-office (GE-001) | PASS + 0038 fires | ✅ 1, **триггер выдал INV-00001 внутри отката**; counter continuity — после отката пуст |
| finance GE: INSERT для AZ-резервации (cross-root) | FAIL | ✅ 42501 |
| regular AZ: derived-style UPDATE (`set status=status`) | **PASS — задокументированный deferred-гап**, sync-поток жив | ✅ 1 (by design, not a failure) |
| invoice DELETE (все роли) | denied — политики нет | ✅ (0054 state, verified post-apply) |
| **Регресс 0057:** regular AZ pre-start payment INSERT via invoice | PASS | ✅ 1 |
| **Регресс 0056:** regular AZ guide_cash DELETE | 0 rows | ✅ 0 |

**Rollback proof:** invoices 1 / payments 2 / guide_cash 1; leftover `INV-00001` — 0; `invoice_counter` — 0 строк; артефактов нет; фикстуры не менялись (флипы в этом срезе не требовались).

## 5. Specs / tests update

policySpec: invoice INSERT → `Q_SEE_AMF` (класс `can_see_amf`); UPDATE остаётся `can_see`; тест переписан: INSERT — AMF-роли закреплены пофамильно, **UPDATE residual-пин сохранён и обязателен** («not contain auth_role» — до отдельного derived-status дизайна). moneyWriteSpec: слайс **B2.3.4.3c implemented (0058 staging, tables=[invoice], INSERT-only)**; «APP-enforced» тест: invoice INSERT can_see_amf + UPDATE broad-пин; slice-discipline: implemented = {B2.3.2, B2.3.3, 4.1, 4.2, 4.3a, 4.3b, 4.3c} — **future-слайсов в серии B2.3 не осталось**. payment 0057 / guide_cash 0056 / cost-commission 0055 пины целы. Ничего не ослаблено.

## 6. Tests / build / lint

`npm test` ✅ **456 passed / 50 files**. `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 прежних warnings).

## 7. Browser smoke (read-only, control-state; без флипов)

regular AZ: invoice-контролы (Mark/Cancel/void) скрыты, record-payment доступен pre-start, guide-cash delete disabled; admin: Mark×2/Cancel/void видны, gc-delete enabled; страницы invoice/reservation/reports рендерятся; тоталы отображаются как прежде. Никаких записей.

## 8. Rollback

- **What:** ROLLBACK BLOCK из шапки 0058 — восстановить plain-can_see WITH CHECK у `invoice_insert` (DDL verbatim); UPDATE и отсутствие DELETE не менялись ни туда, ни обратно.
- **Verify:** старый md5 INSERT-предиката в pg_policies; rolled-back own-office regular INSERT снова PASS; git-revert 4 spec/test-файлов.

## 9. Known limitations / состояние серии B2.3 после этого среза

1. **Invoice UPDATE mirror — permanently deferred** до отдельного owner-approved derived-status дизайна (все известные альтернативы требуют дублировать расчёт totals/paid в SQL — запрещено calculation freeze). Защита invoice-UPDATE-операций: app-guard'ы 4.2 (AMF) + state machine + draft-lock + cancel-reason-RPC + deny-DELETE + audit.
2. 0037 archived-lock не покрывает guide_cash (записано в 4.3a; отдельное будущее решение).
3. Серия **B2.3 полностью закрыта**: G2-окно закрыто на всех денежных таблицах (cost/commission — фазовые verb-политики; payment — фазовый INSERT + AMF UPDATE + deny DELETE; invoice — AMF INSERT + deny DELETE + документированный UPDATE-гап; guide_cash — AMF DELETE; optional_tour/hold — keep по D5/Q6; segment — исключён с STOP-and-ask).

## 10. Files changed & git summary

```
?? karven-app/supabase/migrations/0058_invoice_insert_amf.sql   (new)
 M karven-app/src/lib/db/policySpec.ts / policySpec.test.ts
 M karven-app/src/lib/db/moneyWriteSpec.ts / moneyWriteSpec.test.ts
?? P1_B2_3_4_3C_INVOICE_INSERT_RLS_MIRROR_VERIFICATION.md       (untracked)
 Guard paths: app actions/UI, pricing/rates/quote/cost/totals/reports, 0036–0039, 0053–0057, payment/guide_cash/cost-commission policies — zero diff.
```

## 11. Acceptance checklist

- [x] Preflight zero drift; scope ровно invoice INSERT (1 policy replace); UPDATE/SELECT/absent-DELETE нетронуты
- [x] Staging-only apply; regular INSERT 42501; AMF INSERT PASS + 0038 numbering жив (INV-00001 в откате, counter continuity); cross-office 42501
- [x] Derived-сценарий подтверждён: regular UPDATE (sync-путь) остаётся PASS — задокументированный deferred-гап, пин в тестах
- [x] Регрессы 0056/0057 зелёные; ноль постоянных изменений (counts/artifacts/counter verified)
- [x] Specs обновлены осознанно; 456/456, build, lint green; без ослаблений; расчёты/0038 не тронуты; app-код не менялся
- [x] Rollback-блок + рецепт; no secrets; nothing committed; B2.4+/D-G not started

*B2.3.4.3c complete — серия B2.3 закрыта. Nothing committed. Awaiting owner/auditor review.*
