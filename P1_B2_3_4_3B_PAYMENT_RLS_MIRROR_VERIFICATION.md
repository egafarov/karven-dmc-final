# P1-B2.3.4.3b — payment RLS mirror (INSERT phase-gate + UPDATE AMF): Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS**.
**Scope:** production touched: **No** · staging migration applied: **Yes (0057)** · schema changes: **No** · data changes: **No** · permanent staging data changes: **No** (все записи и флипы в BEGIN…ROLLBACK) · dependencies: **No** · **calculation logic touched: No** · invoice / guide_cash / cost / commission политики **не тронуты** · invoice UPDATE mirror остаётся **deferred** (owner D1) · app-код не менялся · nothing committed · B2.3.4.3c/B2.4+ not started.

## 1. Environment, owner decisions & nullability

Branch `p0-implementation` @ `1678efe` (tracked clean before work). Owner-правила применены точно: INSERT — pre-start любой в своём офисе / post-start AMF через `auth_can_edit_money(resolved)`; UPDATE/void — AMF-only всегда (без фазового helper'а); DELETE — остаётся denied (0054, политика не создавалась); **null-safe resolve**: `coalesce(payment.reservation_id, invoice.reservation_id via invoice_id)`, нерезолвируемый INSERT запрещён. **Nullability live:** `reservation_id` nullable по схеме; платежей с NULL reservation_id — 0, с NULL при заполненном invoice_id — 0, оба NULL — 0 (из 2).

## 2. Preflight (zero drift)

Live = policySpec: payment select/insert/update — plain `can_see` (0054-состояние), DELETE отсутствует; helper `auth_can_edit_money` есть (0055); guide_cash — 4 политики (0056-состояние); invoice — 3; total policies 101. BEFORE: payments 2 / invoices 1.

## 3. Migration & post-apply

`karven-app/supabase/migrations/0057_payment_rls_mirror.sql` — одна транзакция: replace `payment_insert` (WITH CHECK = tenant + can_see_office + **resolved IS NOT NULL** + `can_edit_money(resolved)`) и `payment_update` (USING=WITH CHECK = tenant + can_see_office + AMF-роль). SELECT нетронут; DELETE-политика не создана. Rollback-DDL в шапке. Post-apply: предикаты байт-verified в pg_policies; **DELETE-политик 0**; total policies **101** (replace-in-place); invoice 3 / guide_cash 4 / cost+commission 8 — без изменений; rows 2/1.

## 4. SQL dry-runs (все в BEGIN…ROLLBACK; post-start — только in-txn флипы)

| Case | Expected | Result |
|---|---|---|
| regular AZ pre-start: INSERT direct-reservation | PASS | ✅ 1 |
| regular AZ pre-start: INSERT **via invoice** (reservation_id NULL, invoice_id set) | PASS — клиентский поток не сломан | ✅ 1 |
| regular AZ: UPDATE/void / DELETE | 0 / 0 | ✅ 0/0 |
| regular AZ: INSERT оба NULL (нерезолвируемый) | FAIL | ✅ 42501 |
| regular AZ post-start (флип): INSERT | FAIL | ✅ 42501 |
| admin AZ post-start (флип): INSERT + void | PASS | ✅ 1/1 |
| finance GE post-start (флип GE-001): INSERT own-office | PASS | ✅ 1 |
| master GE: cross-root AZ void | 0 rows | ✅ 0 |
| regular GE / regular AM: cross-office void | 0 / 0 | ✅ 0/0 |
| regular GE: cross-office INSERT (чужой office_id) | FAIL | ✅ 42501 |
| DELETE (все роли) | denied — политики нет | ✅ (0054 state pinned) |

**Rollback proof:** payments 2 / voided 0 / invoices 1; фикстуры байт-исходные (`confirmed` + прежние даты); артефактов нет. **syncInvoicePaidStatus / invoice UPDATE в срезе не затронуты** — invoice-политики без изменений (см. §3), derived-поток остаётся рабочим (regular pre-start INSERT via invoice прошёл на уровне payment).

## 5. Specs / tests update

policySpec: `Q_PAYMENT_INSERT` (verbatim, включая resolve-подзапрос), payment rows → INSERT `money_phase` / UPDATE `can_see_amf`; тест payment/invoice переписан: **invoice residual-пин** (UPDATE обязан оставаться broad без auth_role до отдельного derived-status дизайна) + payment-пины (COALESCE-resolve, IS NOT NULL, AMF-роли в UPDATE). moneyWriteSpec: payment `currentDbWrite: can_see_amf`, слайс **B2.3.4.3b implemented (0057 staging, tables=[payment])**; 4.3c invoice-INSERT — future «not created» + пин «not contain UPDATE»; guide_cash 0056 и cost/commission 0055 пины целы; drift-guard ветка delete-denied обновлена (invoice сохраняет no-auth_role чек). Ничего не ослаблено.

## 6. Tests / build / lint

`npm test` ✅ **456 passed / 50 files** (состав тестов обновлён эквивалентно, без изменения счётчика). `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 прежних warnings).

## 7. Browser smoke (read-only, control-state; без флипов)

regular AZ: payment-add контрол виден на pre-start резервации; void скрыт; invoice-контролы скрыты; guide-cash delete disabled; страницы (invoice/reservation/reports) рендерятся. Note: dev-сервер оказался остановлен (CONNECTION_REFUSED) — перезапущен в DC-сессии, первый прогон упал на холодной компиляции, повтор PASS (артефакт окружения, не приложение).

## 8. Rollback

- **What:** ROLLBACK BLOCK из шапки 0057 — восстановить plain-can_see предикаты `payment_insert`/`payment_update` (DDL verbatim); DELETE-политики не было и не будет.
- **Verify:** старые md5 в pg_policies; rolled-back post-start regular INSERT снова PASS; git-revert 4 spec/test-файлов.
- **When:** если легитимная запись платежей (в т.ч. клиентских через инвойс) регрессирует.

## 9. Known limitations

1. Invoice UPDATE mirror остаётся deferred (owner D1, syncInvoicePaidStatus) — residual-гап закреплён тестом; 4.3c (invoice INSERT mirror) не начат.
2. Resolve-подзапрос читает invoice под RLS вызывающего — для чужого/невидимого инвойса resolve даёт NULL ⇒ deny (желаемое поведение, зафиксировано дизайном).

## 10. Files changed & git summary

```
?? karven-app/supabase/migrations/0057_payment_rls_mirror.sql   (new)
 M karven-app/src/lib/db/policySpec.ts / policySpec.test.ts
 M karven-app/src/lib/db/moneyWriteSpec.ts / moneyWriteSpec.test.ts
?? P1_B2_3_4_3B_PAYMENT_RLS_MIRROR_VERIFICATION.md              (untracked)
 Guard paths: app actions/UI, pricing/rates/quote/cost/totals/reports, 0036–0039, 0053–0056, invoice/guide_cash/cost/commission policies — zero diff.
```

## 11. Acceptance checklist

- [x] Preflight zero drift + nullability inventory; scope ровно payment INSERT/UPDATE (SELECT нетронут, DELETE не создан)
- [x] Staging-only apply; предикаты байт-verified; политики invoice/guide_cash/cost/commission без изменений
- [x] Матрица точная: pre-start regular INSERT (direct + via-invoice) PASS; post-start regular FAIL; AMF PASS; void regular 0 / AMF PASS; unresolvable и cross-office FAIL; всё откачено, ноль артефактов, counts unchanged
- [x] Specs обновлены осознанно (invoice-residual-пин сохранён и усилен); 456/456, build, lint green; без ослаблений
- [x] Расчёты/суммы/paid-balance/0038 не тронуты; app-код не менялся
- [x] Rollback-блок в шапке + рецепт; no secrets; nothing committed; 4.3c/B2.4+/D-G not started

*B2.3.4.3b complete. Nothing committed. Awaiting owner/auditor review.*
