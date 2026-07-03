# P1-X2 — Production migration pack 0052–0058: PLAN

**Date:** 3 July 2026 · Branch `p0-implementation` @ `c50c8fb` · **PLAN ONLY — ничего не применялось, production не тронут, код/миграции/RLS/данные не менялись.**
**PERMANENT HARD RULE:** все 7 миграций — authorization/config-only; ни одна не касается расчётов, totals, FX, 0038-нумерации. Если при будущем применении что-либо укажет на влияние на расчёты — **BLOCKER + STOP**.

## 1. Executive summary

**Result: ✅ PASS — план готов к owner-approval; блокеров нет.** Пакет переносит на production ровно то состояние авторизации/конфига, которое закрыто и верифицировано в B2.6 на staging и от которого уже зависит приложение (P1-A настройки требуют 0052; money-guards приложения рассчитаны на 0054–0058). Без пакета production-развёртывание любой версии приложения после P1-A невозможно, а разрыв staging↔prod дорожает с каждым этапом — поэтому пакет планируется ДО E/F/G (X1-рекомендация принята). Применение — только по отдельной будущей команде владельца, по одной миграции с чекпойнтом.

## 2. Current state

Staging (`gkdevhytpemrziqxzyeq`): 0052–0058 применены (live-подтверждено в X1: 101 политика, 3 private-helper'а, deny-DELETE payment/invoice). Production (`urlwatjtibfloefdbizd`): **не тронут**; в этом плане не выполнялось ни одного production-запроса. B2/D1 закрыты; X1 = PASS with residuals. Регресс-гейт на момент плана: 478/478 · build ✅ · lint 0 errors/39 прежних warnings; tracked clean. Из пакета исключены все резидуалы (§11).

## 3. Migration inventory (по файлам, read-only инспекция 3 июля 2026)

| # | Файл | Категория | Объекты | Rollback в шапке | Зависимости | Риск | Smoke после apply |
|---|---|---|---|---|---|---|---|
| 0052 | settings_production_config | config-columns (additive) | `tenant_settings.config jsonb default '{}'`, `brand.stamp_url text`, `brand.show_stamp bool default false`; **RLS/политики не меняются** | Нет блока (additive `if not exists`); откат = `drop column` — **с потерей введённого конфига**, см. §9 | Нет | **LOW** | Колонки существуют; Settings-страница рендерится; пустой config ⇒ поведение приложения не меняется |
| 0053 | g1_subtree_visibility | RLS replace (20 политик: 10 select + 10 write на 10 G1-таблицах: allotment, allotment_movement, hotel_rate, partner, partner_contact, program_template, program_template_version, stop_sale, supplier, supplier_contact) | Только политики; предикаты → `auth_can_see_office`/`auth_can_manage_office` (helpers существуют с 0032-эры) | ✅ полный DDL-loop + md5-верификация старых предикатов | Требует helpers 0032 (на проде есть — batch2) | **MEDIUM** (сужение видимости master/finance до своего поддерева — принятое Q6) | Каталоги открываются; master/finance видят своё поддерево; чужой root-офис невидим |
| 0054 | deny_delete_payment_invoice | deny-DELETE (split FOR ALL → INSERT+UPDATE байт-идентичные; DELETE отсутствием политики) | 4 политики payment/invoice | ✅ точный DDL | Нет | **MEDIUM** (первое money-ограничение; проверить, что прод-приложение не делает DELETE — наше не делает: void/cancel = UPDATE) | Void payment работает; cancel invoice (0038 RPC) работает; DELETE запрещён даже admin |
| 0055 | phase_gate_cost_commission | helper + phase-gate (создаёт `private.auth_can_edit_money(uuid)` SECURITY DEFINER; 6 verb-политик cost/commission) | 1 функция + 6 политик | ✅ точный DDL + drop function | **Prod DB TimeZone должен быть UTC** (иначе current_date ≠ app-today — preflight-проверка §5) | **MEDIUM-HIGH** (пост-стартовый lockout для regular — задумано; ошибочный lockout = операционный сбой) | Helper существует; pre-start regular пишет cost; post-start regular заблокирован, AMF пишет |
| 0056 | guide_cash_delete_amf | role-gate DELETE (split; INSERT/UPDATE байт-идентичны) | 3 политики guide_cash | ✅ точный DDL | Нет | **LOW** | Regular добавляет/правит gc; ✕ (delete) только AMF |
| 0057 | payment_rls_mirror | phase-gate INSERT (null-safe resolve через invoice_id) + AMF-gate UPDATE | 2 политики payment | ✅ точный DDL | **ТРЕБУЕТ 0055** (`auth_can_edit_money`) — жёсткая зависимость | **MEDIUM-HIGH** (запись клиентских платежей — критичный путь; via-invoice insert обязан работать) | Pre-start regular записывает клиентский платёж (в т.ч. со страницы инвойса); post-start только AMF; void только AMF; DELETE всё ещё запрещён |
| 0058 | invoice_insert_amf | role-gate INSERT (UPDATE сознательно НЕ трогается — derived paid/sent под RLS плательщика; DELETE остаётся запрещён; 0038 не тронут) | 1 политика invoice | ✅ точный DDL | Логически после 0054 (форма insert-политики) | **MEDIUM** (выпуск инвойса = AMF; regular открывает существующий — app-путь idempotent-open сохранён) | AMF выпускает инвойс, номер по 0038-цепочке; regular открыть может, выпустить нет; syncInvoicePaidStatus (regular pre-start payment → invoice paid) работает |

Все 7 — **authorization/config-only**: ни расчётов, ни данных, ни триггеров, ни grants (подтверждено текстом файлов и B2-верификациями). Calculation-freeze риск: **не обнаружен**.

## 4. Dependency & order analysis

**Единственный безопасный порядок: 0052 → 0053 → 0054 → 0055 → 0056 → 0057 → 0058** (хронология staging). Жёсткая зависимость одна: **0057 после 0055** (иначе `auth_can_edit_money` не существует — payment INSERT-политика сломает запись платежей на уровне ошибки функции). Мягкие: 0054 до 0057/0058 (они предполагают split-форму политик); 0052 первой (приложение P1-A читает config). Перестановки не допускаются — нет причин и есть риски. Дробить миграции не нужно (каждая атомарна, BEGIN…COMMIT). **Чекпойнт-точки: после 0052 (конфиг-ярус), после 0054 (первый money-deny), после 0055 (helper+фаза), после 0057 (платёжный путь) — на этих точках обязательная owner-пауза со smoke; 0053/0056/0058 — обычный чекпойнт.**

## 5. Preflight checklist (до любого касания production)

1. **Письменное owner-одобрение** пакета (ответы PMP-Q1…Q9) + отдельная команда «apply».
2. **Maintenance window** согласован (минимальная активность офисов; AZ+GE рабочие часы избегать).
3. **Full backup + PITR-точка** подтверждены на проде (снапшот и точка восстановления зафиксированы в протоколе ДО первого apply).
4. Снапшоты «до»: список применённых миграций; полный дамп `pg_policies` (schemaname='public'); список функций схемы `private`; `relrowsecurity` по таблицам; row counts затрагиваемых таблиц (tenant_settings, brand, 10 G1-таблиц, payment, invoice, reservation_cost, reservation_commission, guide_cash).
5. **Drift-проверка:** прод-политики соответствуют ожидаемому до-0052 состоянию (сравнить с policySpec-историей / pre-B2 снапшотом B2.1); любой ручной дрейф = STOP до анализа.
6. **`show timezone` = UTC** на проде (паритет current_date ↔ app-today для 0055/0057). Не UTC = STOP-and-ask.
7. Совместимость версии приложения: прод-деплой приложения планируется ПОСЛЕ пакета (текущий прод-код старой эры не делает DELETE payment/invoice и не читает config — но зафиксировать фактическую прод-версию в протоколе).
8. Rollback-план под рукой (§9), исполнитель знает стоп-критерии.
9. **Прод-персоны для smoke** определены владельцем (PMP-Q6): минимум admin + 1 regular; реальные данные пользователей в отчёты не попадают (только роли/офисы).
10. Подтверждено отсутствие критических операций в окне (незакрытые инвойсы «в полёте», массовые записи платежей).

## 6. Production apply protocol (план будущего исполнения)

По одной миграции, строго §4-порядок. Цикл на каждую: (a) объявить шаг владельцу; (b) apply единственного файла; (c) верификация объектов + policy count по матрице §7; (d) read-only smoke; (e) записать before/after снапшот политик затронутых таблиц; (f) **owner-чекпойнт: continue / hold / rollback**. Никаких batch-apply «вслепую», никакого DML кроме DDL самих миграций, каждый шаг логируется в протокол-документ. Секреты/connection strings в протокол не пишутся.

## 7. Verification matrix (после каждой миграции)

**0052:** SQL — 3 колонки существуют с верными default'ами; счётчик политик НЕ изменился; row counts tenant_settings/brand не изменились. App — Settings рендерится, значения читаются (пустой config = прежнее поведение). Rollback-ready: да (drop columns — только пока config пуст).
**0053:** SQL — у 10 таблиц предикаты = can_see/can_manage (md5-сверка с ожиданиями из файла); политик по-прежнему 2/таблица. Persona — master/finance GE видят GE(+AM), не видят AZ; regular — свой офис; admin — всё. Rollback-ready: да (DDL-loop в шапке).
**0054:** SQL — payment/invoice: {select, insert, update}, DELETE-политики нет; предикаты insert/update = старому write-md5. App — void платежа (UPDATE) и cancel инвойса (0039 RPC) работают; DELETE dry-run в транзакции с ROLLBACK — 0 строк даже под admin-персоной. Rollback-ready: да.
**0055:** SQL — `private.auth_can_edit_money` существует (security definer, search_path=public); cost/commission по 4 политики (select+3 verbs). Persona — pre-start regular INSERT cost = PASS; post-start regular = DENY; finance post-start = PASS (все — BEGIN…ROLLBACK dry-run). Rollback-ready: да.
**0056:** SQL — guide_cash {select, insert, update, delete}; delete-предикат содержит AMF-массив; insert/update = старый md5. Persona — regular INSERT/UPDATE PASS, DELETE 0 строк; finance DELETE 1 строка (dry-run rollback). Rollback-ready: да.
**0057:** SQL — payment_insert содержит null-safe coalesce-резолв + can_edit_money; payment_update — AMF; DELETE отсутствует. Persona — pre-start regular INSERT (и напрямую, и via invoice_id) PASS; post-start regular DENY; UPDATE regular DENY / finance PASS (dry-runs). Rollback-ready: да (0055-helper остаётся).
**0058:** SQL — invoice_insert AMF; invoice_update НЕ изменился (md5 = до-пакетному); DELETE отсутствует; 0038-триггер/counter на месте. Persona — regular INSERT DENY, finance INSERT PASS c корректным номером (dry-run с ROLLBACK — контроль непрерывности counter как в B2-верификации); сценарий derived-status: regular pre-start платёж → invoice paid = PASS. Rollback-ready: да.

## 8. Full post-pack smoke QA (read-only приоритет)

Логин admin и regular; рендер: dashboard, settings, reports (+наличие кнопок Export all/by-office для admin; у regular нет фин-колонок), quotations, reservation card, invoice page; контролы по ролям: Record payment (заблокирован post-start для regular), void (AMF), cost/commission формы (phase), gc ✕ (AMF), Issue invoice (AMF). Всё перечисленное — чтение DOM/доступность контролов, **ноль записей**. Если владелец захочет write-smoke — только по отдельному одобренному fixture-плану (тестовый tenant/бронь, in-transaction dry-runs как в B2-методике).

## 9. Rollback plan

Каждая миграция 0053–0058 несёт в шапке **точный до-миграционный DDL** (verified byte-identical на момент создания) — откат одной миграции = выполнить её блок + верифицировать md5/наборы политик по указаниям в том же блоке. **Порядок отката — строго обратный (0058→…→0052) и только до последней применённой.** Особенности: 0057-откат не удаляет helper (он от 0055); 0055-откат удаляет helper — валиден только ПОСЛЕ отката 0057 (иначе payment_insert ссылается на несуществующую функцию — поломка записи платежей). 0052-откат (`drop column`) **опасен после того, как владелец ввёл конфиг** — тогда только restore-путь. Когда откат безопасен: сразу после apply в окне, до пользовательских записей. Когда опасен: спустя время/после записей — предпочесть PITR-restore на точку §5.3. После любого отката: пере-снять pg_policies, прогнать §7-верификацию соответствующего шага, smoke. **Стоп-критерии:** любой FAIL §7, любая ошибка apply, неожиданное число политик, ошибка функции в предикате, жалоба на запись платежей → STOP, ничего не чинить на живую, owner-эскалация, решение rollback/restore/hold. Все решения — за владельцем.

## 10. Risk register

| Риск | Уровень | Митигация |
|---|---|---|
| 0052 config/schema (additive) | **LOW** | if not exists; пустой config = прежнее поведение; откат прост до ввода данных |
| 0053 policy-replace дрейф (прод-политики ≠ ожидаемым «до») | **MEDIUM** | Preflight-drift-check §5.5 + md5-сверки; STOP при дрейфе |
| Money-write lockout 0054–0058 (легитимный сотрудник заблокирован в сезон) | **MEDIUM-HIGH** | Чекпойнты §4; персона-smoke каждого шага; мгновенный rollback-DDL |
| Helper-зависимость 0055→0057 | **HIGH при нарушении порядка** | Жёсткий порядок §4; проверка существования функции перед 0057 |
| TZ-паритет current_date (0055/0057) | **MEDIUM** | Preflight `show timezone`=UTC; иначе STOP-and-ask |
| Invoice UPDATE residual (широкий can_see) | **INFO (принят)** | App-guard; задокументирован; вне пакета |
| Прод-персоны ≠ staging-персонам | **MEDIUM** | PMP-Q6: владелец определяет прод-smoke-набор; матрица переснимается на проде |
| Rollback 0052 после ввода конфига | **MEDIUM** | PITR-точка обязательна; порядок отката §9 |
| Совместимость версии прод-приложения | **LOW-MEDIUM** | §5.7: прод-код деплоится после пакета; фиксация версии в протоколе |
| Calculation-логика | **не обнаружен** | Все файлы authorization/config-only; freeze-контроль в каждом шаге |

## 11. Out-of-scope (исключено из пакета явно)

Invoice UPDATE redesign · guide_cash archived-lock (0037-расширение) · audit_log G3 (B2.4) · catalogues G4 (B2.5) · любая чистка/правка production-данных · D1 report/export-изменения (это код приложения, не БД; деплой приложения — отдельное решение) · E/F/G фичи · новые миграции.

## 12. Required owner decisions — PMP-Q1…Q9

**PMP-Q1** — Утвердить скоуп пакета: ровно 0052–0058, ничего сверх? **PMP-Q2** — Подтвердить: production не трогается до отдельной команды «apply»? **PMP-Q3** — Подтвердить обязательность full backup + PITR-точки до первого шага? **PMP-Q4** — Подтвердить требование maintenance window (и указать удобное окно)? **PMP-Q5** — Подтвердить протокол «по одной миграции + owner-чекпойнт после каждой»? **PMP-Q6** — Определить прод-smoke-персоны (какие admin/regular аккаунты использовать; создавать ли выделенного smoke-пользователя)? **PMP-Q7** — Подтвердить: во время smoke никаких деструктивных прод-записей (write-тесты только по отдельному fixture-плану)? **PMP-Q8** — Подтвердить rollback-стандарт §9 (header-DDL → PITR-restore как эскалация)? **PMP-Q9** — Последовательность: E/F/G-планирование может идти ПОСЛЕ утверждения этого плана, но ДО фактического применения на прод (рекомендую), или сначала применить пакет?

## 13. Acceptance checklist

- [x] Инвентарь 7 миграций с категориями/объектами/рисками/smoke — полон (§3)
- [x] Rollback-блоки смаппированы; порядок и опасные случаи описаны (§9)
- [x] Preflight из 10 пунктов (§5); apply-протокол (§6); верификационная матрица (§7); post-pack smoke (§8)
- [x] Risk register (§10); out-of-scope (§11); PMP-Q1…Q9 (§12)
- [x] Production не тронут (ни одного prod-запроса); staging — без обращений в X2; код/миграции/RLS/данные не менялись; расчёты не тронуты
- [x] Регресс-гейт: 478/478 · build · lint 0 errors; tracked clean

## 14. Final recommendation

**A — после утверждения и коммита X2-плана идти к E-плану, applying отложить** до момента, когда владелец решит открывать production (перед прод-деплоем приложения). Обоснование: пакет полностью подготовлен и «заморожен» этим планом — риск разрыва задокументирован и управляем; фактический apply имеет смысл совмещать с решением о прод-версии приложения (§5.7), а планирование E не зависит от прод-БД. Вариант B (применить сейчас) валиден, если владелец хочет закрыть HIGH-риск немедленно — протокол готов. C (docs-sync) — дешёвый попутный ордер, не конкурирует.

**HARD STOP.** План создан. Ничего не применялось и не закоммичено. Production не тронут. E/F/G не начаты. Жду решений владельца по PMP-Q1…Q9.
