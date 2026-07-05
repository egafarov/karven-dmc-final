# F6.2B — Staging QA data creation report

**Date:** 5 July 2026 · Branch `p0-implementation` @ `72592aa` · **Staging-only DML. Production НЕ тронут, live-QA НЕ выполнялся, push/deploy НЕТ, секреты НЕ печатались.**

## 1. Executive summary

**F6.2B result: PASS** — все QA-фикстуры F6.2A §6 созданы на staging одной транзакцией под **impersonated admin-сессией** (RLS и 0059-guard соблюдены, не обойдены: contributions прошли штатную машину статусов; метаданные форсированы DB-guard'ом). Ровно 9 объектов, все с префиксом `QA-F6-`. Ни одного изменения кода/тестов/миграций; freeze-таблицы (invoice/payment/cost/commission/guide_cash/reservation_segment) не затронуты — inserts в них не выполнялись.

## 2. Target safety confirmation

**Target confirmed: staging gkdevhytpemrziqxzyeq** — подтверждён перед записью; production-ref `urlwatjtibfloefdbizd` не использовался ни в одном вызове фазы. Секреты/токены/куки/connection-строки не печатались.

## 3. Created objects

| Объект | ID | Label | Status | Примечание |
|---|---|---|---|---|
| Quotation | `9d6796a7-4b4f-49b3-9f83-bb653699ad96` | QA-F6-QUO-1 Sales collab | draft | AZ owner; snapshot.program: 1 owner-день |
| Reservation | `7e9e71b4-c665-45e9-9cb1-106122294f2c` | QA-F6-RES-1 Final collab | confirmed | AZ owner |
| Reservation | `8712eaca-104b-4cea-8123-ceea911e7a7b` | QA-F6-ARCH-1 Archived case | **archived** | архивирована после создания вклада |
| itinerary_day ×2 | `84fa5ecb…` / `3167298f…` | QA-F6 owner days | — | day_no **1 и 2**, office AZ (для конфликта) |
| Contribution (sales) | `9aebdc50-40db-477d-b0be-ea88f0302e46` | quotation/sales · GE | requested | старт скрипта S2 (participant edit) |
| Contribution (final) | `65841775-d80f-4fe3-8e9e-c76d7f304736` | reservation/final · AM | requested | AM-флоу |
| Contribution (conflict) | `9ad8a43f-dd7c-458b-9146-7e56ca2ffd76` | reservation/final · GE | **ready** | days=[{dayNo:**2**,…}] → Approve даст конфликт с owner-днём 2 (S8 — один клик) |
| Contribution (archived-case) | `4625e1c4-9646-48e1-b1a1-8c4822662860` | ARCH-reservation/final · AM | requested | создан ДО архивации; для S10 write-deny |

## 4. Verification (read-back)

Все 9 объектов прочитаны обратно и совпадают с планом (таблица §3). Счётчики QA-релевантных таблиц до → после: quotation 8→9 · reservation 8→10 · itinerary_day 11→13 · itinerary_contribution 0→4. Конфликт подтверждён: owner-день day_no=2 существует И conflict-вклад несёт dayNo=2 в статусе ready. Archived-фикстура: статус `archived` подтверждён; её вклад остался requested (заперт guard'ом для любых записей — целевой кейс S10). Statuses вкладов: requested/requested/ready/requested — соответствуют старту browser-скрипта. Production-вызовов: **0**.

## 5. Cleanup plan (исполнит F6.2D)

1. Идентификация: `quotation.title like 'QA-F6%'` · `reservation.code like 'QA-F6%'` · их contributions/itinerary_day по object_id/reservation_id.
2. Contributions: удаляются каскадом объектов ЛИБО (если FK без каскада) — под admin-сессией: ARCH-бронь сначала разархивируется admin'ом (status→confirmed, reservation_write允许) → contributions в не-requested статусах возвращаются машиной (approved/ready → in_progress владельцем с причиной) → delete запрещён вне requested ⇒ штатный путь: **удалить родительские брони/квоту** admin'ом — contributions удалятся FK-каскадом (проверить наличие каскада; если нет — точечный DML-план в F6.2D-препфлайте).
3. itinerary_day QA-строки удаляются с бронью (FK) либо точечно по reservation_id.
4. Верификация: счётчики вернулись к 8/8/11/0; отсутствие `QA-F6%`-объектов; fingerprint политик не менялся (данные ≠ схема).

## 6. Risks / residuals

- FK-каскад contributions→object не подтверждался в этой фазе (0059 FK — только tenant/office; object_id полиморфный БЕЗ FK ⇒ каскада НЕТ) → **F6.2D должен удалить contributions ПЕРВЫМИ** (DML под postgres недоступен из-за guard-tenant-проверки ⇒ путь: admin-сессия + возвраты статусов… для requested — delete разрешён; ready/approved вклады к моменту cleanup'а вернуть в in_progress→ (delete запрещён) ⇒ финальный путь: точечный `delete` под **postgres с session_replication_role=replica»?** — НЕТ, это отключение триггеров, запрещено духом правил. Корректный путь: cleanup-DML останется под admin-сессией, а для не-requested вкладов — оставить их и удалить только объекты? object_id без FK ⇒ осиротевшие строки. **Решение зафиксирует F6.2D-ордер владельца**; кандидат по-умолчанию: удалить вклады прямым DML в отдельном одобренном RED-шаге (данные QA-мусор, guard DELETE-ветка блокирует только не-requested — потребуется owner-решение о допустимости однократного точечного SQL-delete).
- Прочих резидуалов нет; лишних объектов не создано.

## 7. Next step

**F6.2C** — живой 7-персонный browser-QA: локальный dev-сервер против staging, предварительно `QA_HARNESS=on` ТОЛЬКО в локальном `.env.local` (не коммитится), скрипт F6.0 §5 (S1–S13), evidence §7. Затем **F6.2D** — cleanup по §5 + evidence-отчёт.

## Acceptance checklist

- [x] Staging-only; production не тронут (0 вызовов); секреты не печатались
- [x] Ни миграций/RLS, ни кода/тестов, ни routes/навигации, ни pricing/calc/report/export
- [x] Live-QA не выполнялся; QA_HARNESS не включался; push/deploy не было

*F6.2B complete. HARD STOP — жду ревью и отдельный F6.2C-ордер.*
