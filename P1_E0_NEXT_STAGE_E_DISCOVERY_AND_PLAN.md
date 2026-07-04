# P1-E0 — Stage E: discovery + implementation plan

**Date:** 3 July 2026 · Branch `p0-implementation` @ `c17d5f5` · **PLAN ONLY — код/миграции/RLS/данные не менялись, production не тронут.**
**PERMANENT HARD RULE:** расчётная логика не меняется. Ни один рекомендуемый E-слайс её не касается; все кандидаты с расчётным/money-влиянием помечены OWNER-GATED и в скоуп не включены.

## 1. Executive summary

**Result: ✅ PASS.** Скоуп E определён ИЗ ДОКУМЕНТОВ (не из памяти): по P1_MASTER_PLAN.md §4 **E = «P0-derived polish»** — малые, безмиграционные, низкорисковые доводки из `P1_BACKLOG_FROM_P0.md` (items 1–2, 9, 11–12, 15–16). Сверка с текущим состоянием ветки нашла 2 расхождения (§3/§4): item 12 уже выполнен (P0-4 recheck, `8856e82`), а item 11 (CSV meta-row) теперь **конфликтует** с замороженной в D1.3 байт-стабильностью main CSV → выведен в owner-gated. Рекомендуемый E — узкий: 3 продуктовых мини-слайса + lint-чистка + закрытие; **миграций нет, RLS нет, расчёты не затрагиваются, production apply для E не требуется** (staging-only). X1-workflow-находки в E НЕ включаются (это скоуп-крип против мастер-плана) — классифицированы в §5 по будущим этапам. Ветка готова к E1 сразу после ваших ответов E-Q1…Q8.

## 2. Current state

`p0-implementation` @ `c17d5f5`; вехи: P0 ✓, P1-C ✓, P1-A ✓, B1 ✓, B2 закрыт, D1 закрыт, X1 PASS, X2-план закоммичен; production-apply отложен до отдельной команды (PMP-Q9). Регресс-гейт: **478/478** · build ✅ · lint 0 errors / 39 прежних warnings; tracked clean. Production touched: **No**.

## 3. Source documents inspected

P1_MASTER_PLAN.md (§4 P1-E, §5 риск Low, §6 «No migration: …E», §9 маппинг бэклога) · P1_BACKLOG_FROM_P0.md (полные тексты items 1–16) · P1_X1_HYPER_AUDIT_POST_D1_REPORT.md (workflow-находки, docs-находки) · P1_X2-план (PMP-решения) · B2.6/D1.3.4 closure-отчёты · OWNER_DECISIONS_LOG.md/PROJECT_ROADMAP.md/KNOWN_LIMITATIONS (через X1: отстают, противоречий по E нет) · код read-only: quote/hotelOptions (items 1–2), lib/reservation/header.ts (item 9), lint-вывод (item 16). **Stale/конфликты:** (a) backlog item 12 «role/office persistence recheck» — уже выполнен и закоммичен (`8856e82`) ПОСЛЕ написания бэклога → из E исключён как done; (b) item 11 «CSV meta-row» — противоречит D1.3-инварианту «main CSV байт-стабилен» → если когда-то захотите, это изменение D-серии спеки, не E; (c) lint-счётчик в бэклоге «36» → фактически 39 (выросла кодовая база) — не конфликт, обновление факта.

## 4. What E is supposed to be (из мастер-плана, дословно по смыслу)

«P1-E — P0-derived polish: duplicate-alternate warn/prevent + blank alternate default (items 1–2); route auto-derivation from stays (9); CSV meta row if wanted (11); role-change persistence recheck (12); staging fixture tidy-up (15); lint cleanup (16). No migration; low risk; each is a mini-batch». После сверки с веткой живыми остаются: **1, 2, 9, 15 (owner-gated), 16**; «11» → owner-gated конфликт; «12» → done.

## 5. Candidate table (master-plan E + X1-находки)

| Item | Источник | Ценность | Риск | Migration/RLS | Calc-impact | Классификация |
|---|---|---|---|---|---|---|
| Duplicate-alternate guard (warn/prevent) | Backlog #1 | Чистые офферы, меньше ошибок оператора | LOW | Нет/Нет | Нет (UI-валидация) | **E-core (E2)** |
| Blank default для новой alternate-строки | Backlog #2 | Меньше случайных «первый отель из каталога» | LOW | Нет/Нет | Нет | **E-core (E2)** |
| Route auto-derivation из stays при голых «Day N» | Backlog #9 | Автозаполнение маршрута в header | LOW-MED (правка derivation-текста; header.ts вне calc-guard-листа, но тесты обязательны) | Нет/Нет | Нет (операционный текст) | **E-core (E3)** |
| Lint cleanup (unused imports/directives) | Backlog #16 | Чистый lint-гейт | LOW | Нет/Нет | Нет (но: только no-op правки; `<img>`→`next/image` МЕНЯЕТ рендер → исключить) | **E-core (E4, суженный)** |
| CSV meta-row | Backlog #11 | Спорная | MED | Нет/Нет | Нет, но ломает D1.3-байт-инвариант | **OWNER-GATED — не в E** |
| Fixture tidy-up (AUDIT-P01 alt, R-260702-ADF0, AUDIT-VISUAL-001, test-user) | Backlog #15 | Чистый staging | LOW-MED (записи в staging-данные!) | Нет/Нет | Нет | **OWNER-GATED rider** — только по явному списку решений |
| Role persistence recheck | Backlog #12 | — | — | — | — | **DONE** (`8856e82`) |
| Global search по коду/партнёру | X1 §5E | Высокая | MED | Нет/Нет | Нет | **E-optional** (кандидат E5, если одобрите расширение) или F |
| Server-side пагинация списков/дашборда | X1 | Высокая при росте данных | MED-HIGH (переписывание запросов) | Нет/Нет | Нет | **F/G — не сейчас** |
| Undo/correction: invoice-amendment, payment partial reversal, cost-undo | X1 | Высокая | HIGH (money-flows, 0038, audit) | Возможно/Возможно | Возможен | **OWNER-GATED, отдельный design-батч — не E** |
| Bulk: travelers import, payments import | X1 | Высокая | MED | Нет (CSV-paste)/Нет | Нет | **G** (passenger import прямо назначен в G мастер-планом) |
| variance_reason нормализация (UI-select по списку) | X1 | Средняя | LOW-MED | Нет (text остаётся)/Нет | Нет | **E-optional** (нужен ваш список значений) |
| Quotation cleanup/delete | X1 | Средняя | MED (правило «никогда не удалять») | —/— | Нет | **Не рекомендую**; статус-архив — F/G design |
| Version compare квот | X1 | Средняя | MED | Нет/Нет | Нет | **F/G** |
| Duplicate reservation / cost-шаблоны | X1 | Высокая | MED | Нет/Нет | Нет (копия входов) | **G** |
| Password reset (admin-flow) | X1 | Средняя | LOW-MED (service-role путь) | Нет/Нет | Нет | **E-optional / B1-rider** |
| FX per-office granularity | X1 | Низкая сейчас | MED (finance-adjacent config) | Возможно/Нет | Нет (defaults) | **OWNER-GATED — A-расширение позже** |

## 6. Recommended E scope (узкий, безопасный)

**E-core: items 1+2 (квот-опции polish), 9 (route derivation), 16-суженный (lint no-op).** Ничего из X1-списка по умолчанию не включается (E-Q8 может добавить максимум один E-optional: global search ИЛИ variance_reason ИЛИ password reset — рекомендую отложить все три, чтобы E остался «breather»-этапом, как задуман). Не смешиваем: production-apply (отдельная команда), RLS (не нужен), расчёты (не трогаются), большие UX-переделки (F/G).

## 7. Proposed E slices

**E1 — Spec freeze (docs only).** Цель: заморозить поведение — duplicate-guard: warn или prevent (E-Q7a); blank-default: пустая строка с placeholder; правила derivation маршрута (порядок городов из stays, dedupe, fallback на текущее поведение при наличии осмысленных titles); точный список lint-правок (только unused-imports/unused-vars/stale-directives; `<img>` не трогаем). Файлы: 2 дока. Migrations/RLS/calc: нет/нет/нет. Гейт: ваши подписи под спекой. STOP: любой конфликт со снапшот-совместимостью старых квот. Commit msg: `docs: freeze E polish spec`.
**E2 — Quote options polish (items 1–2).** Файлы: `QuoteClient.tsx` (+возможно `lib/quote/hotelOptions.ts` для чистого валидатора + тесты). Запрещено: pricing/**, snapshot-структура (только UI-валидация и дефолт новой строки), engine. Тесты: валидатор duplicate (lead/alt дубли, case), дефолт-строка; старые квоты рендерятся. QA: билдер admin+regular, сохранение/reopen/версия. Гейт: 478+N зелёные; поведение старых квот байт-неизменно. STOP: если guard требует менять snapshot-схему. Commit: `feat: add hotel option duplicate guard`.
**E3 — Route auto-derivation (item 9).** Файлы: `lib/reservation/header.ts` (+тест), возможно точка вызова в conversion/header-action. Запрещено: pl/pricing/balance/lines, любой money-код. Тесты: derivation из stays при «Day N», приоритет осмысленных titles, пустые stays → прежний fallback, идемпотентность. QA: конверсия фикстурной квоты (read-only просмотр + in-transaction dry-run, БЕЗ создания постоянных записей — либо чисто unit+существующая фикстура). Гейт: derivation меняет ТОЛЬКО route-текст. STOP: если потребуется трогать snapshot-запись конверсии шире route. Commit: `feat: improve route derivation from stays`.
**E4 — Lint no-op cleanup (item 16 суженный).** Файлы: только строки с unused-imports/vars/directives по списку E1 (≈10 файлов). Запрещено: `<img>`→Image, любые поведенческие правки, reports/export/calc-файлы (их unused-строк нет — проверить в E1). Тесты: 478 без изменений; build; lint warnings 39→целевое ≈29 (останутся `<img>`). Гейт: git diff показывает только удаления неиспользуемого. STOP: если удаление чего-либо меняет тип-вывод/поведение. Commit: `chore: remove unused imports and stale directives`.
**E5 — QA + E closure report.** Сквозной прогон: build/test/lint, браузерный смоук билдера+header+reports-неизменности (D1-baseline снова байт-в-байт — обязательный гейт), отчёт закрытия. Commit (housekeeping): `docs: add E polish closure report`.
**Owner-gated riders (вне дефолтного скоупа, каждый — отдельным мини-ордером):** fixture tidy-up по вашему списку из 4 пунктов backlog #15; variance_reason-select (нужен список значений); password-reset flow.

## 8. Security / RLS impact

**RLS/миграции для E не требуются.** Ни один слайс не трогает политики, схему, роли, канP-поверхности. E2/E3 — операционные поля квоты/брони; E4 — no-op. Если любой слайс неожиданно упрётся в необходимость политики — STOP-and-ask (не ожидается).

## 9. Calculation freeze impact

Формулы не меняются ни в одном слайсе. E2 не трогает pricing (guard — до-движковая UI-валидация; дефолт строки — выбор в форме). E3 — текстовый route, ни одного money-поля. Owner-gated из §5 с потенциальным calc/money-влиянием (undo/correction, CSV meta-row, FX-granularity) в E не входят.

## 10. Production readiness relation

E планируется и реализуется на staging ДО production-apply — конфликтов нет (E безмиграционный, прод-пакету 0052–0058 ничего не добавляет). Production-apply станет обязательным только перед прод-деплоем приложения (X2 §5.7); E его не приближает и не требует.

## 11. Test/QA plan

Unit: валидатор дублей (E2), derivation-таблица случаев (E3), неизменность 478 (E4). Browser (staging, read-only + существующие фикстуры): билдер-смоук обеих ролей, reopen старых квот, header брони, **обязательный D1-baseline re-check после каждого кодового слайса** (`/reports?from=2026-01-01&to=2026-12-31`: 75,361/9,019/351/66,693/88.5%/6,600/8,430; regular 75,361/6,600). SQL: не требуется. Регресс-гейт каждого слайса: tests/build/lint + guard-diff (pricing/rates/pl/balance/lines/optionals/exportCsv/grouping/migrations/package — zero).

## 12. Owner decisions required — E-Q1…Q8

**E-Q1** — Утвердить E-скоуп: ровно E1–E5 из §7 (items 1, 2, 9, 16-суженный + закрытие)? **E-Q2** — Утвердить порядок E1→E2→E3→E4→E5 (каждый со своим ордером/коммитом)? **E-Q3** — Подтвердить: миграции в E запрещены (не нужны)? **E-Q4** — Подтвердить: RLS-изменения в E запрещены (не нужны)? **E-Q5** — Подтвердить исключение всех calc-влияющих кандидатов (CSV meta-row, undo/correction, FX-granularity — owner-gated вне E)? **E-Q6** — Подтвердить: production-apply остаётся отложенным, E идёт на staging? **E-Q7** — Поведенческие выборы для E1: (a) duplicate-guard — «warn» (рекомендую: мягче для операторов) или «prevent»? (b) blank-default — пустая строка с placeholder (рекомендую)? **E-Q8** — Включать ли один E-optional (global search / variance_reason-select / password reset) или отложить все (рекомендую отложить; fixture tidy-up #15 — отдельным мини-ордером со списком)?

## 13. Risks & mitigations

| Риск | Уровень | Митигация |
|---|---|---|
| E3 derivation портит route существующих броней | MEDIUM | Derivation только при пустом/«Day N»-маршруте; идемпотентность; тест-таблица; D1/заголовочный смоук |
| E4 «безобидное» удаление ломает типы/поведение | LOW-MED | Только whitelist-строки из E1; полный test/build-гейт; guard-diff |
| Скоуп-крип X1-находок в E | MEDIUM | §5-классификация; E-Q1/Q8 фиксируют границу |
| Конфликт item 11 с D1.3-инвариантом | INFO (разрешён) | Выведен в owner-gated; любая правка CSV — только через D-спеку |
| Fixture tidy-up заденет QA-фикстуры | LOW | Отдельный ордер, пофикстурные решения, «никогда не удалять» |
| BLOCKER'ов | — | Не обнаружено |

## 14. Final recommendation

**A — после вашего одобрения E0 идти к E1 (spec-freeze).** Опционально до/параллельно: дешёвый docs-sync ордер (OWNER_DECISIONS_LOG += B2/D1/PMP/E-решения; пометить roadmap/limitations историческими) — рекомендован X1, не конкурирует с E1. B/C/D не требуются: документы согласованы (конфликты разрешены классификацией), блокеров нет.

## 15. Acceptance checklist

- [x] Документы прочитаны (мастер-план, бэклог, X1/X2, closure-отчёты); скоуп E взят из документов, не из памяти
- [x] Расхождения найдены и разрешены (item 12 done; item 11 конфликт → owner-gated; lint 36→39)
- [x] Слайсы E1–E5 определены (файлы/запреты/тесты/QA/гейты/STOP/commit-msg)
- [x] X1-находки классифицированы без включения в E по умолчанию
- [x] E-Q1…Q8 сформулированы; риски оценены; BLOCKER'ов нет
- [x] Ноль изменений кода/тестов/миграций/RLS/staging-данных; production не тронут; расчёты не тронуты
- [x] Регресс-гейт: 478/478 · build · lint 0 errors/39 warnings; tracked clean

**HARD STOP.** План создан. Ничего не закоммичено. E не имплементирую, F/G не начинаю, прод-пакет не применяю. Жду решений владельца по E-Q1…Q8.
