# F3.1B — Staging migration apply report: 0059_itinerary_contribution

**Date:** 5 July 2026 · Branch `p0-implementation` @ `736dfa8` · **STAGING ONLY. Production НЕ тронут.**

## 1. Scope

- **Staging ref:** `gkdevhytpemrziqxzyeq` — единственный проект, к которому выполнялись запросы в этой фазе.
- **Production ref `urlwatjtibfloefdbizd`:** ни одного вызова (ни чтения, ни записи) — подтверждено по журналу действий сессии.
- **Migration applied:** `0059_itinerary_contribution` (файл REV4, sha256 `8D486AB4C1DDF6EC009B95C2D5E27EE8D6CF07EAC21BD16AD630B52D9295FFE2`), применена целиком одной операцией, без ошибок с первой попытки.
- Ни кода, ни тестов, ни существующих миграций, ни policySpec/moneyWriteSpec, ни расчётной логики не менялось. Коммитов/пушей/деплоев не было.

## 2. Pre-apply snapshot (staging)

- Леджер: 23 записи, последняя `invoice_insert_amf` (0058); **0059 отсутствовал**.
- Политики: **101**, fingerprint `70b489b688459389b6ab8a2af5d78b0f`.
- Бизнес-строки: quotation 8 · reservation 8 · itinerary_day 11 · payment 2 · invoice 1 · reservation_cost 25 · reservation_commission 2 · guide_cash 1 · profile 10.
- `itinerary_contribution` не существовала.
- Git: единственное изменение — untracked файл 0059; tracked-дерево чистое.

## 3. Post-apply verification (все 15 пунктов ордера — PASS)

1. **Леджер:** `0059_itinerary_contribution` @ version `20260705170527` — PASS.
2. **Таблица** `public.itinerary_contribution` существует — PASS.
3. **Constraints/checks/indexes:** 4 CHECK (object_type / stage / status / **days = JSON array**), UNIQUE(tenant_id, object_type, object_id, stage, office_id), PK + 2 новых индекса (object, office+status) = 4 индекса всего — PASS.
4. **Touch-триггер** `itinerary_contribution_touch` — PASS.
5. **Guard-триггер** `itinerary_contribution_guard` — PASS.
6. **Audit-триггер** `audit_itinerary_contribution` (0036-паттерн) — PASS.
7. **Owner-хелпер** `private.is_itinerary_object_owner` (+ `itinerary_object_info`) — PASS (5/5 private-функций на месте).
8. **Money-key guard** `private.jsonb_has_money_key` (REV3: нормализация + contain-or-equal) — PASS.
9. **RPC** `public.get_itinerary_readview` с revoke/grant по 0039-паттерну — PASS.
10. **Ровно 4 новые политики** на itinerary_contribution (select/insert/update/delete); RLS enabled; всего политик 101 → 105 — PASS.

## 4. Policy diff summary (пункты 11–12)

- Fingerprint всех политик **исключая новую таблицу**: `70b489b688459389b6ab8a2af5d78b0f` — **байт-в-байт равен pre-apply** (101 политика). Ни одна существующая quotation/reservation/payment/invoice/cost/commission/guide_cash/report-политика не изменена — PASS.
- `quotation_select` и `reservation_select`: qual-md5 идентичны до/после — PASS.

## 5. Read-view money-key check (пункт 13)

Вызов `get_itinerary_readview('reservation', AUDIT-фикстура)` под admin: результат non-null; **двойной скан чист**: (a) рекурсивный `private.jsonb_has_money_key(result)` = false; (b) прямой скан ключей по списку ордера (results, tiers, fx, markup, sell, price, amount, margin, cost, invoice, payment, commission, guide_cash, segment_sell, report, export) = 0 вхождений — PASS.

## 6. RLS dry-run summary (пункт 14; все внутри транзакций с принудительным rollback — ноль артефактов)

Персоны: admin AZ, regular GE (участник), regular AZ, regular AM, tenant-B regular. Фикстура: confirmed-бронь AZ (tenant A), вклад офиса GE, stage sales. Результаты (29 проверок):

- **INSERT:** admin — ALLOW; participant self-add — DENY; cross-tenant (tenant B) — DENY.
- **DELETE:** admin в requested — ALLOW; в ready — DENY (0 rows, RLS-фильтр `status='requested'`; перепроверено отдельным прогоном с row_count, строка жива — первый прогон ошибочно пометил это «allow» из-за отсутствия row_count в самом тесте, не из-за системы).
- **Контент:** participant edit в requested — ALLOW + **авто-переход в in_progress**; чужой офис (AZ regular) — DENY; AM — DENY; edit в approved — DENY.
- **Money-guard (REV3):** ключ `unitPrice` — DENY; вложенный `guide-cash` — DENY. **Shape-CHECK (REV4):** days = JSON-объект — DENY.
- **Spoof-защита:** попытка participant'а проставить `approved_by` при content-edit — значение принудительно null — BLOCKED.
- **Статусы:** participant ready — ALLOW (ready_by system-set); participant approve — DENY; return без причины — DENY; admin approve — ALLOW; admin return с причиной — ALLOW (ready_*/approved_* очищены, reason записан); **re-submit ready — ALLOW и stale returned_reason очищен (REV4) — подтверждено живьём**.
- **Read-view доступ:** admin non-null; участник (через contribution) non-null; AM-посторонний — null; tenant B — null.

**Ноль артефактов после прогонов:** contribution 0 строк, audit_log residue 0, все бизнес-счётчики идентичны pre-apply (§2), старый policy-fingerprint неизменен.

## 7. Confirmations

- [x] Production `urlwatjtibfloefdbizd` не тронут (ни одного вызова).
- [x] Ни кода, ни тестов, ни доков (кроме этого отчёта), ни существующих миграций, ни policySpec/moneyWriteSpec, ни расчётной/отчётной логики.
- [x] Ни commit, ни push, ни deploy.
- [x] Git: единственные не-закоммиченные файлы фазы — untracked `0059_itinerary_contribution.sql` и этот отчёт.

## 8. Known issues

Нет. Единственная нештатная деталь прогона — mislabel T14 в тест-скрипте (см. §6), закрыта перепроверкой; поведение системы корректно.

## 9. Next step recommendation

1. Отдельным ордером — housekeeping-коммит (0059 + этот отчёт; предложенное сообщение: `feat: add itinerary contribution model (staging)`).
2. Затем F3.1C/F6-часть по F3.0 §7–§8: полная 7-персонная матрица + аддитивное обновление policySpec/moneyWriteSpec + структурные тесты.
3. F4 (app-guards/actions + материализация on-approve) — только после вашего явного ордера.
4. Production получит 0059 только будущим X-пакетом по X2-протоколу.

*F3.1B complete. HARD STOP — жду ревью и отдельный housekeeping-ордер.*
