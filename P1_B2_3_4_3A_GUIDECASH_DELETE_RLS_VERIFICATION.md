# P1-B2.3.4.3a — guide_cash DELETE RLS mirror (AMF-only): Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS**.
**Scope:** production touched: **No** · staging migration applied: **Yes (0056)** · schema changes: **No** · data changes: **No** · permanent staging data changes: **No** (все dry-runs в BEGIN…ROLLBACK) · dependencies: **No** · **calculation logic touched: No** · payment/invoice политики **не тронуты** · app-код **не менялся** · nothing committed · B2.3.4.3b/c / B2.4+ not started.

## 1. Environment & owner decisions

Branch `p0-implementation` @ `7fa828c` (tracked clean before work). D1 (invoice UPDATE mirror deferred — sync-анализ) записан и закреплён тестом · D2/D3 — payment/invoice не тронуты (future 4.3b/4.3c) · **D4/D5 — scope ровно guide_cash: INSERT/UPDATE прежнее own-office поведение, DELETE = AMF; отдельная малая миграция** · D6 production deferred · D7 браузер — только control-state, записи только SQL-dry-runs · D8/D9 расчёты не тронуты · D10 rollback-блок в шапке 0056 + этот раздел §8.

## 2. Preflight (zero drift)

Live = policySpec: `guide_cash_select` (can_see) + `guide_cash_write` FOR ALL (can_see, WITH CHECK=USING), role-gate отсутствует; триггер на guide_cash один — `audit_guide_cash` (0036); payment/invoice = 6 политик B2.3.2-состояния; BEFORE: guide_cash rows **1** (AZ / AUDIT-VISUAL-001 / advance 300, id `56c6…`), payments 2, invoices 1, total policies 99.

## 3. Migration & post-apply

`karven-app/supabase/migrations/0056_guide_cash_delete_amf.sql` — одна транзакция: drop FOR ALL → `guide_cash_insert` (WITH CHECK = старый предикат), `guide_cash_update` (USING=WITH CHECK = старый предикат), `guide_cash_delete` (USING = старый предикат **AND** `auth_role() = any(array['admin','master','finance'])`). SELECT нетронут. Rollback-DDL в шапке. Post-apply: 4 политики, предикаты побайтово verified; total policies 99→**101**; payment/invoice 6 и cost/commission 8 — без изменений; триггер 1 (audit) без изменений; row counts 1/2/1.

## 4. SQL dry-runs (все в BEGIN…ROLLBACK)

| Persona | Case | Expected | Result |
|---|---|---|---|
| regular AZ | INSERT own / UPDATE own / **DELETE own** | 1 / 1 / **0 (denied)** | ✅ 1/1/0 |
| admin AZ | DELETE existing AZ row | 1, rollback | ✅ 1 |
| finance GE | own-office insert→delete | 1, rollback | ✅ 1 |
| master GE | AM-subtree insert→delete / cross-root AZ delete | 1 / 0 | ✅ 1/0 |
| regular GE | cross-office AZ upd/del | 0/0 | ✅ 0/0 |
| regular AM | cross-office AZ upd/del | 0/0 | ✅ 0/0 |

**Rollback proof:** guide_cash rows 1, артефакты (`B2343A%`) 0, исходная строка байт-нетронута (note «Float: entrances, tips, water»), payments 2 / invoices 1.

**Archived-кейс:** неприменим — на guide_cash **нет** 0037-триггера (только audit 0036); это существующее состояние БД, срезом не менялось и не входит в scope (задокументировано как known note; если владелец захочет распространить 0037 на guide_cash — отдельное решение).

## 5. Specs / tests update

policySpec: guide_cash → 4 verb-политики (`Q_SEE_AMF` builder), новый класс `can_see_amf` (классификатор), `G2_MONEY_WRITE_NO_ROLE_GATE` → [optional_tour, reservation_hold], новый `G2_GC_DELETE_AMF_TABLES`; counts 99→101; CORE-строка guide_cash → отдельные ассерты. Тесты: новая проверка guide_cash (форма verb-политик; INSERT/UPDATE class can_see — D5 unchanged; DELETE class can_see_amf с ролями admin/master/finance и без supervisor). moneyWriteSpec: слайс **B2.3.4.3a implemented (0056 staging, tables=[guide_cash])**; 4.3b payment / 4.3c invoice-INSERT — future «not created»; **invoice UPDATE mirror deferred — пин тестом** (`migration 4.3c not contain "UPDATE"`); «APP-enforced» тест обновлён: gc DELETE mirror done, payment/invoice DB — прежнее B2.3.2-состояние. Ничего не ослаблено; B2.3.2/B2.3.3/0038/segment/optional/hold пины целы. Один промежуточный fail — устаревшая CORE-строка guide_cash, обновлена осознанно.

## 6. Tests / build / lint

`npm test` ✅ **456 passed / 50 files** (было 455; policySpec 41→42). `npm run build` ✅ compiled successfully. `npm run lint` ✅ 0 errors (39 прежних warnings).

## 7. Browser smoke (read-only, control-state; без записей/флипов — D7)

regular AZ: карта резервации и инвойс рендерятся; guide-cash ✕ **disabled**; add/update контролы guide cash доступны как прежде; invoice-контролы скрыты (регресс 4.2 держится); reports/страницы грузятся. Admin-состояния проверены в 4.2 (не менялись). Первый прогон упал на LOGIN (transient hot-reload dev-сервера), повтор — PASS.

## 8. Rollback

- **What:** ROLLBACK BLOCK из шапки 0056 — drop insert/update/delete политики, восстановить `guide_cash_write` FOR ALL со старым предикатом (DDL verbatim).
- **Verify:** pg_policies снова {select, write(ALL)} со старым md5; rolled-back own-office DELETE от regular снова даёт 1 строку; git-revert 4 spec/test-файлов.
- **When:** если ломается легитимное удаление AMF или операционный insert/update.

## 9. Known limitations

1. 0037 archived-lock не покрывает guide_cash (существующее состояние, вне scope) — записано для возможного будущего решения владельца.
2. payment/invoice RLS-зеркала (4.3b/4.3c) не начаты; invoice UPDATE mirror deferred (D1, sync-анализ) — residual-гап закреплён тестом.

## 10. Files changed & git summary

```
?? karven-app/supabase/migrations/0056_guide_cash_delete_amf.sql   (new)
 M karven-app/src/lib/db/policySpec.ts / policySpec.test.ts
 M karven-app/src/lib/db/moneyWriteSpec.ts / moneyWriteSpec.test.ts
?? P1_B2_3_4_3A_GUIDECASH_DELETE_RLS_VERIFICATION.md               (untracked)
 Guard paths: app actions/UI, pricing/rates/quote/cost/totals/reports, 0036–0039, 0053–0055, payment/invoice/segment/optional/hold — zero diff.
```

## 11. Acceptance checklist

- [x] Preflight zero drift; scope ровно guide_cash (1 dropped FOR ALL → 3 verb-политики); SELECT нетронут
- [x] Staging-only apply; INSERT/UPDATE байт-сохранены (dry-run PASS у regular); DELETE denied non-AMF (0 строк) и PASS у admin/finance/master(+AM-поддерево); кросс-офис 0
- [x] Ноль постоянных изменений: rows/артефакты/исходная строка verified; payment/invoice/cost/commission политики и counts без изменений
- [x] Specs обновлены осознанно; 456/456, build, lint green; ничего не ослаблено; deferred-пин invoice UPDATE на месте
- [x] Расчёты/суммы/отчёты/0038 не тронуты; app-код не менялся
- [x] Rollback-блок в шапке + рецепт; no secrets; nothing committed; 4.3b/4.3c/B2.4+/D-G not started

*B2.3.4.3a complete. Nothing committed. Awaiting owner/auditor review.*
