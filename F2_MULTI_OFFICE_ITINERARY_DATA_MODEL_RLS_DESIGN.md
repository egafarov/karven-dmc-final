# F2 — Multi-office itinerary collaboration: DATA MODEL + RLS DESIGN

**Date:** 4 July 2026 · Branch `p0-implementation` @ `a357e18` · **DESIGN ONLY — ни миграций, ни RLS-изменений, ни кода. Финальный DDL — только в F3 (staging-only) после вашего одобрения этого дизайна.**

## 1. Executive summary

F2 переводит замороженную F1-спеку в точный дизайн данных и безопасности. **Итоговое направление:** одна новая таблица `itinerary_contribution` (без денежных колонок by design) + узкий **SECURITY DEFINER read-view (вариант A)** для «участник видит весь itinerary» + статусные переходы, охраняемые триггером по 0037-паттерну + материализация на Approve действием владельца. Существующие политики quotation/reservation/money-таблиц **не меняются вообще** — весь дизайн аддитивен.

## 2. Design boundaries

**F2 делает:** финальную схему таблицы, полные RLS-предикаты (концепт-SQL), выбор read-view, дизайн материализации/аудита/архива, тест-матрицу, F3-чеклист. **F2 НЕ делает:** миграций, RLS-изменений, кода, тестов, деплоя, записей куда-либо. **Почему без миграции сейчас:** RLS-дизайн этого класса (доступ чужих офисов к чужим объектам) — high-care по B2-дисциплине; сначала ваше ревью предикатов на бумаге, потом staging-DDL с полной живой матрицей (F3), как делали 0053–0058.

## 3. Table design — `itinerary_contribution` (концепт; DDL = F3)

| Поле | Тип | Примечание |
|---|---|---|
| id | uuid PK default gen_random_uuid() | |
| tenant_id | uuid NOT NULL → tenant | изоляция арендатора |
| object_type | text NOT NULL CHECK in ('quotation','reservation') | |
| object_id | uuid NOT NULL | FK-валидация триггером (полиморфный FK; см. F3) |
| stage | text NOT NULL CHECK in ('sales','final') | одна модель, две стадии (F0-Q3) |
| office_id | uuid NOT NULL → office | офис-УЧАСТНИК (владелец вклада) |
| status | text NOT NULL CHECK in ('requested','in_progress','ready','approved') default 'requested' | |
| days | jsonb NOT NULL default '[]' | sales: массив ProgramDay {title, items[]}; final: массив day-патчей {day_no, day_date?, title?, summary?, hotel?, guide?, transport?, meals?, notes?} — только операционные поля itinerary_day |
| note | text | сопровождение запроса/сдачи |
| returned_reason | text | обязателен при возврате из ready/approved |
| requested_by/requested_at | uuid/timestamptz | владелец, создавший запрос |
| ready_by/ready_at | uuid/timestamptz | участник, сдавший часть |
| approved_by/approved_at | uuid/timestamptz | владелец/admin |
| updated_by | uuid | последний автор |
| created_at/updated_at | timestamptz default now() | updated_at — триггером |

**Уникальность:** `UNIQUE (tenant_id, object_type, object_id, stage, office_id)` — один живой вклад на офис×стадию×объект (история — в audit_log). **Индексы:** `(object_type, object_id)` — выборка вкладов объекта; `(office_id, status)` — «My contributions» участника; PK. **Optimistic-lock:** UPDATE обязан передавать прочитанный `updated_at`; несовпадение ⇒ отказ «часть обновлена коллегой — перечитайте» (проверка в app-action + опционально в статус-триггере). **Денег нет ни в одной колонке by design** — контент строго операционный.

## 4. Object ownership / involvement model

**Владелец квоты** = `quotation.office_id` (единственный офис объекта сегодня — не меняется). **Владелец брони** = `reservation.office_id` (lead); `reservation_segment` остаётся источником стран/операционного контекста и **денег сегментов (segment_sell) — вклады его не читают и не пишут**. **Вовлечённость участника** = существование строки contribution, созданной владельцем (INSERT-политика ниже допускает создание только владельцем/admin — участник физически не может добавить себя, F0-Q1). Для квоты contribution-строки одновременно являются **реестром вовлечённости** (аналога segments у квоты нет и не создаётся). Для брони владелец при запросе вклада ориентируется на сегменты, но техническая связь необязательна (офис можно запросить и без сегмента — решает владелец).

## 5. Status workflow

`requested` (создал владелец/admin) → `in_progress` (участник начал; авто при первом сохранении контента) → `ready` (участник «Mark my part as ready») → `approved` (владелец/admin; триггерит материализацию §8). **Возвраты:** владелец/admin: ready→in_progress и approved→in_progress — оба с обязательным `returned_reason`; повторный цикл заканчивается повторным approve (F0-Q6). **Запрещённые переходы** (охраняет BEFORE-триггер, 0037-паттерн): участник не ставит approved; никто не перескакивает requested→approved; approved-контент неизменяем без возврата статуса; правки контента разрешены только в requested/in_progress и только участником-владельцем вклада (или admin).

## 6. RLS design (концепт-предикаты; helpers существующие: auth_tenant_id / auth_can_see_office / auth_can_manage_office / auth_role)

Ограничение Postgres: RLS не различает «обновление контента» и «обновление статуса» на уровне колонок ⇒ **разделение обязанностей: RLS даёт грубый периметр (кто вообще может трогать строку), BEFORE-триггер + app-guards дают точную машину переходов §5.** Это тот же слоёный подход, что в money-write B2 (RLS + guards).

- **SELECT:** `tenant_id = auth_tenant_id() AND (auth_can_see_office(office_id) OR is_object_owner(object_type, object_id) OR auth_role() = 'admin')`, где `is_object_owner` — новый private-хелпер (SECURITY DEFINER, по образцу auth_can_edit_money): true, если auth_can_manage_office(офис объекта). Участник видит свои вклады (и вклады соседей? — НЕТ: только свои + владелец видит все; координационная «полная картина» идёт через read-view §7, не через SELECT этой таблицы — минимизация поверхности).
- **INSERT:** `tenant + is_object_owner(...) AND status='requested'` (+ admin). Участник создать строку не может.
- **UPDATE (единая политика, детали переходов — триггер):** USING/WITH CHECK: `tenant + (auth_can_see_office(office_id) OR is_object_owner(...) OR admin)` — т.е. строку могут трогать только участник-офис (subtree), владелец объекта и admin; всё остальное (какие поля, из какого статуса в какой, кем) решает триггер §5. Обоснование: точные колоночные правила в RLS-предикате нечитаемы и хрупки; триггер тестируем и один.
- **DELETE:** `tenant + is_object_owner(...) AND status='requested'` (+ admin) — удалить можно только пустой невзятый запрос; после in_progress след живёт (возвраты, не удаление).
- **Archived object:** триггер отклоняет ЛЮБУЮ запись вклада, если объект-бронь archived (проверка через is_object_owner-семейство хелперов; расширение 0037-паттерна на новую таблицу).
- **Почему ничего не ослабляется:** политики quotation/reservation/payment/invoice/cost/commission/gc/reports **не редактируются**; новая таблица не содержит денег; participant не получает через неё ни одной строки чужих таблиц; subtree-семантика — стандартные helpers.

## 7. Read-view «участник видит весь itinerary» — высший риск, выбор варианта

**A. SECURITY DEFINER RPC** `private/public.get_itinerary_readview(p_object_type, p_object_id)`: внутри проверяет «звонящий — владелец ИЛИ имеет contribution на этот объект», иначе NULL; возвращает СТРОГО операционный срез: code/title/dates/status объекта, stays как {hotelName, nights} (без цен!), snapshot.program (titles/items — текст), itinerary_day-строки (операционные поля), список вкладов со статусами. **Никогда не возвращает:** snapshot.results/tiers/fx/markup/цены/leaders-money, cost/commission/payment/invoice/gc, segment_sell, отчётные величины. Плюсы: ноль изменений политик, один аудируемый вход, легко negative-тестировать («в ответе нет ни одного money-ключа» — пин-тест). Минусы: whitelist полей надо поддерживать при эволюции snapshot (риск управляемый: тест-пин на точный список ключей ответа). Тест-требования: 7-персонная матрица вызова + JSON-ключевой negative-скан ответа.
**B. Materialized shared view** (владелец «публикует» срез в отдельную строку/таблицу): плюсы — вообще нет чтения объекта чужим кодом; минусы — второй источник истины, ручная/триггерная синхронизация, устаревание, больше кода. 
**Рекомендация v1: вариант A.** **Жёсткое правило (неизменяемое): `quotation_select`/`reservation_select` НЕ расширяются — участник не получает SELECT самих объектов.**

## 8. Materialization design (on approve)

Триггерит **только владелец/admin** кнопкой Approve → серверное действие ПОД ПРАВАМИ ВЛАДЕЛЬЦА (RLS объектов не ослабляется — писать в объект может тот, кто и сегодня может): **sales** → merge дней вклада в `quotation.snapshot.program`: заменяются/вставляются только дни с order/day_no, заявленными вкладом; дни владельца и других офисов не затрагиваются; **final** → upsert строк `itinerary_day` по (reservation_id, day_no) только для day_no вклада; `office_id` строки = офис участника (появляется честный day-ownership в существующей таблице). **Конфликты day_no** (два вклада претендуют на один день, или день уже правлен владельцем после запроса): материализация останавливается с точным сообщением владельцу («День 3 занят вкладом GE / изменён вами позже») — владелец решает вручную (правит день/возвращает вклад); никакого тихого перетирания. Почему on-approve: рендеры Sales/Final Itinerary не меняются ни строкой (читают то же, что сегодня), печать всегда из одного источника, откат = возврат статуса.

## 9. Audit & archive design

В F3-миграции таблица добавляется в **audit_log-охват 0036** (тот же триггер-паттерн). Аудитируемые события: создание запроса · каждое сохранение контента (old/new days) · ready · approve (+факт материализации: отдельная audit-строка на объект) · return с reason. **Archive-lock:** любая запись вклада по archived-брони отклоняется (0037-семантика). **Approved-lock:** контент approved-вклада неизменяем (триггер §5); след возвратов — в статус-полях + audit_log.

## 10. Calculation / report safety (подтверждение)

Ноль изменений: pricing engine · supplier costs · invoice/payment/commission/guide-cash · reports/exports · **segment_sell не читается и не пишется** · usageCount/ценовые входы квоты материализацией не пересчитываются (программа — не вход прайсинга, факт F1; закрепить пин-тестом F6) · в contribution нет money-колонок · read-view не отдаёт money-полей (JSON-whitelist + negative-тест). Любое отклонение при реализации = STOP-and-ask.

## 11. Test matrix proposal (для F3-живой матрицы и F6-свипа)

Оси: **персоны** (admin AZ · master GE · finance GE · supervisor GE · regular GE · regular AM · regular AZ — стандартная семёрка) × **роль в объекте** (владелец/участник/посторонний) × **объект** (quotation/reservation; active/archived) × **stage** (sales/final) × **статус** (4). Ячейки: SELECT вклада · INSERT (только владелец) · UPDATE контента (только участник в requested/in_progress) · переходы статусов (все запрещённые ветки) · DELETE (только requested) · read-view вызов (доступ + **negative money-скан ответа**: ни одного ключа results/fx/sell/cost/price/amount/margin/tier) · материализация (свои дни легли, чужие нетронуты, конфликт day_no = STOP) · optimistic-lock (два конкурентных сохранения — второе отклонено) · archived — всё read-only. Методика — B2: BEGIN…ROLLBACK dry-runs, ноль артефактов.

## 12. F3 readiness checklist (до создания какой-либо миграции)

- [ ] Владелец принял F2-дизайн (таблица, RLS-периметр+триггерная машина, вариант A read-view, on-approve материализация)
- [ ] RLS-предикаты §6 отревьюированы (включая нового хелпера is_object_owner)
- [ ] Тест-матрица §11 принята как обязательный объём F3-верификации
- [ ] Черновик rollback-блока миграции (drop table/policies/trigger/function — аддитивно, безопасно)
- [ ] Отдельный явный ордер F3: **staging-only** миграция (прод — только будущим X-пакетом по X2-протоколу)

## 13. Acceptance checklist

- [x] Docs-only: ни кода, ни тестов, ни миграций, ни RLS-изменений, ни деплоя, ни пуша, ни prod/staging-записей, ни calc/report-изменений; F3 не начат
- [x] Все канонические F1-решения воплощены (hybrid C ≡ option B; init только владельцем; approve владелец/admin; одна модель sales/final; полная видимость без money; re-approval; on-approve)
- [x] Высший риск (read-view) разобран с выбором и жёстким правилом «select объектов не расширять»
- [x] Анти-перетирание, конфликт- и archive-поведение определены; аудит-события перечислены

*F2 design complete. Awaiting owner review; next — F3 (staging-only migration planning/apply) by separate order.*
