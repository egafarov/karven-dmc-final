# F6.0 — Staging QA harness: DESIGN

**Date:** 5 July 2026 · Branch `p0-implementation` @ `41ebf38` · **Docs-only. Ни кода, ни routes, ни Supabase-вызовов, ни staging/production-записей. Live-QA НЕ выполнялся.**

## 1. Current state

F3 DB-слой (0059: таблица/триггеры/RPC/4 политики) — **на staging**, верифицирован (78/78). F4 actions + материализация — локально в ветке, покрыты тестами. F5 UI (7 компонентов, 3 connected-точки) — локально, **не wired**: недостижим из routes/pages/навигации (пины F5.6). **Production НЕ имеет 0059**; deployment-guard активен; push/deploy запрещены.

## 2. Recommended future F6.1 approach — ОДНА рекомендация

**Скрытый QA-harness route** `/qa/itinerary-collab/[objectType]/[objectId]` (+ индекс `/qa/itinerary-collab` со списком доступных объектов), собирающий на одной странице все connected-компоненты (owner-флоу, participant-редактор, read-view панель, readiness-виджет, WARN-баннер). Защита — четыре независимых слоя:

1. **Hard server-side production block:** первая строка server-компонента — проверка `NEXT_PUBLIC_SUPABASE_URL`: если ref = production (`urlwatjtibfloefdbizd`) → `notFound()`. Блок срабатывает даже при ошибочном деплое.
2. **Явный env-флаг:** страница рендерится только при `QA_HARNESS=on` (server-side env, НЕ NEXT_PUBLIC; значение задаётся только в staging/local окружении; в Vercel-production переменная не создаётся вовсе).
3. **Никаких ссылок:** ни навигация, ни меню, ни один существующий экран не ссылается на /qa/* — доступ только прямым URL (пин в F6.1-тестах).
4. **Auth как обычно:** RLS-сессия пользователя; неавторизованный → редирект на /login (существующий middleware); фактические права режет DB (0059) + actions.

Обязательный **видимый баннер «STAGING QA ONLY»** (красная полоса сверху страницы) + подпись environment-ref. Admin/owner-специфика не требует отдельного гейта — права разруливают RLS/guards; harness лишь отображает то, что персоне позволено.

## 3. Future F6.1 implementation boundaries

F6.1 подключает F5-UI **только** внутрь harness-route. Запрещено: любые изменения нормальных quote/reservation-флоу и их страниц; calculation/pricing/report/export-логики; RLS/миграций; policySpec/moneyWriteSpec; deploy/push. Разрешено: новая папка `app/qa/itinerary-collab/*` (page + маленький server-loader данных объекта через существующие RLS-чтения), обновление wiring-пинов тестов («санкционированный импортёр UI = qa-harness»), env-флаг в `.env.local`/staging-окружении. Гейты стандартные (test/lint/build + secret-scan + автокоммит по ордеру).

## 4. Seven-person QA plan (персоны = живые staging-пользователи B2-матрицы)

| Персона (staging-роль) | Должен видеть | Может делать | Должно быть отказано |
|---|---|---|---|
| **Admin** (admin AZ) | всё: оба флоу, все вклады, read-view | request/return/delete/approve; править контент любого вклада | — (полные права; негативы не применимы) |
| **Owner office sales** (regular AZ — офис-владелец объекта) | owner-панель своих объектов, вклады всех офисов по объекту, read-view | request/review/return/approve/delete | править контент чужого вклада (DB guard: only contributing office) |
| **Owner office operations** (supervisor/master AZ*) | как owner-sales | как owner-sales (can_manage AZ) | approve чужого объекта вне субдерева |
| **Georgia participant** (regular GE) | «My contributions» со своими частями; read-view объектов с GE-вкладом | save draft / mark ready / re-submit | approve (кнопки нет; action → deny); self-add request; edit после ready/approved; видеть money |
| **Armenia participant** (regular AM) | свои AM-части; read-view только объектов с AM-вкладом | как GE-участник по своим частям | видеть/править GE-вклады; read-view объектов без AM-вклада → «No access» |
| **Outsider office user** (regular GE на чисто-AZ объекте без GE-вклада) | пустой список; read-view → «No access to this itinerary.» | ничего | SELECT вкладов (0 строк), любой write, read-view |
| **Read-only / unauthorized** (без сессии / чужой tenant-B) | /qa/* → redirect на /login; tenant-B: пустые списки, read-view null | ничего | всё; тенант-изоляция подтверждается |

\* если на staging нет отдельного supervisor AZ-пользователя — фиксацию делает существующая персона master GE на GE-объекте (owner-семантика та же); уточняется в F6.2-препфлайте.

## 5. Browser QA scenarios (script для будущего F6.2)

S1 owner: Request part (GE, sales, note) → строка requested. S2 GE-участник: заполняет дни → Save draft → статус in_progress. S3 GE: Mark ready → ready, ready_at виден. S4 owner: Return с причиной → in_progress, причина в amber-плашке у участника. S5 GE: правит → Ready повторно → **returned_reason исчез (REV4)**. S6 owner: Approve → approved; дни в snapshot.program/itinerary_day (проверка на документе). S7 участник: read-view панель показывает весь itinerary + бейджи офисов. S8 конфликт: вклад с dayNo существующего owner-дня → Approve → красная плашка «Day N belongs to…», статус вернулся in_progress. S9 stale lock: два окна, сохранение со старым updatedAt → conflict-баннер, форма не очищена. S10 archived: бронь архивируется (тест-фикстура) → все writes → «archived (read-only)». S11 unauthorized: outsider/аноним по прямому URL → deny/login. S12 **no-money**: участник — на harness-странице и в DOM/network-ответах нет ни одного money-поля (DevTools-проверка ответа RPC). S13 участник жмёт approve через консоль (fetch action) → deny DB.

## 6. Staging test data plan (создание — только в F6.2, с cleanup'ом)

Тенант A + офисы AZ/GE/AM — существующие. Пользователи — существующая семёрка B2 (+ tenant-B контроль). Объекты: 1 тестовая quotation (AZ, префикс QA-F6) + 1 тестовая reservation (AZ, confirmed) — создаются заново, НЕ AUDIT-фикстуры. Вклады: sales (GE) и final (AM) на брони + sales (GE) на квоте. Конфликт-фикстура: owner-день day_no=2 + вклад с dayNo=2. Archived-фикстура: вторая мини-бронь → archived после S10-подготовки. **Cleanup:** все QA-объекты помечаются префиксом `QA-F6-`; по завершении — удаление вкладов (return→delete недоступен после начала работы → правка статусов admin'ом запрещена вне машины → cleanup через удаление родительских объектов admin'ом либо оставление с префиксом и отчётом); точный порядок фиксируется в F6.2-препфлайте; бизнес-счётчики до/после — в отчёт.

## 7. Evidence checklist (собирает F6.2)

Скриншоты на персону (список/редактор/read-view/harness-баннер) · proof allowed-действий (S1–S7) · proof denied (S8–S13: плашки/ошибки) · **no-money proof** (скриншот DevTools network-ответа RPC участника) · approve/материализация proof (документ до/после) · конфликт-proof (плашка + вернувшийся статус) · cleanup-подтверждение (счётчики до/после, список остаточных QA-объектов).

## 8. Deployment guard (повтор — действует)

Production по-прежнему НЕ имеет 0059. **Никакого push/deploy.** Будущий production-деплой требует X6.1 (apply 0059 по X6.0-плану) ЛИБО одобренного feature-gate — отдельными ордерами. Harness спроектирован так, что даже при ошибочном деплое он мёртв в production (двойной блок: env-флаг отсутствует + hard ref-check). F6.0 — docs-only.

## 9. Next steps

**F6.1** — реализация скрытого staging/local QA-harness (§2–§3, отдельный RED-ордер). **F6.2** — живой 7-персонный staging-QA по скрипту §5 с данными §6 и evidence §7. **F6.3** — закрытие staging-QA отчётом. **X6.1** — production apply 0059 — позже, отдельным RED-ордером (независим от F6.x; рекомендуемый момент — после зелёного F6.2).

## Acceptance checklist

- [x] Docs-only: ни кода, ни тестов, ни routes/навигации, ни Supabase, ни staging/production-записей, ни push/deploy

*F6.0 design complete. HARD STOP — жду ревью и отдельный F6.1-ордер.*
