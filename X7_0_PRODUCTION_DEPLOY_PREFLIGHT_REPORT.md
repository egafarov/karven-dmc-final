# X7.0 — Production deploy preflight / decision report

**Date:** 6 July 2026 · Branch `p0-implementation` @ `23a9e50` · Risk tier: **RED · read-only preflight** · Push/deploy НЕ выполнялись

---

## 1. Executive summary

**X7.0 result: READY FOR OWNER DEPLOY DECISION.** Ветка `p0-implementation` опережает origin на **40 коммитов** (весь F-цикл + X6). Все гейты зелёные: **748/748 тестов PASS · lint 0 errors · production build SUCCESS**. Production уже имеет 0059 (X6.1B PASS) — схемный блокер deployment guard снят. QA-harness мёртв в production по двум независимым слоям защиты (код проверен). F5-UI не wired в обычные флоу — деплой не покажет пользователям незавершённый contribution-UI. Блокеров нет; решение о push/deploy — за отдельным явным RED-ордером владельца (X7.1).

## 2. Safety confirmation

- Этот шаг — read-only + локальные test/lint/build: **ни push, ни deploy, ни Supabase-вызовов, ни SQL, ни записей** в production/staging.
- Код/тесты/миграции/RLS/policySpec/moneyWriteSpec/calc/pricing/report/export — не менялись.
- Секреты/env-содержимое не печатались (build читает `.env.local` сам, наружу значения не выводились).
- Vercel-настройки не инспектировались (нет безопасного доступа без секретов) — деплой-триггер подтвердить в X7.1 (§9).

## 3. Git / ahead summary

- Branch: `p0-implementation` · HEAD: `23a9e50` "docs: add production 0059 apply report".
- Ahead of origin: **40 коммитов** (behind 0). Tracked tree чист; staged пуст; 23 untracked файла (локальные audit-доки и `prototype_audit/` — в push не попадут, они не закоммичены).
- Группы коммитов ahead:
  - **Docs/отчёты (25):** F0–F6 дизайны/спеки/closure-отчёты, X5-верификация, X6.0/X6.1A/X6.1B, handoff.
  - **F3 DB-слой (2):** staging-миграция 0059 (`9bf0a38`) + security-спеки (`e76aca8`).
  - **F4 app-слой (4):** guard skeleton, request actions, approve/материализация, readview action + security coverage (`fe9b8d3`).
  - **F5 UI (6):** shell, owner flow, participant editor, readview panel, approve UI + UI security sweep (`8c1e970`).
  - **F6 QA harness (1):** `5976a2f` — скрытые /qa-страницы + guard + тесты.
  - **Прочее (2):** X5-закрытие с hardening note.

## 4. Diff / deploy scope (origin..HEAD)

- **karven-app/src — 40 файлов:** 38 новых (A) + 2 изменённых (M).
  - Новые: `lib/itinerary/*` (F4 core + тесты), `components/itinerary-contributions/*` (F5 UI + тесты), `app/itinerary-contributions/actions.ts`, `app/qa/itinerary-collab/*` (harness), `lib/db/itineraryContributionSpec.test.ts`.
  - Изменённые: `lib/db/policySpec.ts`, `lib/db/moneyWriteSpec.ts` — спеки дополнены объектами 0059 в рамках принятых F3.1D/F4-closure (их тесты: 42+15 PASS).
- **Миграция:** `karven-app/supabase/migrations/0059_itinerary_contribution.sql` — уже применена и к staging, и к production (X6.1B); деплой её не исполняет.
- **Конфиги:** `vitest.config.ts` (+4/−1, только тестовая конфигурация). **package.json / package-lock / next.config / vercel-конфиги — БЕЗ изменений.** `.env*` в diff отсутствуют.
- Calculation/pricing/report/export-логика в diff **не изменялась** (только докстроки-спеки в policySpec/moneyWriteSpec, dopущенные F-closure).

## 5. Production readiness

- Production `urlwatjtibfloefdbizd` имеет 0059: X6.1B PASS (леджер `20260706062803`, +4 политики, digest старых политик неизменен).
- Бизнес-данные production не менялись (X6.1B: все счётчики 0→0).
- **Схемный блокер deployment guard (F4.0 §10) снят** — код, зависящий от `itinerary_contribution`/`get_itinerary_readview`, теперь имеет опору в prod-схеме.
- Push/deploy остаются под запретом до явного RED-ордера X7.1.

## 6. QA harness production safety (проверено по коду)

- `harnessGuard.ts`: **два независимых блока** — (1) hard production-ref block: если Supabase URL содержит `urlwatjtibfloefdbizd` → `notFound()`, harness мёртв даже при случайном деплое; (2) серверный флаг `QA_HARNESS === "on"` обязателен.
- Обе /qa-страницы вызывают guard **до любого доступа к данным**; флаг читается из `process.env.QA_HARNESS` — **server-side only**.
- `NEXT_PUBLIC_QA*` в src отсутствует (единственное упоминание — в harness.test.ts, тест-ассерты).
- Навигационных ссылок на `/qa/*` из обычного приложения нет (ссылки на `/qa/itinerary-collab` — только внутри самих qa-страниц и тестов).
- Auth/RLS в harness — обычная пользовательская сессия (no service role, no bypass).
- 8 harness-тестов PASS. Build включает /qa-роуты как dynamic — ожидаемо; в production они возвращают 404 через guard.

## 7. Test / build gate status (прогнано в этом шаге)

| Гейт | Результат |
|---|---|
| `npm test` (vitest) | **748/748 PASS** (65 файлов, ~2 s) |
| `npm run lint` (eslint) | **0 errors**, 38 warnings — все pre-existing стилевые (`no-img-element`, unused vars) в старых экранах, не в F-коде диффа; не блокируют |
| `npm run build` (next build, Turbopack) | **SUCCESS** — компиляция + TypeScript чисто, 35 роутов, /qa-роуты dynamic |

## 8. Risks / blockers

**Блокеров нет.** Отмечено к сведению:

- 38 lint-warnings — pre-existing, косметические; можно закрыть отдельной housekeeping-задачей после деплоя.
- Vercel deploy-триггер не подтверждён в этом шаге (настройки не инспектировались без секретов). До X7.1 подтвердить: авто-деплой с ветки `p0-implementation` или ручной promote; какой env (production) привязан к ветке.
- 23 untracked-файла в push не попадут (не закоммичены) — риска нет; `.env.local` git-ignored.
- F5-UI задеплоится «спящим» (не wired) — функциональность не появится у пользователей до отдельного wiring-слайса (F5.6 пины).

## 9. Future X7.1 deploy protocol (draft — НЕ исполнялось)

1. **Явный RED-ордер владельца** на push/deploy (без него — стоп).
2. Финальный `git status` (staged пуст, tracked чист) + свежие test/lint/build PASS.
3. Подтвердить Vercel-привязку: какой проект/env собирает `p0-implementation`; деплой-триггер (auto-on-push / manual promote).
4. `git push origin p0-implementation` (40 коммитов).
5. Наблюдать Vercel deploy до Ready; при build-fail — STOP, отчёт, никаких самостоятельных ремонтов.
6. Post-deploy smoke (production): login работает · dashboard живой · обычные модули открываются · `/qa/itinerary-collab` → **404** (guard) · contribution-UI НЕ виден в обычных quote/reservation-страницах · Supabase-леджер не изменился (деплой кода не трогает БД).
7. Deploy-отчёт `X7_1_…` → **HARD STOP** (коммит отчёта — отдельным GREEN-ордером).

## 10. Recommendation

**READY FOR OWNER DEPLOY DECISION.** Все технические гейты зелёные, схемный блокер снят, harness безопасен, незавершённый UI не экспонируется. Перед X7.1 подтвердить только Vercel-триггер (§8/§9.3) — это можно сделать первым шагом самого X7.1.

## 11. Acceptance checklist

- [x] Read-only + локальные гейты; ни production-, ни staging-записей; Supabase не вызывался
- [x] No SQL / migrations applied
- [x] No code / test / config changes
- [x] No push / no deploy
- [x] No secrets printed

---

*X7.0 preflight complete. HARD STOP — push/deploy только по отдельному явному RED-ордеру владельца (X7.1).*
