# X8.0 — Post-deploy hardening preflight report

**Date:** 6 July 2026 · Branch `p0-implementation` @ `569f069` · Risk tier: **GREEN · read-only preflight** · Ничего не менялось, не коммитилось, не пушилось

---

## 1. Executive summary

Репозиторий не имеет никакого CI: `.github/workflows` отсутствует, единственный «гейт» перед production — сборка самим Vercel'ом, **которая не запускает 748 тестов и lint**. Push в `p0-implementation` гарантированно триггерит production-деплой (подтверждено эмпирически в X7.1), поэтому добавление CI-файла — это тоже деплой и требует RED-ордера. Гейтит ли Vercel деплой по GitHub-checks — **NOT CONFIRMED** из репо (Vercel-конфига в репо нет вообще); более того, для прямых push'ей в прод-ветку CI сам по себе деплой НЕ блокирует — он лишь сигнал. Честный вывод: полноценная защита требует либо PR-флоу с protected branch, либо владельческой настройки на стороне Vercel. Рекомендация: **вариант B с поправкой** — X8.1 (CI + push по RED-ордеру) с предварительной 5-минутной проверкой настроек Vercel владельцем (вариант C как шаг 0). 23 untracked-файла классифицированы (§7) — решения за владельцем, ничего не удалено.

## 2. Repo state

- Branch: `p0-implementation` · HEAD: `569f069` "docs: add production deploy report".
- Ahead of origin: **1** (только коммит X7.1-отчёта, не запушен) · behind: 0.
- Tracked tree чист; staged пуст.
- Untracked: 23 позиции (22 файла + 1 каталог) — классификация в §7.

## 3. Existing CI state

- `.github/workflows`: **отсутствует** (ни в корне, ни в `karven-app/`). CI нет вообще.
- Package manager: **npm** (`package-lock.json`; yarn/pnpm-локов нет).
- Node: локально v24.17.0; `.nvmrc`/`engines` не заданы — CI-версию надо зафиксировать явно (рекомендация: 24.x, как локально).
- Скрипты `karven-app/package.json`: `test` = `vitest run` · `lint` = `eslint` · `build` = `next build` (Next 16.2.9, React 19, Vitest 4, ESLint 9).
- Ожидаемые CI-команды: `npm ci` → `npm test` → `npm run lint` → `npm run build`, рабочая директория `karven-app`.

## 4. Vercel deploy interaction risk

- **Push в `p0-implementation` триггерит production-деплой: ДА** — подтверждено эмпирически в X7.1 (оба push'а немедленно создали Production-деплойменты).
- **Push коммита с `.github/workflows/ci.yml` триггерит ещё один production-деплой: ДА** — Vercel собирает любой push в прод-ветку. Риск низкий (код приложения не меняется, соберётся тот же билд), но формально это деплой → только RED-ордер.
- **Vercel-конфиг в репо: отсутствует** (`vercel.json` нет, `.vercel/` git-ignored и физически отсутствует). Вся конфигурация живёт в дашборде Vercel (наблюдалось в X7.1: Root Directory `karven-app`, GitHub `egafarov/karven-dmc`).
- **Ждёт ли Vercel GitHub-checks перед деплоем: NOT CONFIRMED** — из файлов репо это установить невозможно. Важно: по умолчанию Vercel деплоит push сразу, параллельно с любыми GitHub Actions; для **прямых push'ей** в прод-ветку GitHub-checks деплой не блокируют в принципе — они гейтят только merge PR'ов при включённой branch protection.

## 5. Recommended CI design (draft — файл НЕ создан)

- Имя: `ci` (`.github/workflows/ci.yml`).
- Триггеры: `push` и `pull_request` на `p0-implementation` (+ `main`, если появится).
- Runner: `ubuntu-latest`; Node **24.x** через `actions/setup-node@v4` с `cache: npm` и `cache-dependency-path: karven-app/package-lock.json` (кэш безопасен).
- `defaults.run.working-directory: karven-app`.
- Шаги: `npm ci` → `npm test` → `npm run lint` → `npm run build`.
- **Env:** секреты НЕ включать. Нюанс: локальный `next build` читал `.env.local`; соберётся ли build в CI без env — **NOT CONFIRMED**. Безопасное решение: задать в workflow **фиктивные non-secret** `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co` и `NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy` (плейсхолдеры, не секреты; страницы динамические, при build запросов к Supabase не происходит). Если build всё равно потребует реальные значения — build-шаг сделать non-blocking и оставить tests+lint обязательными.

## 6. Deployment protection / gating notes

**CI сам по себе НЕДОСТАТОЧЕН** при текущем флоу прямых push'ей: тесты побегут параллельно с деплоем, а не до него. Реальные варианты защиты, по возрастанию строгости:

1. **CI как сигнал** (минимум): красный бейдж после факта; дисциплина «не пушить без локальных гейтов» остаётся основной (как сейчас в X-протоколах).
2. **PR-флоу + branch protection** (рекомендуемая цель): защитить `p0-implementation` на GitHub (require status checks), работать через PR; тогда непроверенный код физически не попадает в прод-ветку.
3. **Владельческая проверка настроек Vercel** (5 минут, до X8.1): Settings → Git — есть ли опции защиты деплоя/Ignored Build Step; заодно решить судьбу Pro trial (**истекает ~12 дней** — операционный риск №1).

## 7. Untracked files classification (23; ничего не удалено)

**A. Audit/docs — вероятно commit или archive (21):** `AUDIT_STATUS_FOR_REVIEW.md`, `BATCH_1A_RECHECK_AND_CONSTRUCTOR_SUMMARY.md`, `BATCH_1A_RECHECK_WITH_DATA.md`, `BATCH_{1A,1B,2A,2B,2C,3A,3B,3C}_VISUAL_SUMMARY.md` (8 шт.), `DB_REF_SAFETY_REPORT.md`, `FUNCTIONAL_COMPARISON_REPORT.md`, `KARVEN_ОТЧЁТ_доработка_модулей.md`, `MODULE_TRACEABILITY_MATRIX.md`, `PHASE_4_VISUAL_AUDIT_FINAL_SUMMARY.md`, `PROTOTYPE_INVENTORY_VERIFIED.md`, `REAL_APP_MODULE_INVENTORY.md`, `SCREENSHOTS_NEEDED_FROM_OWNER.md`, `VISUAL_COMPARISON_REPORT.md`, `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` (последний — план, логично закоммитить рядом с прочими F/X-доками).

**B. Generated/temp (1):** `karven-app/qa_dev_server.log` — лог dev-сервера F6 (секрет-паттернов не найдено, проверено в F6.2D). Рекомендация: добавить `*.log` в `.gitignore`; удаление — только с явного одобрения.

**C. Unknown/каталог (1):** `prototype_audit/` — артефакты аудита прототипа (содержимое не инспектировалось). Рекомендация: archive (вынести из репо в отдельную папку владельца) или commit целиком после просмотра.

Категории решения владельца по каждому: **commit / archive / ignore (.gitignore) / delete только после явного одобрения.**

## 8. Recommended next step

**Вариант B с шагом 0 из варианта C:** сначала владелец за ~5 минут проверяет Vercel Settings→Git (защита деплоев; заодно — судьба Pro trial), затем отдельный **RED-ордер X8.1**: создать `ci.yml` + закоммитить + запушить (это же выпустит висящий `569f069`; повторный прод-деплой того же кода — ожидаем и безвреден) + применить вердикты владельца по §7. Вариант A (CI локально без push) не даёт ценности — CI не существует, пока не запушен. Вариант D (сразу P2) оставляет прод без тестового гейта именно перед началом живых данных — не рекомендую.

## 9. X8.1 draft acceptance checklist (НЕ исполнялось)

- Разрешённые файлы: **только** `.github/workflows/ci.yml` (новый), `.gitignore` (добавить `*.log` — если владелец одобрит), перемещение/коммит untracked-доков **строго по вердиктам владельца**, отчёт `X8_1_HARDENING_REPORT.md`.
- Запрещено: код приложения, тесты, миграции, RLS, policySpec/moneyWriteSpec, calc/pricing/report/export, Supabase, изменение Vercel-настроек Claude'ом, удаление файлов без явного одобрения.
- Гейты до push: локальные test/lint/build PASS; secret-scan CI-файла и отчёта; staged = только разрешённые файлы.
- Push/deploy: один обычный push по явному ордеру; наблюдать Vercel-деплой до Ready; smoke (app живой, /qa → 404); подтвердить первый прогон GitHub Actions зелёный.
- Отчёт: до/после git-состояние, список решений по untracked, CI-прогон, деплой-статус, secret-подтверждения → HARD STOP.

---

*X8.0 preflight complete. HARD STOP — X8.1 только по отдельному RED-ордеру; отчёт не закоммичен (отдельный ордер).*
