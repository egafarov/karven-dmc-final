# F3.1C — Full staging security matrix: migration 0059 (itinerary_contribution)

**Date:** 5 July 2026 · Branch `p0-implementation` @ `9bf0a38` · **STAGING ONLY (`gkdevhytpemrziqxzyeq`). Production `urlwatjtibfloefdbizd` НЕ тронут — ни одного вызова.**

## 1. Scope

Полная 7-персонная security-матрица для применённой на staging миграции 0059 по F3.0 §7. Только верификационные запросы и BEGIN…ROLLBACK dry-runs (каждый блок завершался принудительным исключением — гарантированный откат всей транзакции, включая audit-строки и временный archived-статус фикстуры). Ничего не применялось, не менялось и не коммитилось; код/тесты/policySpec/moneyWriteSpec/расчёты не тронуты.

## 2. Pre-test snapshot

Леджер: 24 записи, последняя `20260705170527 0059_itinerary_contribution` (0059 применена — подтверждено). Политик 105; fingerprint 101 старых (без itinerary_contribution) = `70b489b688459389b6ab8a2af5d78b0f`. Бизнес-строки: quotation 8 · reservation 8 · itinerary_day 11 · payment 2 · invoice 1 · cost 25 · commission 2 · guide_cash 1. Contribution-строк: 0. Семантика хелперов (замороженный B2-дизайн, прочитано из живой БД): `can_manage_office` = свой офис (любая роль) ∨ admin ∨ master-родитель; `can_see_office` = свой офис ∨ admin ∨ master/finance-родитель. Иерархия офисов: GE — корневой, AM — дочерний GE.

## 3. Personas & fixtures

Персоны: admin AZ · master GE · finance GE · supervisor GE · regular GE · regular AM · regular AZ · (+ tenant-B regular как 8-я контрольная). Фикстуры: reservation AZ confirmed `aa…0001` (основная) и `017d0f68…` (архивировалась внутри транзакции); quotation AZ sent `aa…00e1`; офис-участник GE; stage sales и final.

## 4. Test matrix — PASS/FAIL (78 проверок, 78 PASS, 0 FAIL)

### Блок A — INSERT (12/12 PASS)

| # | Проверка | Результат |
|---|---|---|
| I1 | admin AZ → insert (reservation, sales, офис GE) | ALLOW ✓ |
| I2–I4 | master/finance/supervisor GE (не владельцы AZ-объекта) | DENY ✓ |
| I5 | regular GE self-add | DENY ✓ |
| I6 | regular AM | DENY ✓ |
| I7 | regular AZ (офис-владелец) | ALLOW ✓ |
| I8 | tenant B | DENY ✓ |
| I9 | regular AZ → insert (quotation, sales) | ALLOW ✓ |
| I10 | regular GE self-add (quotation) | DENY ✓ |
| I11 | admin → insert (reservation, **final**, офис AM) | ALLOW ✓ |
| I12 | insert сразу со status='in_progress' | DENY ✓ |

### Блок B — жизненный цикл (25/25 PASS)

| # | Проверка | Результат |
|---|---|---|
| L1/L1b | regular GE контент-edit в requested; авто-переход в in_progress; spoof ready_by/approved_at | ALLOW; in_progress; spoof BLOCKED ✓ |
| L2–L4 | finance/master/supervisor GE редактируют вклад своего офиса | ALLOW ✓ (участие = офис, по F2 §4/B2-subtree) |
| L5–L7 | regular AZ / regular AM / tenant B редактируют чужой вклад | DENY ✓ |
| L8/L9 | regular GE → ready; контент-edit в ready | ALLOW; DENY ✓ |
| L10–L13 | approve участником/master/supervisor/finance GE | DENY ✓ |
| L14/L14b | regular AZ (владелец) approve; approved_by system-set | ALLOW; OK ✓ |
| L15–L17 | edit approved (участник/admin), delete approved (admin) | DENY ✓ |
| L18 | return без причины | DENY ✓ |
| L19/L19b | владелец return с причиной; ready/approved-метаданные очищены, reason записан | ALLOW ✓ |
| L20 | **REV4: re-submit очищает stale returned_reason** | YES ✓ |
| L21 | admin approve после повторного цикла | ALLOW ✓ |

### Блок C — money-ключи / shape / identity (9/9 PASS)

`supplierCost`, глубоко вложенный `fx`, `total_amount`, `Manual-Sell`, `guideCash` внутри items-массива — все DENY ✓ (REV3-нормализация работает на camelCase/дефисах/вложенности). days=JSON-объект и days=скаляр — DENY ✓ (REV4 CHECK). Смена stage (identity) — DENY ✓. Валидный контент после всех отказов — по-прежнему ALLOW ✓.

### Блок D — archived (4/4 PASS)

Фикстурная бронь заархивирована внутри транзакции: контент-edit участника — DENY ✓; смена статуса — DENY ✓; новый insert (admin) — DENY ✓; delete (admin) — DENY ✓. Откат вернул статус брони — archived-строк после тестов 0.

### Блок E — SELECT-видимость + read-view (28/28 PASS)

| Персона | SELECT вклада | read-view (reservation) | read-view (quotation) |
|---|---|---|---|
| admin AZ | 1 ✓ | non-null ✓ | non-null ✓ |
| master GE | 1 ✓ | non-null ✓ | non-null ✓ |
| finance GE | 1 ✓ | non-null ✓ | non-null ✓ |
| supervisor GE | 1 ✓ | non-null ✓ | non-null ✓ |
| regular GE | 1 ✓ | non-null ✓ | non-null ✓ |
| regular AM | 0 ✓ | null ✓ | null ✓ |
| regular AZ | 1 ✓ (владелец) | non-null ✓ | non-null ✓ |
| tenant B | 0 ✓ | null ✓ | null ✓ |

## 5. Read-view money-key scan

Оба выхода (reservation и quotation, под admin — максимальный по составу ответ): (a) рекурсивный `private.jsonb_has_money_key` = clean; (b) прямой скан ключей по списку ордера — results, tiers, fx, markup, sell, price, amount, margin, cost, invoice, payment, commission, guide_cash, segment_sell, report, export — **0 вхождений**. PASS.

## 6. Policy fingerprint result

После всех тестов: политик 105; fingerprint 101 старых политик = `70b489b688459389b6ab8a2af5d78b0f` — **байт-в-байт равен pre-test и pre-apply (F3.1B)**. `quotation_select` и `reservation_select` qual-md5 = `408a934978e883afce096fb85686fcf6` — не изменены. Money/report-политики входят в неизменный fingerprint. PASS.

## 7. Residue check

contribution-строк: **0** · audit_log по itinerary_contribution: **0** · archived-строк: **0** · все бизнес-счётчики идентичны §2. Все dry-runs откатились полностью. PASS.

## 8. Confirmations

- [x] Production не тронут (ни одного вызова к `urlwatjtibfloefdbizd`).
- [x] Никаких новых миграций/apply; staging менялся только внутри откаченных транзакций.
- [x] Код/тесты/миграции/policySpec/moneyWriteSpec/расчёты/отчёты/экспорт — не тронуты.
- [x] Без commit/push/deploy. Новый файл один — этот отчёт (untracked).

## 9. Known issues

Нет. 78/78 PASS. Замечание (не issue): «участник» — офис целиком (любой сотрудник офиса GE, включая master/finance/supervisor GE, правит вклад GE) — это прямое следствие замороженной B2-семантики can_see/can_manage и соответствует F2 §4; зафиксировано здесь для ясности перед policySpec-обновлением.

## 10. Next step recommendation

**F3.1D** (отдельный ордер): аддитивное обновление `policySpec` (4 новые политики) и `moneyWriteSpec` (contribution: no-money-таблица + guard-инварианты) + структурные тесты + npm test/build. **НЕ F4, НЕ production.** Production получит 0059 только будущим X-пакетом по X2-протоколу.

*F3.1C complete: 78/78 PASS. HARD STOP — жду ревью и следующий ордер.*
