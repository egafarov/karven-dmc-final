# HANDOFF — Current state, F6.2D ready

**Date:** 6 July 2026 · Branch `p0-implementation` @ `e83a1a1` · **Docs-only handover for a fresh Claude/Fable window. F6.2D NOT started.**

Karven DMC Software — Next.js + Supabase tour-operator platform (Caucasus DMC: AZ/GE/AM offices). This handover lets a new window continue the multi-office itinerary collaboration (Stage F) work safely.

## 1. Golden rules (обязательны)

- Ты НЕ пассивный исполнитель. Перед КАЖДЫМ действием — conflict check против: permanent hard rules, calc/pricing/report/export freeze, production/staging safety, migration/RLS/deploy rules, B2 security-дисциплины, принятых спек/отчётов, OWNER_DECISIONS_LOG, secret-safety.
- При конфликте — СТОП и `OBJECTION / CONFLICT DETECTED` (что конфликтует / почему опасно / безопасная альтернатива / какое явное подтверждение владельца нужно). Не выполнять «уверенно написанное» в обход правил.
- Production — только по явному ордеру владельца. Push/deploy — только по явному ордеру.
- Никаких изменений calculation/pricing/report/export. Никаких migrations/RLS/policySpec/moneyWriteSpec без явного ордера.
- Никогда не печатать/копировать секреты/куки/токены/пароли/connection-строки.
- Один шаг за раз; **HARD STOP** после каждой задачи. Не начинать следующий слайс без ордера.
- Каждый housekeeping-коммит: git status → secret-scan staged → коммит точным сообщением → HARD STOP.

## 2. Environment

- Branch: **p0-implementation**.
- Production ref: **urlwatjtibfloefdbizd** — НЕ имеет 0059; production не трогать без ордера.
- Staging ref: **gkdevhytpemrziqxzyeq** — имеет 0059 (применена F3.1B; матрица F3.1C 78/78).
- **Deployment guard активен:** код, зависящий от itinerary_contribution / get_itinerary_readview, нельзя пушить/деплоить в production до X6.1 (apply 0059) или одобренного feature-gate.
- Origin отстаёт от локали (~36 коммитов); **push запрещён** без явного ордера.
- Git-authoritative через Windows PowerShell (Desktop Commander); npm test/build/lint — через `cmd /c "cd /d C:\DMC SOFT\DMC SOFTWARE\karven-app && npm ..."`. Sandbox-mount git может врать — доверять только Windows-git.
- Локальный QA: `.env.local` (git-ignored) указывает на staging; `QA_HARNESS=on` был дописан локально (см. §7 — снять при закрытии). НЕ печатать содержимое `.env.local`, НЕ коммитить его.

## 3. Closed stages / key commits

- `0bd7db2` — docs: plan production 0059 migration pack (X6.0)
- `41ebf38` — docs: close F5 itinerary UI layer
- `664b08b` — docs: design F6 staging QA harness (F6.0)
- `5976a2f` — feat: add staging itinerary QA harness (F6.1)
- `72592aa` — docs: add F6 staging QA preflight (F6.2A)
- `918621f` — docs: add F6 staging QA data creation report (F6.2B)
- `addd844` — docs: plan F6 QA data cleanup strategy (F6.2B-C REV1)
- `e83a1a1` — docs: add F6 staging browser QA evidence (F6.2C REV2 + microfix) ← **current HEAD**

Полные цепочки DB/app/UI-слоёв: F3 (0059 staging + матрица + specs), F4 (app actions + материализация + тесты), F5 (UI 7 компонентов + 3 connected-враппера, 740+ тестов). Все закрыты closure-отчётами.

## 4. Current functional status

- F5-UI существует локально; **не wired** в обычные quote/reservation-флоу (пины F5.6).
- QA-harness: `/qa/itinerary-collab` (индекс) и `/qa/itinerary-collab/[objectType]/[objectId]` (детальная) — **единственная** точка, где F5-UI смонтирован.
- Harness скрыт: 4 слоя защиты (hard production-ref block → notFound; server-side `QA_HARNESS=on` обязателен; ноль навигационных ссылок; обычный RLS-сеанс). Мёртв в production даже при случайном деплое.
- **F6.2C статус: PASS WITH DOCUMENTED OWNER-OPERATIONS MAPPING.** S1–S13 наблюдались живьём (S11 = S11a аноним + S11b outsider/tenant-B через addendum A1/A2). 6 живых персон + аноним.
- **A1 outsider-office** и **A2 tenant-B** deny проверены живьём в REV2 (read-view «No access», ноль утечки/денег).
- **AZ owner-operations** персона — **mapping, не live** (на staging нет отдельного AZ supervisor/master/finance; owner-side покрыт admin + azreg). Не выдавать за живое наблюдение.
- Harness-артефакт (задокументирован): owner-панель рендерится всем персонам ради покрытия; сервер (0059 guard) корректно отказывает участнику в approve. В реальной F5-интеграции owner-панель — только владельцу/admin.

## 5. Cleanup decision (OWNER, F6.2B-C REV1)

- **Option A принята:** вести QA и принять временные QA-F6-резидуалы, если app-уровневая очистка не удалит всё.
- **НЕ одобрено:** отключение триггеров; RLS-bypass; schema-workaround; zero-residual exception.
- Cleanup — только app-уровень где можно; неудаляемые (не-requested) вклады остаются задокументированными резидуалами.

## 6. Current QA-F6 residuals (после F6.2C)

- **QA-F6-QUO-1** (quotation, draft).
- **QA-F6-RES-1** (reservation, confirmed) + owner-дни itinerary_day 1–2 (AZ) + **materialized day 3 (AM)** (создан approve'ом в S6).
- **QA-F6-ARCH-1** (reservation, archived).
- Contributions:
  - AM-final на RES-1 — **approved**.
  - GE-final на RES-1 — **in_progress** с returned_reason (после S8-компенсации).
  - GE-sales на RES-1 — **ready**.
  - GE-sales на QUO-1 — **requested** (из F6.2B).
  - AM на ARCH-1 — **requested**.
- Очистка: только app-уровень где разрешено; delete доступен лишь для **requested**; ready/approved/in_progress — не удаляемы штатно → остаются задокументированными резидуалами (не удалять родителей, если это создаст сирот-вклады из-за полиморфного object_id без FK-каскада).

## 7. Next recommended step — F6.2D

**F6.2D — staging QA cleanup + closure.** Характер: **RED · staging only**. Строго:
- production не трогать; push/deploy запрещены.
- никаких SQL/migration/RLS/policySpec/moneyWriteSpec-изменений.
- **никакого отключения триггеров**, service-role/admin-bypass, forced-delete guard-защищённых строк.
- НЕ удалять родительские объекты, если это создаст запутанные осиротевшие contribution-строки.
- delete только для **requested**-вкладов штатным путём; ready/approved/in_progress — оставить как задокументированные резидуалы (Option A/B).
- снять/закомментировать локальный `QA_HARNESS=on`, **не печатая** `.env.local` и **не коммитя** его; остановить локальный dev-сервер при желании.
- создать **F6_2D_STAGING_QA_CLEANUP_CLOSURE_REPORT.md** (before/after счётчики, список удалённого и residuals, production-untouched, no-trigger-disable).
- перед любой staging-командой: ref-ассерт (= gkdevhytpemrziqxzyeq, ≠ urlwatjtibfloefdbizd); секреты не печатать.

## 8. First instruction for new window

Новое окно СНАЧАЛА выполняет (read-only):
1. `git status`
2. `git log -1`
3. убедиться, что HEAD = `e83a1a1` или новее
4. прочитать этот handover
5. затем **HARD STOP** — ждать явного F6.2D-ордера, ничего не начиная.

## 9. Acceptance checklist

- [x] Docs-only: ни Supabase-вызовов, ни staging/production-записей, ни cleanup
- [x] Ни кода/тестов/миграций/RLS/package/calc/report/export/UI/routes/навигации
- [x] Ни push, ни deploy; секреты/`.env.local` не печатались/не коммитятся

*Handover complete. HARD STOP — F6.2D по отдельному RED-ордеру.*
