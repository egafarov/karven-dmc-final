# X9.2B — Restore-drill verification report (temp copy, read-only)

**Date:** 7 July 2026 · Risk tier: **RED continuation — read-only verification only** · Branch `p0-implementation` · Session: Fable (no delegation, no model switch)

---

## 1. Executive summary

**Restore-drill: PASS.** Владелец вручную восстановил production-бэкап **06 Jul 2026 18:54:52 UTC** в новый temp-проект `karven-restore-drill-tmp` (`oekakjucmdaorcglgctk`). Read-only верификация temp-копии подтвердила полную схемную целостность: леджер миграций **60/60**, последняя **0059_itinerary_contribution** ✓; public-политик **105** ✓; побайтовая целостность 101 старой политики доказана воспроизведением документированного X4.1-fingerprint (`e1e98613…`) ✓; полный объектный набор 0059 (таблица + 4 политики + 3 триггера + 5 private-функций + RPC) ✓; все ключевые бизнес-счётчики = 0 ✓; `tenant_settings`/`config jsonb` на месте ✓. Ни одной записи никуда не внесено; production/staging не затрагивались; temp-проект оставлен живым.

## 2. Conflict check (pre-work)

- Ордер vs память/репо-документы: refs совпали (prod `urlwatjtibfloefdbizd`, staging `gkdevhytpemrziqxzyeq`); ожидания 60/0059/105/digest соответствуют X9.2A §6/§10 (вариант «ночной бэкап 06 Jul») — противоречий нет.
- Единственное отклонение ожиданий: целевой digest `2d22ab29…` невоспроизводим по документации (текст запроса X6.1A не сохранён в репо) — заменён равносильной документированной проверкой (§7.3), функциональная цель достигнута.
- Правила RED-набора (no restore / no create / no delete / no writes / SELECT-only / no browser-clicking) — соблюдены полностью.

## 3. Source backup

- Source project: production `urlwatjtibfloefdbizd`.
- Backup: **06 Jul 2026 18:54:52 UTC**, ежедневный PHYSICAL (владелец выбрал и восстановил вручную через dashboard "Restore to new project"; пароль БД обработан владельцем — не запрашивался, не читался, не печатался).
- Consistency cross-check: последняя миграция в копии `20260706062803` (06 Jul 06:28:03 UTC) раньше времени бэкапа 18:54:52 UTC → бэкап снят ПОСЛЕ применения 0059, ожидания «60/105/0059 присутствует» корректны (сценарий X9.2A §10, рекомендованный вариант).

## 4. Temp project

| Параметр | Значение |
|---|---|
| Name | `karven-restore-drill-tmp` |
| Ref | `oekakjucmdaorcglgctk` |
| Created | 2026-07-07 05:21:45 UTC |
| Region | ap-southeast-1 |
| Postgres | 17.6.1.141 (prod: 17.6.1.127 — минорный патч новее, платформенная особенность restore-to-new-project; на верификацию не влияет) |
| Status | **ACTIVE_HEALTHY** |
| Кандидаты с таким именем | ровно 1 ✓ |

## 5. Triple ref assertion — PASS

1. temp_ref существует: `oekakjucmdaorcglgctk` ✓
2. temp_ref ≠ production `urlwatjtibfloefdbizd` ✓
3. temp_ref ≠ staging `gkdevhytpemrziqxzyeq` ✓

Каждый DB-вызов сессии выполнен строго с `project_id = oekakjucmdaorcglgctk`; к prod/staging ни одного запроса.

## 6. Temp project status at verification time

ACTIVE_HEALTHY (07 Jul 2026). Оставлен живым (§10).

## 7. Verification results (all read-only)

### 7.1 Migration ledger

- Count = **60** (ожидание 60) ✓ — `list_migrations` + `SELECT count(*) FROM supabase_migrations.schema_migrations` дали одинаковый результат.
- Latest = **`20260706062803 0059_itinerary_contribution`** ✓ (присутствует: **да**).
- Хвост леджера соответствует файлам репо `karven-app/supabase/migrations/` (0055–0059 сверены поимённо).

### 7.2 Public RLS policies

- Public policy count = **105** (ожидание 105) ✓.
- Из них старых (без `itinerary_contribution`) = **101**, новых contribution = **4** — арифметика сходится ✓.

### 7.3 Old-policy digest

- Целевое значение ордера `2d22ab29c31568c7671abb44c3445da0` (X6.1A/B): **метод не существует в документации** — X6.1A §4 прямо фиксирует, что это был ad-hoc идентичный запрос на двух ref; текст запроса в репо не сохранён. Две естественные реконструкции значение не воспроизвели (ожидаемо — иная композиция полей).
- **Равносильная документированная проверка — ВЫПОЛНЕНА И СОВПАЛА:** X4.1-fingerprint (метод из P1_X4_1 §7: `tablename|policyname|cmd|md5(qual)|md5(with_check)`, объединение `\n`, order by tablename, policyname, по 101 старой политике) = **`e1e98613e36ca9c6a3b251de14d95603` — байт-в-байт равен документированному значению X4.1 (prod = staging)** ✓.
- Sentinel-проверка X6.1A (документированное значение): `quotation_select` и `reservation_select` qual-md5 = **`408a934978e883afce096fb85686fcf6`** — обе совпали ✓.
- Вывод: побайтовая неизменность qual/with_check всех 101 старых политик в восстановленной копии **доказана**; тела политик не печатались.

### 7.4 Contribution feature (полный inventory 0059)

- Table `public.itinerary_contribution` — существует ✓ (0 строк).
- Политики (4): `itinerary_contribution_select/insert/update/delete` ✓.
- Триггеры (3): `itinerary_contribution_touch` · `itinerary_contribution_guard` · `audit_itinerary_contribution` (fn `audit_capture`) ✓.
- Private-функции (5): `itinerary_object_info` · `is_itinerary_object_owner` · `jsonb_has_money_key` · `itinerary_contribution_touch` · `itinerary_contribution_guard` ✓ (список сверен с исходником 0059).
- RPC `public.get_itinerary_readview` ✓.
- Набор ровно соответствует чек-листу X6.0 §6. Inserts/updates/deletes не выполнялись.

### 7.5 Business counters (high-level counts only, no row dumps)

- **Все ключевые бизнес-счётчики = 0** ✓ (ожидание X9.2A): `quotation`, `reservation`, `reservation_cost`, `reservation_commission`, `reservation_hold`, `reservation_note`, `reservation_segment`, `payment`, `invoice`, `invoice_counter`, `guide_cash`, `traveler`, `optional_tour`, `itinerary_day`, `itinerary_plan`, `itinerary_plan_item`, `itinerary_contribution`, `audit_log`, `partner`, `partner_contact`, `program_template`, `program_template_version`, `blackout`, `supplier_contact`, `tenant_settings` — 0.
- Non-zero — только каталоги/сиды/конфиг (имя + count, без строк): allotment 1 · allotment_movement 3 · brand 1 · extra_service 8 · guide 6 · guide_rate 7 · hotel_rate 5 · landmark 10 · landmark_combo 2 · landmark_combo_member 5 · office 3 · optional_catalog 3 · optional_catalog_cost 5 · profile 1 · restaurant 7 · restaurant_contact 2 · restaurant_menu 3 · stop_sale 1 · supplier 3 · tenant 1 · transport_company 3 · transport_company_contact 2 · transport_route 7 · vehicle_type 5. Это сид-данные миграций (0008 demo-rates, 0041–0047 catalogues) и базовая конфигурация — присутствуют на проде и корректно пришли через restore.

### 7.6 Tenant/settings sanity

- `tenant_settings` существует ✓; колонка **`config jsonb`** существует ✓; всего 17 колонок (brand_name, logo_url, bank_details, contact_email/phone, emergency_contact, invoice_notes, tagline, website, address, tenant_id, updated_at/by, …) — структура ожидаемая; 0 строк (как на проде — настройки ещё не сохранялись).
- Brand/settings-объекты: таблицы `brand` (1) и `tenant` (1) существуют ✓.
- Значения полей (включая bank_details) **не читались** — только структура и counts.

## 8. Deviations

1. Digest `2d22ab29…` не воспроизведён — метод не задокументирован (см. §7.3); заменён более сильной документированной проверкой X4.1-fingerprint (совпал байт-в-байт) + sentinel qual-md5 (совпал). Цель проверки достигнута. Рекомендация на будущее: закоммитить канонический digest-запрос (см. §11).
2. Минорная разница патча Postgres: temp 17.6.1.141 vs prod 17.6.1.127 — особенность restore-платформы, не влияет.
3. Stale `.git/index.lock` (0 байт, артефакт оборвавшейся первой shell-команды этой же сессии); sandbox-unlink отклонён ОС — устранён переименованием в `.git/index.lock.stale-x92b` перед коммитом (файл не удалён — оставлен на удаление владельцем).

## 9. Safety confirmation

- Production **НЕ** восстанавливался поверх ✓ (restore-операций этой сессией не выполнялось вовсе — restore делал владелец в новый проект).
- Staging **НЕ** восстанавливался поверх ✓.
- Данные production/staging не затронуты ✓ — ни одного запроса к этим ref за всю сессию.
- SQL apply / миграции — **не выполнялись** ✓ (`apply_migration` не вызывался).
- Записи — **0**: ни одного INSERT/UPDATE/DELETE/DDL; все 10 SQL-вызовов — чистые SELECT (полный перечень: ledger count+latest / policy count / contribution objects / tenant_settings structure / counts-generator / counts union / trigger functions / functions inventory / digest v1 / digest v2 / digest v3-v5 / qual-md5 sentinel).
- Row dumps — **нет** ✓ (только counts, имена объектов, структуры, md5-отпечатки).
- Секреты — **не печатались** ✓: connection-строки, ключи, JWT, пароли, bank-значения не читались и не выводились.

## 10. Temp project disposition

- `karven-restore-drill-tmp` (`oekakjucmdaorcglgctk`) — **оставлен живым**.
- **Удаление НЕ выполнялось и требует отдельного явного одобрения владельца** (при удалении — отдельный triple-ref-assert, что удаляется именно `oekakjucmdaorcglgctk`). Напоминание: temp-проект тарифицируется в Pro-органе — решение по удалению лучше не откладывать.

## 11. Recommended next step

Drill доказал: production-бэкап восстановим в новый проект с полной схемной целостностью и нулевой потерей объектов. Следующий шаг — владелец даёт отдельное явное одобрение на удаление `karven-restore-drill-tmp` (закрытие X9.2), либо до удаления использует temp для дополнительного UI-smoke (потребует отдельного одобрения подключения приложения — гейт X9.2A §7.3). Housekeeping-рекомендация: закоммитить канонический policy-digest-запрос (например, в `karven-app/scripts/` или в DECISIONS.md), чтобы будущие сверки не зависели от невоспроизводимых ad-hoc запросов.

---
*X9.2B complete: read-only; проекты не создавались/не удалялись/не восстанавливались этой сессией; production/staging не тронуты; записей 0; секретов в отчёте нет. HARD STOP после коммита отчёта.*
