# F3.0 — Multi-office itinerary collaboration: STAGING MIGRATION PREFLIGHT

**Date:** 4 July 2026 · Branch `p0-implementation` @ `9026108` · **Planning only: миграционный файл НЕ создан, SQL НЕ применялся, staging/production НЕ трогались.**

## 1. Executive summary

F3.0 переводит принятый F2-дизайн в готовый к исполнению план одной staging-миграции. **Результат: READY для F3.1** — после вашего отдельного явного одобрения F3.1 создаст и применит на **staging (только)** одну миграцию **0059** и прогонит полную живую матрицу. Ничего не создано и не применено в F3.0.

## 2. Current migration state

Локально последняя миграция — `0058_invoice_insert_amf.sql`; 0059+ не существует. **Следующий номер: 0059** (предлагаемое имя файла: `0059_itinerary_contribution.sql`). Миграционный файл в F3.0 НЕ создан. Production не тронут (леджер @0058 после X4.1); staging не тронут в F3.0.

## 3. Proposed F3.1 migration contents (план; DDL пишется только в F3.1)

Одна миграция 0059, атомарно (begin…commit): **(a)** таблица `itinerary_contribution` по F2 §3 (все поля/CHECK'и; денежных колонок нет); **(b)** constraints: PK, `UNIQUE (tenant_id, object_type, object_id, stage, office_id)`, FK tenant/office, CHECK object_type/stage/status; полиморфная валидация object_id — в триггере (c); **(c)** триггеры: `updated_at`-touch; **status/content-transition guard** (BEFORE INSERT/UPDATE/DELETE: машина переходов F2 §5, запрет правки контента вне requested/in_progress, запрет любой записи по archived-брони, валидация существования объекта и совпадения tenant); **(d)** private-хелпер `is_itinerary_object_owner(object_type, object_id)` — SECURITY DEFINER, true если auth_can_manage_office(офис объекта) (по образцу auth_can_edit_money); **(e)** SECURITY DEFINER read-view RPC `get_itinerary_readview(object_type, object_id)` — доступ: владелец объекта ∨ офис с contribution ∨ admin; возврат — whitelist F3.0 §5; **(f)** audit_log-охват: подключение таблицы к 0036-триггеру (события: insert/update/delete c old/new); **(g)** RLS: enable + 4 политики §4; **(h)** индексы `(object_type, object_id)`, `(office_id, status)`; **(i)** ROLLBACK BLOCK в шапке: точный DDL отката (drop policies → drop triggers → drop functions (rpc, helper) → drop table) — полностью аддитивная миграция, откат безопасен всегда до появления данных, при данных — данные вкладов теряются осознанно (черновики), объекты/деньги не затрагиваются.

## 4. RLS preflight (4 политики новой таблицы; НИ ОДНА существующая политика не редактируется)

- **SELECT:** может: офис-участник строки (subtree via auth_can_see_office(office_id)), владелец объекта (is_itinerary_object_owner), admin. Не может: посторонний офис, участник — чужие вклады этого объекта (полную картину даёт read-view, не таблица). Tenant-изоляция во всех предикатах. Money-доступ не расширяется: таблица денег не содержит, join'ов к money-таблицам политика не делает.
- **INSERT:** может: владелец объекта, admin; WITH CHECK: tenant + status='requested' + is_itinerary_object_owner. Не может: участник (self-add запрещён продуктово F0-Q1 и технически этим предикатом).
- **UPDATE:** может (периметр): офис-участник строки ∨ владелец объекта ∨ admin; точные правила «кто какие поля из какого статуса» — transition-триггер §3c (слоёный подход B2: RLS-периметр + триггерная машина). Не может: посторонний.
- **DELETE:** может: владелец/admin и только status='requested'. Не может: участник; никто — после начала работы (след сохраняется возвратами).
- Существующие quotation/reservation/payment/invoice/cost/commission/gc/report-политики **не изменяются ни байтом** (guard-diff-гейт F3.1).

## 5. Read-view preflight (SECURITY DEFINER RPC)

**Кто может вызвать (внутренняя проверка функции):** владелец объекта · офис, имеющий contribution на объект · admin; прочим — NULL/deny. **Возвращает (закрытый whitelist):** object: code, title, status, start/end dates; stays: hotelName, nights, orSimilar (БЕЗ цен/manual-сумм); snapshot.program: titles + item-названия; itinerary_day-строки: day_no/date/title/summary/hotel/guide/transport/meals/notes/office_id; contributions: office, stage, status, note, timestamps. **Никогда не возвращает:** snapshot.results/tiers/fx/markup/sell/leaders-money/mSingle-mSuppl-mExb · reservation_cost/commission/payment/invoice/guide_cash · segment_sell · любые report/export-величины. **Negative-тесты (обязательные в F3.1/F6):** JSON-ключевой скан ответа на запрещённые ключи (results, fx, sell, price, amount, cost, margin, tier, invoice, payment) = 0 вхождений для всех персон. **Жёсткое правило: `quotation_select`/`reservation_select` НЕ расширяются.**

## 6. Materialization boundary

F3.1 готовит ТОЛЬКО структуру БД/функции §3 — **материализация в F3.1 не реализуется**: ни UI, ни app-services; Approve-действие, merge в snapshot.program и upsert itinerary_day — это **F4** (app-guards/actions под правами владельца). Расчётная логика не затрагивается ни в F3.1, ни в F4 (freeze-гейты в каждом слайсе).

## 7. Test matrix plan (живьём в F3.1, повтор в F6)

Стандартная семёрка персон (admin AZ, master GE, finance GE, supervisor GE, regular GE, regular AM, regular AZ) × роль (владелец объекта / участник / посторонний) × объект (quotation, reservation × active/archived) × stage (sales/final) × статус (4). Проверки: SELECT-видимость по §4 · INSERT только владелец/admin · self-add участника = deny · UPDATE контента только участник в requested/in_progress · все запрещённые статус-переходы = deny (участник→approved; requested→approved; правка approved-контента) · DELETE только requested владельцем · read-view: доступ-матрица + **negative money-скан** · cross-office запись чужого вклада = deny · optimistic-lock: конкурентное сохранение со старым updated_at = отказ · archived-бронь: любая запись = deny. **Методика:** SQL-персонация `set local role authenticated + request.jwt.claims`, все записи — BEGIN…ROLLBACK dry-runs, ноль артефактов (B2-стандарт); фикстурные объекты — существующие staging-брони/квоты, вклады создаются и откатываются внутри транзакций.

## 8. F3.1 staging-only protocol

Отдельный явный ордер владельца → создание файла 0059 (ревью текста в чате) → apply **только staging** (`gkdevhytpemrziqxzyeq`), одна миграция → верификация объектов (таблица/триггеры/функции/политики/audit-охват; policy-fingerprint изменился ровно на +4 новые политики, старые предикаты байт-неизменны) → живая матрица §7 → policySpec/moneyWriteSpec-обновление (аддитивные записи о новой таблице) + тесты → отчёт → HARD STOP → housekeeping-коммит отдельно. **STOP при любом** неожиданном изменении политик/данных. **Production не трогается** — прод получит 0059 только будущим X-пакетом по X2-протоколу.

## 9. STOP conditions (F3.1 и далее)

Любая необходимость править `quotation_select`/`reservation_select` · любое money-поле в contribution/read-view · миграция, задевающая pricing/cost/invoice/payment/report/export-объекты · неясность предиката владельца объекта (is_itinerary_object_owner) на живых данных · неясный/неполный rollback · любой FAIL матрицы §7 · дрейф существующих политик в guard-diff.

## 10. Acceptance checklist

- [x] Docs-only: миграционный файл НЕ создан, SQL не применялся, ни кода/тестов/RLS-изменений, ни деплоя/пуша, ни prod/staging-записей, ни calc/report-изменений
- [x] Следующий номер определён: **0059**; состав миграции, RLS-предикаты, read-view whitelist, границы F3.1/F4, матрица и протокол зафиксированы
- [x] STOP-условия исчерпывающие; F3.1 не начат и требует отдельного явного одобрения

*F3.0 preflight complete. READY for F3.1 (staging-only) upon explicit owner approval.*
