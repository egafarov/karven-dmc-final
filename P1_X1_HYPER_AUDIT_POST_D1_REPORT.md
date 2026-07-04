# P1-X1 — Project-wide Hyper-Audit (post P0 + P1-A + B1 + B2 + D1)

## 1. Executive summary

**Result: ✅ PASS with residuals.** Ветка готова к следующему этапу планирования; блокеров нет. Все закрытые вехи держатся: регресс-гейт зелёный (478/478 / build / lint 0 errors), tracked-дерево чисто, расчётная логика не изменялась ни одним пост-D1 действием, staging-RLS в задокументированном B2-состоянии (проверено live), production не тронут. Имплементацию держать на паузе до утверждения следующего плана. Рекомендация — **вариант B: сначала план production-migration-pack (0052–0058)**, затем следующий master-этап (обоснование в §9).

## 2. Environment

Branch `p0-implementation` @ `c50c8fb` (docs: add D1 final export QA report). `npm test` ✅ **478/478** (51 файл) · `npm run build` ✅ · `npm run lint` ✅ 0 errors / 39 прежних warnings. Git tracked clean до и после аудита; `git diff` пуст (аудит ничего не менял). Staging — только чтение (2 SELECT-запроса + list_migrations). **Production touched: No. Dependencies: No. Calculation logic touched: No.**

## 3. Milestone map (границы коммитов)

**Prototype/Waves** … `92c703a` (ignore _capture) → **P0** `1340c96`…`0f533c6` (P0-3 CSV, P0-2 header, P0-1 hotel options, wrap-up) → **P1-C** `e9b29ed` → **P1-A** `f0ea38d`…`096d46d` (FX config, defaults, markup/leaders, brands+stamps, numbering, A5 QA) → **B1** `4190c5e` (+P0-4 recheck `8856e82`) → **B2** `f2d1c27`…`e632019` (policy snapshot, 0053 G1, money-write specs, 0054–0058, app guards, финальный свип — закрыт) → **D1** `54002a5`…`c50c8fb` (spec freeze, UI-фильтры/сводки, export spec, all/filtered CSV, grouped CSV, финальная QA — закрыт).

## 4. Audit method

Агенты: 2 read-only Explore-суб-агента (app-workflow свип; docs/backlog консистентность) + основной аудитор (git-гигиена, RLS/live-staging, calc-freeze, reports/exports, production readiness, QA-coverage — на базе полных верификационных данных сессии). MCP: Desktop Commander (git/тесты read-only), Supabase MCP **staging read-only** (policy count/helpers/DELETE-политики + список миграций), браузер в этом аудите не понадобился (свежие D1.3.4-результаты с того же HEAD). Ограничения: суб-агентские workflow-находки — кандидатные UX-наблюдения (код-уровень, без браузерной верификации каждого пункта); admin headless-cookies истекли (известное, принятое).

## 5. Findings by area

**A. Git/artifact hygiene — PASS.**
INFO: tracked clean; история границ коммитов чистая (каждый слайс = 1 коммит с точным сообщением). 75 untracked = 74 отчёта/плана (.md) + `prototype_audit/` (внутри gitignored `_capture/` с cookies/QA-скриптами — в игноре, root `.gitignore` покрывает). Секретов/cookies/.env в tracked-истории нет; `.env.example` — шаблон без значений.
LOW: в корне репо исторически закоммичены brand-ассеты прототипа, включая `stamp_intersg.png` (реальная печать) и логотипы — приложение их не использует (штампы берутся из brand-настроек A4); при публикации репо наружу — вычистить отдельным owner-решением.
LOW: 74 untracked дока в корне — рабочая практика принята, но объём растёт; кандидат на будущую упорядочку (папка docs/ или коммит одобренных).

**B. Security / RLS / authorization — PASS (live-verified).**
INFO: staging сейчас: **101 policy / 48 таблиц / 3 private-helper'а / 0 DELETE-политик на payment+invoice** — ровно policySpec-состояние B2.6. Миграции применены по `invoice_insert_amf` (0058) включительно. Полный B2-свип (7 персон × 11 доменов, HQB-изоляция, money-CRUD фазы, deny-DELETE даже для admin, helper-parity) — закрыт `e632019`; пост-B2 изменения (D1) политики не трогали (guard-diff каждого слайса пуст). B1 users/roles (ban/reactivate, матрица) закоммичены и покрыты. canP-стрип отчётов/экспортов доказан на уровне байтов и HTML-payload (D1.3.4: gated-заголовков нет даже в HTML non-canP).
Резидуалы (все owner-gated, задокументированы, приняты): invoice UPDATE — RLS-зеркало отложено навсегда до redesign derived-status (syncInvoicePaidStatus работает под RLS плательщика; app-guard есть); guide_cash без 0037 archived-lock триггера (audit есть); audit_log G3-scoping (B2.4); catalogues G4 (B2.5, design-closed); reservation_segment смешанные колонки — STOP-and-ask пин. Ни один не блокирует планирование. → **MEDIUM (совокупно, управляемо)**.

**C. Finance / calculation freeze — PASS.**
INFO: pl.ts / balance.ts / lines.ts / optionals.ts / pricing/** / rates/** / FX-config / 0038 — ноль изменений за всю D1-серию (guard-diff каждого слайса + сейчас: рабочее дерево ≡ HEAD; в D1-коммитах эти пути не фигурируют — проверено по show --name-only каждого коммита в housekeeping'ах). Отчёт/экспорт используют только уже посчитанные rows/visible/T/Tv/GroupSummary; grouping.ts — ноль импортов; сериализаторы — чистые эхо-функции (unit-тест «Total row echoes passed-in totals — not recomputed»); SQL-агрегаций не появилось (страница делает те же batch-SELECT'ы + map, агрегация в JS от готовых строк). Скрытых пересчётов не обнаружено. Baseline D1.1 (75,361/9,019/351/66,693/88.5%/6,600/8,430; 7/5 строк) держится от D1.1 до D1.3.4 в payload-байтах.

**D. Reports / exports — PASS.**
INFO: D1.2 UI (status/partner/AR/AP-canP фильтры, сортировка, by-month/by-partner сводки, G7-бейдж, End) + D1.3 экспорты (all байт-стабильный; filtered только при фильтрах, `_filtered`; by-month/by-partner от GroupSummary; by-office canP-only неизменен) — все инварианты повторно подтверждены в D1.3.4. Имена файлов — по замороженной конвенции.
LOW (принятые): ±1 USD display-округление групп; «7 of 7 (filtered)» при sort-only; скученность кнопок шапки (6 кнопок) — UI-polish бэклог.

**E. App workflow (суб-агентский свип; кандидатные UX-наблюдения, не дефекты) — PASS with backlog.**
MEDIUM: сквозные пункты с наибольшей операционной ценой: нет undo/correction-путей (invoice после send — только cancel+reissue; payment void без «частичного реверса»; cost/commission — только delete+recreate с reason); нет bulk-операций (travelers import, payments import); нет глобального поиска по коду/партнёру; списки без серверной пагинации (дашборд грузит всё — деградация на больших объёмах); variance_reason свободным текстом (загрязнение аудита).
LOW: quotation нельзя удалить (только Lost — задумано, но нет cleanup-пути для тестовых); нет version-compare у квот; нет «duplicate reservation»/cost-шаблонов; сброс пароля пользователю — только через админа; FX-дефолты только tenant-wide. Существенная часть совпадает с уже записанным Phase-4/P2 бэклогом (Work Queue, Partners CRM v2, finance dashboard). Блокеров нет — материал для приоритизации E/F/G.

**F. Production readiness — NOT READY (ожидаемо), план нужен.**
HIGH (не блокер планирования, но главный производственный риск): production-БД не получала миграций серии 0052–0058 (FX/settings config; G1 subtree; deny-DELETE; phase-gate; guide_cash AMF; payment mirror; invoice INSERT AMF). До любого production-развёртывания обязателен отдельный пакет-план: строгий порядок 0052→0058 (0055 создаёт helper, используемый 0057), pre-flight снапшот политик, полный backup + point-in-time, ROLLBACK-блоки (в каждом файле уже написаны), smoke-набор персон на проде, окно и владелец-подтверждение на каждый шаг. Также производственный profile/persona-набор отличается от staging — QA-матрицу переснять.

**G. Docs / backlog consistency (суб-агент) — PASS with notes.**
MEDIUM: `OWNER_DECISIONS_LOG.md` не пополнялся решениями B2- и D1-серий (канонические правила осели в karven-app/DECISIONS.md и верификационных отчётах) — рекомендуется однократная синхронизация отдельным docs-ордером.
LOW: PROJECT_ROADMAP.md (26 Jun) и KNOWN_LIMITATIONS_BEFORE_ALPHA.md описывают до-P0/до-D1 состояние — пометить как исторические или обновить. Противоречий между стратегическими доками не найдено; 70+ верификационных отчётов взаимно согласованы.

**H. Test/QA coverage — PASS with gaps.**
INFO: 478 unit-тестов: расчёты (pricing/rates/pl/balance/lines/optionals), спеки-снапшоты RLS (policySpec/moneyWriteSpec с drift-guard), guards, grouping/exportCsv (заголовки, стрип, эхо, инъекции), numbering, capabilities. Браузер-QA: reports/exports (обе роли), документы, B2-свипы. SQL-QA: 7-персонные матрицы, helper-parity, rollback-дисциплина.
MEDIUM: нет автоматизированных e2e (браузерные проверки — ручные скрипты в _capture, не в CI); server actions не покрыты unit (только guards выделенные); RLS-матрица не перепрогоняется автоматически (policySpec ловит структурный дрейф, но не поведенческий). Будущие гейты: закрепить «полный CSV байт-равен baseline» как обязательный тест-гейт D-серии; персистентный e2e-набор перед production.

## 6. Calculation freeze — явное заключение

Во время аудита расчётные файлы не менялись (read-only; дерево ≡ HEAD). Formula-риск не обнаружен: ни один D1-коммит не касался защищённых путей; отчёты/экспорты сериализуют только уже посчитанные значения; групповые CSV — только GroupSummary; скрытых SQL-агрегаций/пересчётов из source-таблиц нет. **Freeze intact.**

## 7. Residual risk register

| Резидуал | Риск | Митигация сейчас | Owner-статус | Рекомендация | Блокирует планирование? |
|---|---|---|---|---|---|
| Production migration pack 0052–0058 не применён | HIGH (для прод-запуска) | Прод не трогаем; ROLLBACK-блоки готовы | Deferred (Q8/Q9) | Отдельный план-ордер (§9) | Нет |
| Invoice UPDATE RLS-зеркало | MEDIUM | App-guard + can_see RLS; derived-status под RLS плательщика | Deferred навсегда до redesign | Redesign-слайс при E/F | Нет |
| guide_cash без 0037-lock | LOW | Audit-триггер есть; DELETE = AMF | Backlog принят | Мини-миграция по команде | Нет |
| audit_log G3 / catalogues G4 | LOW | Не money-данные; G4 design-closed | B2.4/B2.5 backlog | После D-серии | Нет |
| reservation_segment смешанные колонки | LOW | STOP-and-ask пин в тестах | Зафиксирован | Решить при redesign | Нет |
| Pax source-of-truth (D1-Q4b) | LOW | Колонка не добавлена | Ждёт решения | Ответ перед Pax-слайсом | Нет |
| AR/AP aging, supplier grouping, period comparison, Excel | LOW | Не реализованы сознательно | Deferred | Кандидаты D2/E | Нет |
| Undo/bulk/поиск/пагинация (workflow-свип §5E) | MEDIUM | Ручные обходные пути | Новые кандидаты | Приоритизировать в E/F/G план | Нет |
| OWNER_DECISIONS_LOG отстал | MEDIUM (процессный) | Решения в отчётах/DECISIONS.md | Не рассматривался | Docs-sync ордер | Нет |
| Brand-ассеты/печать в корне репо | LOW | Репо приватный | Не рассматривался | Вычистить перед публикацией | Нет |
| Admin headless-cookies истекли | LOW (QA-удобство) | Live-Chrome путь принят | Принято | Receiver-flow по удобству | Нет |

## 8. Production readiness

Прод (`urlwatjtibfloefdbizd`) не тронут — подтверждено дисциплиной сессии (все MCP-вызовы только staging `gkdevhytpemrziqxzyeq`). Будущий пакет обязан включать: порядок/зависимости 0052→0058, backup + PITR-точку, pre/post-снапшоты pg_policies, прод-набор персон для smoke-матрицы, ROLLBACK-процедуру на каждый шаг, стоп-критерии, owner-подтверждение на каждый apply. До пакета прод-развёртывание любых новых фич невозможно (политики и config-таблицы 0052 требуются приложением).

## 9. Recommended next step

**B — план production-migration-pack первым, затем A (следующий master-этап).** Обоснование: (1) это единственный HIGH-риск в регистре; (2) все альфа-фичи уже зависят от 0052–0058 — чем дальше уезжает staging от прода, тем дороже пакет; (3) план — docs-only, дёшев и не задерживает E/F/G планирование (может идти следом немедленно); (4) блокеров, требующих C/D, нет.

## 10. Proposed next plan candidates (ранжировано)

1. **Production migration pack plan (0052–0058)** — HIGH-риск закрывается docs-планом.
2. **E-план** (по P1_MASTER_PLAN: операционный workflow-пакет) — вобрать MEDIUM-находки §5E (undo/bulk/поиск/пагинация) в скоуп-решения.
3. **Docs-sync мини-ордер** — OWNER_DECISIONS_LOG += B2/D1 решения; пометить устаревшие roadmap/limitations (LOW, дёшево).
4. **F/G-планы** — после E, по master-плану.
5. **Отдельные backlog-слайсы** (guide_cash 0037, invoice-UPDATE redesign, D2-кандидаты aging/Excel) — по мере owner-приоритета.

## 11. Acceptance checklist

- [x] Regression gate: 478/478 · build · lint 0 errors/39 прежних warnings
- [x] Ноль изменений кода/тестов; ноль миграций; ноль RLS-изменений
- [x] Staging — только чтение (2 SELECT + list_migrations); production не тронут
- [x] Расчётная логика не тронута; freeze подтверждён явно (§6)
- [x] 8 областей аудита покрыты; 2 суб-агента + live-staging проверки
- [x] Отчёт создан (untracked); ничего не закоммичено; E/F/G не начаты

**HARD STOP.** Ничего не закоммичено. Не деплою. Следующее планирование не начинаю. Жду ревью владельца/аудитора.
