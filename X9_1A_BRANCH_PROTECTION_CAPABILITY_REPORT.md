# X9.1A — Branch protection / PR-flow capability preflight

**Date:** 6 July 2026 · Risk tier: **GREEN · read-only** · Ничего не менялось: ни push, ни PR, ни настроек GitHub/Vercel

---

## 1. Capability summary (главное)

**X9.1 исполним почти полностью силами Claude, ручная работа владельца ≈ нулевая.** GitHub CLI (`gh`) на машине НЕ установлен, но это не блокер: владелец залогинен в GitHub в Chrome с **admin-правами на репозиторий** (страница Settings→Branches открывается), значит настройку защиты веток Claude может выполнить через браузер под сессией владельца — по явному RED-ордеру X9.1B. Ветку и PR Claude создаёт обычным git/браузером. Текущее состояние: **защита веток отсутствует полностью** (ни classic rules, ни rulesets).

## 2. Git state

- Branch: `p0-implementation` · HEAD: `6316160` "docs: add 2026 H2 roadmap".
- Ahead of origin: **3** (behind 0) — ровно ожидаемые docs-коммиты:
  1. `6c9ac7e` docs: add CI hardening report
  2. `a4f8468` docs: add 2026 H2 roadmap
  3. `6316160` docs: add 2026 H2 roadmap (safety-патч)
- Tracked чист; staged пуст; untracked 23 (не трогались). Прямой push этих коммитов НЕ выполнялся — они кандидаты в первый тестовый PR.

## 3. Remote / repo

- Repo: **egafarov/karven-dmc** (Private), origin = https://github.com/egafarov/karven-dmc.git.
- **Веток в репо ровно одна: `p0-implementation` → она и есть default branch** (страница репо: "1 Branch"). 188 коммитов, последний `493edb5` с зелёным check `ci`.
- Production-ветка по контексту проекта = `p0-implementation` (Vercel собирает её в Production). Не менялось.

## 4. GitHub CLI / API capability

| Проверка | Результат |
|---|---|
| `gh` установлен | **НЕТ** |
| `gh auth` | n/a (не установлен) |
| Доступ к API без gh | Нет безопасного пути: git-токен из credential manager извлекать запрещено (секрет) |
| Admin-права владельца на репо | **ДА** — Settings-страницы доступны под сессией владельца в Chrome |
| Чтение branch protection | ДА (через UI): **защита НЕ настроена** ("Classic branch protections have not been configured"; rulesets отсутствуют) |
| Имя status-check для required | Workflow `ci`, job `ci` → контекст required check = **`ci`**; check уже прогонялся (run #1 PASS), т.е. будет виден в списке выбора |

## 5. Existing branch protection (read-only)

- `p0-implementation` защищена: **НЕТ**. Required checks: НЕТ. PR перед merge: НЕ требуется. Прямые push: РАЗРЕШЕНЫ. Signed/verified commits: НЕ требуются (и по ордеру владельца включать НЕЛЬЗЯ — коммиты не подписываются, включение заблокирует работу).

## 6. Recommended X9.1B execution plan (Plan A — Claude выполняет, владелец только одобряет)

A. Локально: `git branch x9-roadmap-docs-pr` от текущего HEAD (`6316160`) — без переключения рабочей ветки.
B. `git push origin x9-roadmap-docs-pr` — ⚠ это создаст **Vercel Preview-деплой** (не Production); ожидаемо и безвредно.
C. Открыть PR `x9-roadmap-docs-pr` → `p0-implementation` (3 docs-коммита) — через браузер под сессией владельца.
D. Дождаться `ci` PASS на PR.
E. Включить защиту `p0-implementation` (браузер, Settings→Branches, classic rule или ruleset):
   - Require a pull request before merging (approvals: 0 — владелец мержит сам);
   - Require status checks to pass → required check **`ci`** (+ "require branches to be up to date" — рекомендую ON);
   - Signed commits — **НЕ включать**; Linear history — НЕ включать; Force-push/deletion — запрещены по умолчанию, оставить.
F. Merge PR (обычный merge-commit) — только по одобрению владельца в ордере X9.1B; merge вызовет **Production-деплой** (docs-only, безвреден).
G. Верифицировать: тестовая попытка прямого push отклоняется (или зафиксировать enforcement-политику, см. §7-Q1).

Plan B (если браузерный путь не одобрен): установить `gh` (winget) + `gh auth login` (владелец подтверждает вход интерактивно, токен хранит gh, не печатается) → те же шаги через API. Plan C (минимальные ручные шаги владельца в UI) — нужен только если владелец запретит и браузер, и gh; тогда Claude готовит точную пошаговую инструкцию.

## 7. Риски / открытые вопросы для X9.1B

1. **ГЛАВНЫЙ ВОПРОС ВЛАДЕЛЬЦУ — enforcement для админов.** По умолчанию classic-защита НЕ распространяется на админов, а все наши push-и идут под твоей (admin) учёткой → без "Include administrators / Do not allow bypass" защита для нашего workflow будет **декоративной**. Ордер X9.1A запрещает ограничивать админов без явного одобрения — значит в X9.1B нужно твоё явное решение: включаем enforcement для админов (рекомендую ДА, иначе гейт не работает) или нет.
2. Vercel: push PR-ветки → Preview-деплой; merge → Production-деплой (docs-only). Ожидаемо, не блокер.
3. Имя check'а `ci` подтверждено прогоном — mismatch-риск низкий; если в UI не найдётся, дождаться первого PR-прогона и добавить.
4. gh не установлен — не блокер при браузерном Plan A.
5. После включения защиты локальный workflow меняется: прямые push в `p0-implementation` прекращаются, всё через ветки+PR (включая housekeeping-коммиты отчётов).
6. Ветка одна и она default — правило вешается именно на неё; отдельной ветки `main` нет (переименование/создание main — вне скоупа, не рекомендую сейчас).

## 8. Acceptance (для будущего X9.1B)

- PR с 3 docs-коммитами смержен, `ci` на PR зелёный; Production-деплой после merge Ready; smoke (app живой, /qa → 404).
- Защита активна: PR обязателен, required check `ci`, force-push/deletion запрещены, signed commits НЕ включены.
- Прямой push отклоняется (при включённом admin-enforcement) — проверено безопасной попыткой с догонным откатом ветки, либо политика bypass зафиксирована письменно.
- Отчёт X9_1B → HARD STOP.

---
*X9.1A complete: read-only, ни одного изменения настроек/веток/PR; секреты и токены не печатались. Отчёт не закоммичен (отдельный ордер). HARD STOP.*
