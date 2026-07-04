# P1-X4.0 — Production apply preflight (pack 0052–0058): Report

## 1. Executive summary

**Result: ✅ PASS — READY AFTER OWNER INPUTS.** Production проинспектирован **строго read-only** (list_migrations + 3 SELECT; ни одной записи/DDL): леджер заканчивается ровно на `reservation_note` (0051), **ни одна миграция пакета не применена — дрейфа нет**; TimeZone = **UTC** (паритет current_date для 0055/0057 подтверждён); все 9 затрагиваемых таблиц существуют; pre-pack состояние точно ожидаемое (config/stamp-колонок нет; `auth_can_edit_money` отсутствует; у всех money/G1-таблиц старая пара select+write(ALL); всего 93 политики). **Прод практически пуст** (0 строк во всех бизнес-таблицах; 3 seed-supplier'а; 1 auth-пользователь) — риск применения низкий. Пакет локально целостен (ровно 0052–0058, без правок, без 0059+). Регресс-гейт зелёный. Технических блокеров нет; до X4.1-apply нужны только owner-inputs §10.

## 2. Environment

Branch `p0-implementation` @ `9ff5ae0` (Stage E закрыт). Tracked clean (Windows-git авторитетно; sandbox-mount выдал ложный stale-снапшот — задокументировано §13, к git-истине отношения не имеет). Untracked: 22 ожидаемых (category-2 + B2-черновик + prototype_audit/). Регресс-гейт: **495/495** · build ✅ · lint 0 errors / 38 warnings (без новых).

## 3. Scope discipline

Read-only preflight: **ноль production-записей** (только list_migrations + 3 SELECT) · ноль staging-записей (staging в X4.0 не трогался — референс взят из live-verified X1) · миграции не применялись/не создавались/не редактировались · RLS не менялись · код/тесты/package не менялись · **calculation logic touched: No** · deploy не было · ничего не закоммичено · F/G не начаты.

## 4. Migration pack inventory — соответствует X2, дрейфа нет

Локально ровно 7 файлов 0052–0058 (byte-размеры: 868 / 4472 / 3169 / 5426 / 2563 / 3250 / 2305); `git diff` по migrations/ пуст (содержимое = закоммиченному, которое инспектировалось в X2); **0059+ не существует**. Категории подтверждены X2-инспекцией текста: 0052 config-columns (additive) · 0053 RLS-replace 20 политик G1 · 0054 deny-DELETE split · 0055 helper `auth_can_edit_money` + phase-gate · 0056 gc-DELETE AMF · 0057 payment mirror (**зависит от 0055**) · 0058 invoice INSERT AMF. Расчётов/тоталов/pricing/report-формул — ни в одном файле. Rollback: 0053–0058 несут точный header-DDL (по 1 ROLLBACK BLOCK); 0052 — additive без блока (откат = drop columns, опасен после ввода конфига → PITR-путь, X2 §9). Порядок строго 0052→0058.

## 5. Production read-only findings (`urlwatjtibfloefdbizd`)

**Леджер:** 52 применённых миграции, последняя `reservation_note` (0051) — пакет НЕ применён, ручного дрейфа схемы пакета нет ✓. **TZ/дата:** `TimeZone=UTC`, current_date `2026-07-04` = app-UTC-today ✓ (0055/0057-паритет). **Таблицы:** все 9 затрагиваемых существуют ✓. **Pre-pack маркеры:** `tenant_settings.config` — нет (0) ✓; `brand.stamp_url/show_stamp` — нет (0) ✓; private-хелперы: auth_can_see/manage_office, auth_role/office/tenant, audit_capture, block_archived_edit, next/set_invoice_number, archive_due_reservations — **auth_can_edit_money отсутствует** ✓ (появится в 0055). **Политики:** всего 93; у всех целевых таблиц пакета (payment, invoice, reservation_cost, reservation_commission, guide_cash, tenant_settings, brand + 10 G1-таблиц выборочно: allotment/hotel_rate/partner/supplier/stop_sale/program_template) — ровно старая пара `*_select(SELECT) + *_write(ALL)` ✓ — точное «до»-состояние для header-rollback-сверок. **Row counts:** reservation/quotation/partner/invoice/traveler/payment/audit_log/cost/commission/guide_cash = **0**; supplier = 3 (seed 0008); auth.users = 1 (только количество — без email/паролей). **Реальных бизнес-данных нет** ⇒ HIGH-риск «живые данные под пакетом» не актуален; блокировки не требуется. **Записей в прод не выполнялось** — подтверждаю.

## 6. Staging reference (`gkdevhytpemrziqxzyeq`, live-verified в X1, без обращений в X4.0)

Леджер до `invoice_insert_amf` (0058) включительно; 101 политика; 3 money-хелпера (`auth_can_see_office`, `auth_can_manage_office`, `auth_can_edit_money`); 0 DELETE-политик на payment/invoice — целевое «после»-состояние, к которому пакет приводит прод (93 + 8 = 101: +2 verb-split payment/invoice в 0054… итоговую сверку по числу и предикатам делает §7-матрица X2 на каждом шаге X4.1).

## 7. Regression gate

`npm test` ✅ **495/495** · `npm run build` ✅ · `npm run lint` ✅ 0 errors / 38 warnings (≤38, новых нет).

## 8. Calculation freeze

Все 7 файлов пакета — authorization/config-only (X2-инспекция текста + X4.0 повторная сверка целостности); прод-инспекция никаких расчётных объектов не касалась; кодовая база не менялась. Freeze intact.

## 9. Security / discipline

Секреты не читались/не печатались (auth.users — только count); connection strings не использовались (MCP by ref); cookies/env/скриншоты не создавались; ничего не закоммичено.

## 10. Owner inputs required before X4.1 (фактический apply)

**X4-Q1 Maintenance window:** дата/время (TZ), длительность (~30–45 мин с чекпойнтами), кто на связи. **X4-Q2 Backup/PITR:** подтвердить снятие full backup + фиксацию PITR-точки до первого шага (проверить план проекта — доступен ли PITR; иначе pg_dump-путь) и приемлемость restore-эскалации. **X4-Q3 Протокол:** подтвердить «по одной миграции + ваш чекпойнт после каждой; STOP при любом отклонении». **X4-Q4 Smoke-персоны:** на проде сейчас 1 auth-пользователь — указать, годится ли он как admin-смоук; создавать ли (вами, не мной) минимального regular для роле-смоука, или ограничиться admin+SQL-персонацией read-only. **X4-Q5 Smoke-правила:** подтвердить read-only смоук (никаких деструктивных записей; write-тесты — только отдельным fixture-планом). **X4-Q6 Rollback:** подтвердить стандарт header-DDL → PITR-эскалация; принять, что 0052-откат после ввода конфига = только restore. **X4-Q7 Деплой приложения:** подтвердить, что прод-деплой кода — отдельное решение ПОСЛЕ пакета (в X4.1 деплоя нет). *(Примечание: прод пуст — окно/backup формально почти безрисковы, но протокол X2 соблюдаем полностью.)*

## 11. Apply recommendation

**READY AFTER OWNER INPUTS (X4-Q1…Q7).** Технических блокеров нет: дрейфа нет, TZ ок, pre-pack состояние эталонное, данные отсутствуют, rollback-материал готов. После ваших ответов X4.1 может исполняться немедленно.

## 12. Proposed X4.1 protocol (сводка, полный — X2 §5–§9)

Preflight-снапшоты «до» (леджер/pg_policies/functions/row counts — §5 уже даёт базу) → 0052 → верификация+смоук+чекпойнт → 0053 → … → 0058 → post-pack сверка с §6-эталоном (101 политика, 3 хелпера, 0 DELETE-политик payment/invoice, predicates-md5 по матрице X2 §7) → финальный read-only смоук → отчёт. Никаких batch-apply, никакого DML, деструктивных смоуков нет.

## 13. Known limitations / residuals

Sandbox-mount периодически отдаёт stale git-снимок (ложные D/M) — все git-проверки X4.0 выполнены нативным Windows-git; на репо не влияет, но фиксирую для будущих сессий · staging в X4.0 не перепроверялся живьём (X1-данные свежие, вчера-сегодня) · прод-приложение (deploy) — вне скоупа · прочие резидуалы — без изменений (X1 §7).

## 14. Acceptance checklist

- [x] Пакет ровно 0052–0058, без правок, без 0059+, категории/rollback/порядок = X2
- [x] Прод: леджер @0051, пакет не применён, дрейфа нет; TZ=UTC; таблицы/хелперы/политики — точное pre-pack; row counts сняты; auth.users — только count
- [x] Ноль прод-записей · ноль staging-записей · миграции не применялись · RLS не менялись
- [x] 495/495 · build · lint 0 err/38 warn · код/тесты/package не менялись · расчёты не тронуты
- [x] Owner-inputs X4-Q1…Q7 сформулированы; рекомендация READY AFTER OWNER INPUTS
- [x] Ничего не закоммичено · deploy не было · F/G не начаты

**HARD STOP.** Ничего не применялось и не закоммичено. Production — только чтение. Жду ваших ответов X4-Q1…Q7 и отдельной команды на X4.1.
