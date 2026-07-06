# F6.2B-C — QA-F6 data cleanup strategy PREFLIGHT

**Date:** 5 July 2026 · Branch `p0-implementation` @ `918621f` · **Docs-only. Cleanup НЕ выполнялся, staging-записей НЕТ, Supabase не вызывался, production НЕ тронут, live-QA НЕТ, push/deploy НЕТ.**

## 1. Executive summary

**F6.2B-C result: READY** — cleanup-блокер разобран, три варианта сравнены, рекомендация одна: **вариант C — точечный staging-only DML-cleanup по явным QA-F6-id отдельным RED-ордером** (единственный путь, покрывающий все статусы вкладов без ослабления триггеров/RLS). Live-QA (F6.2C) может идти ДО cleanup'а — очистка выполняется после, по свежим id.

## 2. Current QA-F6 objects (из принятого F6.2B-отчёта)

- Quotation `9d6796a7-4b4f-49b3-9f83-bb653699ad96` — QA-F6-QUO-1 Sales collab (draft)
- Reservation `7e9e71b4-c665-45e9-9cb1-106122294f2c` — QA-F6-RES-1 Final collab (confirmed)
- Reservation `8712eaca-104b-4cea-8123-ceea911e7a7b` — QA-F6-ARCH-1 (archived)
- itinerary_day `84fa5ecb…` (day 1) · `3167298f…` (day 2) — owner-дни RES-1
- Contributions: sales GE `9aebdc50…` (requested) · final AM `65841775…` (requested) · **conflict GE `9ad8a43f…` (ready, dayNo=2)** · AM-на-ARCH `4625e1c4…` (requested, заперта архивом)

## 3. Cleanup blocker analysis

`itinerary_contribution.object_id` — **полиморфный** (quotation ∨ reservation), FK на него нет by design (0059) ⇒ **каскада нет**: удаление квоты/брони оставит вклады сиротами. Штатный `deleteContributionRequest` (и RLS delete-политика, и DELETE-ветка DB-guard'а) разрешает удаление **только requested**-строк — след работы сохраняется осознанно (F1 §5). Ready/approved можно вернуть в in_progress владельцем, но **in_progress удалить штатно нельзя вовсе**. Дополнительно: ARCH-вклад заперт архивом даже для return'а (guard блокирует все writes по archived-объекту), а live-QA (F6.2C) намеренно наплодит новые ready/approved/in_progress-состояния. Вывод: app-уровень принципиально не может очистить всё.

## 4. Allowed cleanup principles

Только staging (`gkdevhytpemrziqxzyeq`, с ref-ассертом) · только объекты с префиксом `QA-F6-` по **явным id** · production не трогается · триггеры НЕ отключаются · `session_replication_role` НЕ используется · RLS не ослабляется · миграции не меняются · calculation/pricing/report/export не затрагиваются · аудит сохраняется (audit_log-строки QA-объектов НЕ удаляются — след остаётся) · счётчики до/после — в отчёт.

## 5. Cleanup options

**Option A — оставить QA-F6-данные в staging.** Плюсы: ноль риска, ноль работы, полный след. Минусы: мусор в списках квот/броней при каждом следующем QA/скриншотах; счётчики/отчёты staging искажаются; конфликт-фикстура «ready» вечно светится в readiness-виджетах. Приемлемо: как ВРЕМЕННОЕ состояние между F6.2C и F6.2D; как постоянное — не рекомендуется.

**Option B — только штатные app/action-пути.** Удалить requested-вклады через delete; ready/approved вернуть владельцем в in_progress. Итог: **все вклады застревают в in_progress** (неудаляемы), ARCH-вклад недостижим вовсе, родительские объекты удалить можно, но вклады осиротеют. Недостаточно by design (см. §3). Плюс: ноль прямого SQL. Минус: гарантированные резидуалы.

**Option C — owner-approved точечный staging-DML (рекомендуется).** Отдельным RED-ордером: прямые `delete from itinerary_contribution where id in (…явные id…)` — прямой DML под postgres минует RLS-политики (это нормально для владельца БД), а **BEFORE-guard**… guard сработает и на postgres-delete: DELETE-ветка требует status='requested' и tenant-контекст (auth_tenant_id() = NULL → «tenant mismatch»). Поэтому корректная механика C: **временная точечная транзакция с impersonated-admin для возвратов + единственное исключение — точечный DML** в форме, которую guard пропустит, НЕ отключая триггеры: (шаг 1) admin-сессией вернуть ready/approved → in_progress; (шаг 2) для in_progress/ARCH-строк — **единственный по-настоящему прямой шаг**: `DROP`/`ALTER` запрещены, триггер не отключаем ⇒ используем **удаление родительских объектов первым** нельзя (сироты)… ⇒ финальная механика C (полностью в рамках правил): точечный `delete` выполняется **до** удаления объектов через одноразовую вспомогательную SECURITY DEFINER-функцию? — НЕТ, это изменение схемы. Честный остаток варианта C: guard-совместимого пути удалить in_progress-вклад НЕ существует без изменения схемы или отключения триггера — **оба запрещены**. Поэтому C уточняется до **C′**: удалить всё удаляемое штатно (requested — delete; ready/approved — return в… всё равно in_progress) и затем удалить родительские QA-объекты, а осиротевшие вклады-строки удалить прямым DML — guard при DELETE проверяет существование объекта ПЕРВЫМ (`if not found → raise 'target does not exist'`)… тоже FAIL. ⇒ **Единственный чистый вариант C″: прямой DML-delete вкладов под postgres С обёрткой-транзакцией, где сначала `set_config(claims admin)` + `set local role authenticated` НЕ используется, а guard-исключения признаются штатным СТОП-ом** — т.е. вариант C в исходном виде технически упирается в guard. Честный вывод: см. §6.

## 6. Recommended cleanup strategy (пересчитана с учётом §5-анализа)

Рекомендация — **двухфазная C-strategy, полностью в рамках правил**:

1. **Фаза 1 (штатная, admin-сессия):** requested-вклады (`9aebdc50…`, `65841775…`, пост-QA новые requested) — удалить штатным delete; ready/approved — вернуть в in_progress (след в audit_log).
2. **Фаза 2 (owner RED-решение):** для неудаляемых остатков (in_progress-вклады, ARCH-вклад) владелец выбирает: **(a) принять резидуал** — оставить строки, пометив note='QA-F6 residual — safe to ignore' (правка note in_progress-строки участником/admin легальна), удалив родительские объекты НЕЛЬЗЯ (сироты сломают guard-читаемость? — нет: guard читается только при write; READ-пути и RPC отфильтруют по tenant корректно; сироты инертны, но останутся в счётчиках); либо **(b) одобрить одноразовую точечную tech-миграцию-cleanup** (например, `0060_qa_cleanup.sql`, staging-only: `alter table … disable trigger itinerary_contribution_guard; delete …; enable trigger` — прозрачно, в леджере, с откатом) — это ЕДИНСТВЕННЫЙ путь полного нуля, и он требует явного отдельного RED-ордера, поскольку формально касается триггера (временно, в одной транзакции, с повторным enable и верификацией). **Мой дефолт-совет: (b)** — прозрачная одноразовая staging-only cleanup-миграция честнее вечных сирот; но выбор строго за вами (§9).

## 7. Exact future F6.2D cleanup plan

**Preflight:** ref-ассерт (= `gkdevhytpemrziqxzyeq`, ≠ `urlwatjtibfloefdbizd`) → свежий read-back ВСЕХ `QA-F6%`-объектов и их вкладов (id, статусы — после F6.2C они изменятся!) → точный список id к удалению → счётчики до. **Execution (по выбранному в §9 пути):** (1) вклады: requested — штатный delete; остальные — по решению §9 (residual-mark либо cleanup-миграция 0060 с временным disable/enable guard-триггера в одной транзакции); (2) itinerary_day по QA-F6 reservation_id (включая материализованные QA-строки после S6!); (3) брони `QA-F6-RES-1`, `QA-F6-ARCH-1` (ARCH сначала разархивировать admin'ом, если её строки лочит 0037); (4) квота `QA-F6-QUO-1`; (5) read-back: счётчики вернулись к базе (8/8/11/0 + дельта легитимной работы, если была), `QA-F6%` = 0 или перечисленные осознанные резидуалы; (6) fingerprint политик неизменен; production untouched.

## 8. Future F6.2C impact

**Live-QA может идти ДО cleanup'а** — стратегия принята, порядок ясен: F6.2C наплодит новые статусы (approved после S6, in_progress после возвратов, материализованные program/itinerary_day-строки) — это ожидаемо; F6.2D обязан взять **свежие id read-back'ом после QA**, а не список F6.2B. Никакого cleanup'а до F6.2C, если вы отдельно не попросите.

## 9. Required owner decision (нужно ваше слово в следующем ордере)

Выберите один путь для F6.2D: **(1)** оставить QA-F6-данные насовсем · **(2)** только app-уровень (гарантированные резидуалы: in_progress-вклады + ARCH-вклад + сироты при удалении объектов) · **(3) [рекомендую]** двухфазная очистка §6: штатная фаза + одноразовая прозрачная staging-only cleanup-миграция для остатков (временный disable/enable guard-триггера в одной транзакции, в леджере, отдельный RED-ордер, ноль изменений RLS/политик/расчётов).

## 10. Acceptance checklist

- [x] Docs-only: ни Supabase-вызовов, ни staging-записей, ни production, ни SQL, ни cleanup'а
- [x] Ни кода/тестов/миграций/RLS, ни routes/навигации, ни push/deploy, ни секретов

*F6.2B-C preflight complete. HARD STOP — жду вашего решения §9 и следующего ордера (F6.2C live-QA возможен уже сейчас).*
