# P1-X3.1 — Pre-E2 project hygiene review

**Date:** 4 July 2026 · Branch `p0-implementation` @ `507f612` · **Review/inventory only — код/тесты/миграции/RLS/staging-данные/production не менялись; ничего не закоммичено.**

## 1. Executive summary

Три процессных риска разобраны. **(A)** Автоматический refresh admin-cookies через receiver-flow выполнен технически, но выявил корневую причину, делающую этот путь непригодным: staging-auth-cookie — **httpOnly** (из страницы недостижима), а в браузере владельца на localhost дополнительно живёт **посторонняя cookie production-ref'а** (след ранней разработки). Записанный файл немедленно санитизирован до `[]`; headless-admin-QA остаётся недоступной — нужен один owner-assisted шаг (§2, два варианта). **(B)** Инвентаризовано 76 untracked-доков: **все чисты от секретов** (0 value-паттернов; временных паролей нет; единственные хиты — описательное слово service_role и placeholder без значения). Предложена стратегия X3.2: закоммитить ~55 канонических планов/верификаций двумя docs-коммитами в текущих путях + синхронизировать OWNER_DECISIONS_LOG. **(C)** По E4 рекомендация — **E1.1-поправка: расформировать standalone-слайс**; естественная чистка только в файлах, которые и так трогают E2/E3; остальное — в отложенный реестр. Рекомендуемый порядок: **X3.2 (docs housekeeping) → E1.1 (мини-поправка) → E2**.

## 2. Task A — Admin cookies refresh (без значений)

Выполнено: receiver2.js поднят на 127.0.0.1:8901 → страничный JS в живой admin-вкладке отправил cookies напрямую на диск (значения не проходили через контекст ассистента) → receiver остановлен. Файл: `prototype_audit/_capture/cookies.json` — существует, **gitignored** (`.gitignore:9 prototype_audit/_capture/`), в `git status` не виден. **Результат валидации: FAIL** — headless-прогон уходит на /login. Диагностика (только имена/длины/статусы): в document.cookie доступны 3 cookie — `sb-urlwatjtibfloefdbizd-auth-token` (⚠️ **production-ref**, 3081 байт — посторонний след старой сессии, когда localhost был направлен на прод), пустая `sb-gkdevhytpemrziqxzyeq-auth-token` (0 байт) и служебная HMR; value-free HTTP-проба с этими cookies → **307 /login**. Вывод: настоящая staging-сессия хранится в **httpOnly**-cookie, страничному JS недоступна by design. **Файл немедленно перезаписан в `[]` (2 байта)** — прод-токен-след на диске не оставлен; git-статус безопасен. Прежняя cookies.json была истёкшей — потерь нет.
**Дальше (owner-assisted, по вашей команде):** вариант 1 (рекомендую) — одноразовый локальный скрипт `login_capture.js`: вы запускаете его сами, вводите admin-логин/пароль в терминале, puppeteer логинится и сохраняет ПОЛНЫЙ набор cookies (включая httpOnly) в gitignored cookies.json; креды/значения никогда не попадают в мой контекст. Вариант 2 — оставить принятый live-Chrome путь (работает, но зависит от вашей открытой сессии). Попутная рекомендация: почистить в вашем Chrome посторонние cookie прод-ref'а для localhost (Settings → Privacy → localhost).

## 3. Task B — Untracked docs inventory (76 файлов, все .md + каталог prototype_audit/)

**Секрет-скан: ЧИСТО.** По всем 76: 0 значений ключей/токенов/DB-URL/connection-strings/сессий; temp-password паттерн — 0 совпадений (санация P0-эры сработала); хиты сканера — только слово `service_role` в описательном тексте (10 доков) и placeholder `SUPABASE_SERVICE_ROLE_KEY=<staging service_role key>` без значения (PHASE_4_TO_IMPLEMENTATION_PLAN.md:25 — инструкция владельцу).

| Категория | Файлы (счёт) | Вердикт |
|---|---|---|
| **1. Канонические планы/верификации — коммитить** | P0_1/2/3 PLAN+VERIFICATION, P0_4_USERS_CONFIG_VERIFICATION, P0_ACCEPTANCE_CRITERIA, P1_MASTER_PLAN, P1_A* (8), P1_B1* (2), P1_B2* (12), P1_C* (2), P1_D1* (4 незакоммиченных), P1_X1_HYPER_AUDIT, NEXT_BATCH_RECOMMENDATION_AFTER_A4, PHASE_4_FIX_BACKLOG_DRAFT, PHASE_4_OWNER_DECISIONS_NEEDED, PHASE_4_TO_IMPLEMENTATION_PLAN, HANDOFF_TO_FABLE5, IMPLEMENTATION_SAFETY_CHECKLIST (~55) | Аудиторский след проекта; чисты; коммит в **текущих путях** (перенос в docs/audit сломал бы сотни перекрёстных ссылок в уже закоммиченных отчётах) |
| **2. Исторические (прототип-аудит эпохи)** | BATCH_*_VISUAL_SUMMARY (9), BATCH_1A_RECHECK* (2), VISUAL_COMPARISON_REPORT, FUNCTIONAL_COMPARISON_REPORT, MODULE_TRACEABILITY_MATRIX, PROTOTYPE_INVENTORY_VERIFIED, REAL_APP_MODULE_INVENTORY, AUDIT_STATUS_FOR_REVIEW, DB_REF_SAFETY_REPORT, PHASE_4_VISUAL_AUDIT_FINAL_SUMMARY, SCREENSHOTS_NEEDED_FROM_OWNER, KARVEN_ОТЧЁТ_доработка_модулей (~19) | Ценны как история; чисты; коммитить вторым отдельным коммитом (или по вашему решению оставить untracked) |
| **3. Transient scratch** | — | Нет |
| **4. Unsafe** | — | Нет (после санации §2) |
| **5. Дубликат** | `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` — случайная копия root-плана, созданная суб-агентом в B2 | **Не коммитить**; рекомендую удалить в X3.2 — с вашего явного согласия (правило no-delete) |
| Каталог | `prototype_audit/` (внутри gitignored `_capture/` + скриншоты аудита) | **Оставить untracked навсегда**; не коммитить |

## 4. Recommended docs commit strategy (X3.2)

Два коммита в текущих путях: **(1)** `docs: add P1 planning and verification archive` — категория 1 (~55 файлов); **(2)** `docs: add prototype audit history archive` — категория 2 (~19 файлов, по вашему решению). Перед каждым — повторный автоскан секрет-паттернов staged-диффа (стандартный список + `-tmp-`), запрещённые пути исключены. `karven-app/P1_B2_…` — удалить с согласия; prototype_audit/ — не трогать. После X3.2 «дисковый» риск потери аудит-следа закрыт.

## 5. OWNER_DECISIONS_LOG / docs-sync strategy

В X3.2 же: дополнить `OWNER_DECISIONS_LOG.md` компактной хроникой решений B2 (D1–D11, Q1–Q7, B2.3-серия, B2.6-закрытие), D1 (Q1–Q9, Q4b, D1.3-Q1–Q8), PMP-Q1–Q9, E-Q1–Q8 со ссылками на канонические доки (тексты уже есть в отчётах — только сведение); пометить `PROJECT_ROADMAP.md` и `KNOWN_LIMITATIONS_BEFORE_ALPHA.md` шапкой «HISTORICAL — см. P1_MASTER_PLAN/X1». Это правка tracked-доков — только по вашему одобрению X3.2.

## 6. Task C — E4 strategy recommendation

**Рекомендация: E1.1 spec amendment — расформировать standalone E4.** Обоснование по вашим критериям: полный цикл «ордер→QA→отчёт→коммит» ради 8 удалённых импортов несоразмерен; при этом чистка в файлах, которые слайс и так трогает, диффы не загрязняет. Замороженная поправка: (a) E4 как отдельный слайс удаляется; (b) **E2-райдер:** удалить unused `tripleNet` в QuoteClient.tsx (файл уже в allowed-списке E2); (c) остальные whitelist-пункты (dashboard ×4, OptionalsClient costPP, ReservationsClient 2 директивы, UsersClient officeCode, 3 omit-случая) — в **отложенный opportunistic-cleanup реестр**: правятся райдером только когда будущий одобренный слайс трогает соответствующий файл; (d) `<img>` ×28 — deferred без изменений; (e) E5-гейт по lint меняется с «39→31» на «0 errors, warnings ≤ 39, из QuoteClient снят tripleNet». Нумерацию слайсов сохранить (E4 помечается «folded», E5 остаётся именем закрытия).

## 7. Risks & mitigations

| Риск | Уровень | Митигация |
|---|---|---|
| Прод-ref cookie в браузере владельца на localhost | MEDIUM | Санитизирован из файла; рекомендация почистить cookie в Chrome; login_capture-путь уберёт зависимость |
| Headless-admin-QA недоступна до owner-шага | LOW | Live-Chrome путь принят и работает; E2/E3-QA возможна regular-персоной + live-Chrome |
| Массовый docs-коммит заденет секрет | LOW | Скан уже чист; повторный staged-скан в X3.2 обязателен |
| Правка OWNER_DECISIONS_LOG исказит решения | LOW | Только сведение с цитатами-ссылками; ваше ревью до коммита |
| Удаление karven-app/P1_B2-дубликата | LOW | Только с явного согласия; содержимое дублируется root-файлом |

## 8. Final recommendation

**Порядок: X3.2 docs housekeeping → E1.1 amendment (одним мини-ордером или внутри X3.2) → E2.** X3.2 закрывает главный риск (невоспроизводимый аудит-след на одном диске) за один дешёвый docs-проход; E1.1 — 10 строк поправки в уже закоммиченную спеку; после этого E2 стартует чистым. Вопрос по Task A (login_capture-скрипт vs live-Chrome) можно решить отдельно — E2 не блокирует.

## 9. Acceptance checklist

- [x] Task A: refresh выполнен; корневая причина найдена (httpOnly + посторонний прод-ref); значения в контекст не попадали; файл санитизирован до `[]`; gitignore подтверждён; ноль staging-записей; production не тронут
- [x] Task B: 76 доков инвентаризованы и классифицированы; секрет-скан чист; стратегия X3.2 предложена
- [x] Task C: рекомендация E1.1 (fold E4) с точной формулировкой поправки
- [x] Ноль изменений кода/тестов/миграций/RLS; ничего не закоммичено; E2/F/G не начаты

**HARD STOP.** Жду ваших решений: (1) одобрить X3.2 (какие категории коммитить, судьба дубликата), (2) одобрить E1.1-поправку, (3) выбрать путь по admin-cookies (login_capture / live-Chrome).
