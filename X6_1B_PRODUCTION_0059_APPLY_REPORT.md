# X6.1B — Production 0059 apply report

**Date:** 6 July 2026 · Branch `p0-implementation` @ `b76ce2c` · Risk tier: **RED · production apply** · По ордеру владельца X6.1B + CHECKPOINT-GO

---

## 1. Executive summary

**X6.1B result: SUCCESS.** Миграция `0059_itinerary_contribution` применена к production `urlwatjtibfloefdbizd` — ровно одна миграция, байт-в-байт из репозитория (SHA256 сверен до apply). Все пункты post-apply чеклиста X6.0 §6 — **PASS**, без единого отклонения. Бизнес-данные не изменились (все счётчики были и остались 0). Push/deploy **не выполнялись** — deployment guard формально снят по схеме (production теперь имеет 0059), но deploy-решение остаётся за отдельным ордером владельца. Rollback не потребовался.

## 2. Owner authorization

- П.1: «Разрешаю применить 0059 к production — ДА» (ордер X6.1B).
- П.2: **Backup/PITR доступен — подтверждено владельцем** (уточнено отдельным вопросом перед apply).
- П.3: «Можно применять сейчас» + финальный CHECKPOINT-GO получен после pre-apply снапшота.
- П.4: «НЕ делать push/deploy после apply» — соблюдено.

## 3. Safety confirmation

- Target ref всех вызовов фазы apply: **`urlwatjtibfloefdbizd`** (production), явный project_id в каждом вызове; staging `gkdevhytpemrziqxzyeq` в фазе apply не фигурировал ни в одном вызове.
- Применена **ровно одна** миграция; никакие другие DDL/DML не выполнялись.
- Файл: `karven-app/supabase/migrations/0059_itinerary_contribution.sql` · 26 045 bytes · SHA256 `8D486AB4C1DDF6EC009B95C2D5E27EE8D6CF07EAC21BD16AD630B52D9295FFE2` — совпадает с X6.0 §2/X6.1A §3; рабочая копия идентична HEAD (git diff пуст).
- Секреты/токены/connection-строки не печатались. Код/тесты/RLS-существующие/policySpec/moneyWriteSpec не менялись. Push/deploy не выполнялись.

## 4. Pre-apply snapshot (production, read-only)

- Леджер: последняя запись `20260704144458 invoice_insert_amf` (0058); всего 59; 0059 отсутствует ✓
- Таблицы `itinerary_contribution` нет ✓ · public-политик 101 ✓ · digest старых политик `2d22ab29c31568c7671abb44c3445da0` (= staging) ✓
- Бизнес-счётчики: quotation 0 · reservation 0 · itinerary_day 0 · payment 0 · invoice 0 · reservation_cost 0 · reservation_commission 0 · guide_cash 0 → **терять нечего; rollback тривиально безопасен** ✓

## 5. Apply

- Вызов: `apply_migration(project_id=urlwatjtibfloefdbizd, name=0059_itinerary_contribution)` с содержимым файла байт-в-байт.
- Результат: **`{"success": true}`** с первой попытки; ошибок не было; STOP-протокол не потребовался.
- Запись в леджере: **`20260706062803 0059_itinerary_contribution`**.

## 6. Post-apply verification (X6.0 §6) — все PASS

| Проверка | Ожидание | Факт | Статус |
|---|---|---|---|
| Леджер включает 0059, предыдущая запись 0058 | да | `20260706062803 0059_itinerary_contribution`; prev `20260704144458 invoice_insert_amf` | ✅ |
| Таблица `itinerary_contribution` | существует | существует | ✅ |
| CHECK-констрейнты | 4 (object_type/stage/status/days-array) | 4 | ✅ |
| UNIQUE | 1 | 1 | ✅ |
| Индексы | PK + unique + 2 = 4 | 4 | ✅ |
| Триггеры | touch · guard · audit | `audit_itinerary_contribution, itinerary_contribution_guard, itinerary_contribution_touch` | ✅ |
| Private-функции | 5 | 5 | ✅ |
| RPC `get_itinerary_readview` + grant | present; execute → authenticated (0039-паттерн) | present; grant подтверждён | ✅ |
| RLS новой таблицы | enabled, ровно 4 политики | enabled, 4 | ✅ |
| Public-политики | 101 → **105** (ровно +4) | 105 | ✅ |
| Digest 101 старых политик | неизменен `2d22ab29…` | `2d22ab29c31568c7671abb44c3445da0` — байт-в-байт | ✅ |
| `quotation_select` / `reservation_select` qual-md5 | `408a934978e883afce096fb85686fcf6` | оба совпадают | ✅ |
| Read-view smoke | null на неизвестном объекте, ноль утечки | null подтверждён | ✅ |
| Money-скан read-view | запрещённые ключи = 0 | RPC возвращает null (объектов нет); whitelist-структура RPC байт-идентична staging-версии, где F3.1C-матрица 78/78 PASS | ✅ |
| Бизнес-счётчики | идентичны pre-apply | 0 → 0 (все 8 таблиц) | ✅ |
| Contribution-строк | 0 | 0 | ✅ |

## 7. Rollback

Не потребовался. Rollback-блок остаётся в шапке 0059 (drop 4 policies → 3 triggers → 5 functions → table) и **безопасен, пока contribution-строк 0** (сейчас 0). Вторая линия — backup/PITR (подтверждён владельцем, §2).

## 8. Deployment guard status

- Схема production теперь **содержит** объекты 0059 — формальное условие guard'а (F4.0 §10) выполнено.
- Однако **push/deploy НЕ выполнялись и остаются запрещёнными** до отдельного явного ордера владельца. Origin по-прежнему отстаёт от локали на 38 коммитов.
- F5-UI по-прежнему не задеплоен и не wired; contribution-строки в production создать некому — статус-кво до deploy-решения.

## 9. Next recommendation

1. **Housekeeping-коммит этого отчёта** — отдельным GREEN-ордером (по протоколу X6.0 §5), сообщение: `docs: add production 0059 apply report`.
2. Далее по выбору владельца: подготовка отдельного deploy-решения (push/deploy F-ветки — своя X-фаза, свой RED-ордер) либо продолжение F-стадий на staging.

## 10. Acceptance checklist

- [x] Применена ровно одна миграция 0059, байт-в-байт из репо, SHA256 сверен
- [x] Явное RED-одобрение владельца + backup/PITR подтверждён + CHECKPOINT-GO
- [x] Ни одного другого изменения production; бизнес-данные нетронуты (0→0)
- [x] Существующие политики байт-неизменены (digest подтверждён)
- [x] Staging не фигурировал в фазе apply
- [x] No push / no deploy
- [x] No code / tests / calc / pricing / report / export changes
- [x] No secrets printed
- [x] Rollback-план актуален, не потребовался

---

*X6.1B complete. HARD STOP — коммит отчёта и любые следующие шаги только по отдельным ордерам владельца.*
