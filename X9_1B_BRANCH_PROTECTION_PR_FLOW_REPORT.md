# X9.1B — Branch protection + PR-flow activation report

**Date:** 6 July 2026 · Risk tier: **RED · защита ветки + первый защищённый PR** · По явному ордеру владельца (все решения зафиксированы в ордере)

---

## 1. Executive summary

**X9.1B result: SUCCESS.** Для `p0-implementation` включена реальная (enforced) защита ветки: PR обязателен, required check `ci`, up-to-date обязателен, **admin-bypass запрещён**, force-push/deletion заблокированы, signed commits НЕ включены. Первый тестовый PR (#1, docs-only, 4 коммита) прошёл полный защищённый цикл: ветка → push → PR → `ci` PASS → merge → production-деплой Ready → smoke PASS → локальный fast-forward sync. Ремарки по ходу: (а) вскрыт и решён блокер тарифа — GitHub Free не enforce'ит защиту на приватном репо, владелец апгрейдил план (GitHub Pro) до сохранения правила; (б) GitHub потребовал sudo-верификацию по email — пройдена владельцем лично; (в) правило сохранено со второй попытки из-за глюков рендерера вкладки (первая заполненная форма не была отправлена — дубликатов нет, правило одно).

## 2. PR

- Branch: `x9-roadmap-docs-pr` (от локального HEAD `1375b40`, без переключения рабочей ветки).
- PR: **#1 — "X9.1 docs: roadmap and protection preflight reports"** → https://github.com/egafarov/karven-dmc/pull/1 · base `p0-implementation` ← compare `x9-roadmap-docs-pr`.
- Body: docs-only, первый PR-flow тест, без app/DB/SQL/миграций/RLS/pricing-изменений.
- Merge: **"Create a merge commit"** (не squash) → merge-коммит **`df433cd`**, автор `e.gafarov@gmail.com`. "3 checks passed".

## 3. Merged commits / files

Коммиты (4): `6c9ac7e` docs: add CI hardening report · `a4f8468` docs: add 2026 H2 roadmap · `6316160` docs: add 2026 H2 roadmap (safety-патч) · `1375b40` docs: add branch protection capability report.
Файлы (3, +273/−0): `X8_1_HARDENING_REPORT.md`, `ROADMAP_2026H2.md`, `X9_1A_BRANCH_PROTECTION_CAPABILITY_REPORT.md`. Только docs — подтверждено diff-проверкой до создания ветки.

## 4. GitHub Actions

`ci` на pull_request-событии — **PASS** (в PR: "All checks have passed — 3 successful checks": ci + Vercel + Vercel Preview Comments).

## 5. Branch protection — применённые настройки (верифицированы визуально в сохранённом правиле после sudo-подтверждения)

| Настройка | Состояние |
|---|---|
| Branch name pattern | `p0-implementation` (applies to 1 branch) ✅ |
| Require a pull request before merging | **ON** ✅ |
| Require approvals | OFF (владелец — единственный участник; гейт = PR + ci) ✅ |
| Require status checks to pass | **ON**, required check: **`ci`** (GitHub Actions) ✅ |
| Require branches to be up to date | **ON** ✅ |
| **Do not allow bypassing the above settings** (admin enforcement) | **ON** ✅ |
| Require signed commits | **OFF** (по ордеру) ✅ |
| Require linear history | OFF ✅ |
| Allow force pushes | OFF → force-push **заблокирован** ✅ |
| Allow deletions | OFF → удаление ветки **заблокировано** ✅ |

## 6. Vercel deploys

- Push PR-ветки → **Preview**-деплой (Ready, 36 s) — production не трогался, как ожидалось.
- Merge → **Production**-деплой `df433cd` → **Ready** (30 s), домен `karven-dmc.vercel.app`.
- Ручные Redeploy не использовались.

## 7. Production smoke (после Ready)

Приложение загружается ✅ · dashboard живой (admin-сессия владельца, счётчики 0) ✅ · `/quotations` ✅ · `/reservations` ✅ · `/qa/itinerary-collab` → **404** ✅ · contribution-UI не экспонирован ✅ · runtime-ошибок не наблюдалось ✅. Куки/токены/storage не инспектировались.

## 8. Local sync

`git fetch` + `git pull --ff-only` → **fast-forward `1375b40..df433cd`**, ahead/behind 0/0, tree чист. Без rebase/reset/force.

## 9. Safety confirmations

- **Ни одного прямого push в `p0-implementation`** (пушилась только PR-ветка; ветка p0 обновилась merge'ем через GitHub и локальным ff-pull).
- No force push / rewrite / rebase / amend.
- No app code / tests / migrations / CI / package / RLS / policySpec / moneyWriteSpec changes.
- No Supabase / SQL / DB writes (production и staging БД не трогались).
- Vercel-настройки не менялись; Require Verified Commits НЕ включён.
- Sudo-верификацию GitHub и апгрейд тарифа выполнял владелец лично; Claude паролей/кодов не вводил и не видел.
- Секреты/токены/куки не печатались и не инспектировались.
- Untracked-файлы не удалялись и не перемещались. PR-ветка `x9-roadmap-docs-pr` на origin не удалена (удаление не входило в ордер — опциональный housekeeping).

## 10. Remaining limitations / next step

- **CI теперь настоящий гейт для merge**, но прямой-push-блокировка проверена конфигурацией (bypass OFF при visual-верификации), а не живой попыткой — попытка push была запрещена этим же ордером. Первый же будущий рабочий цикл подтвердит это естественным образом.
- Рабочий процесс изменился: все коммиты — через ветку → PR → `ci` → merge владельцем. Этот отчёт закоммичен **локально** и уйдёт в составе следующего PR.
- Остаток X9 по roadmap: X9.2 backup/restore-drill (копия, не прод), owner-side Vercel-тариф (⚠ trial ~12 дней) и домен, X9.3 вердикты по untracked. P2.0-планинг можно запускать параллельно.

---
*X9.1B complete. HARD STOP — следующие шаги только по отдельным ордерам владельца.*
