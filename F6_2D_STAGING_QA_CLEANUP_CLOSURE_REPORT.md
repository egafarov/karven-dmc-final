# F6.2D — Staging QA Cleanup + Closure Report

**Date:** 6 July 2026 · Branch `p0-implementation` · Base HEAD at start: `4a900d6` · Risk tier: **RED · staging only** · Owner cleanup decision: **Option A** (F6.2B-C REV1)

---

## 1. Executive summary

F6.2D выполнен. Cleanup проведён **только на staging** (`gkdevhytpemrziqxzyeq`) и **только штатным app/guard-путём** через QA harness `/qa/itinerary-collab` под живой admin-сессией владельца (tenant-A). Удалён **1 из 2** requested-вкладов (GE-sales на QUO-1). Второй requested-вклад (AM на ARCH-1) штатно заблокирован archived-guard'ом сервера — оставлен как задокументированный residual в соответствии с Option A. Ready/approved/in_progress вклады не тронуты. Родительские объекты QA-F6 не удалялись (осиротевшие вклады не созданы). Production не тронут. Push/deploy не выполнялись. Триггеры не отключались, RLS/schema-bypass не применялись. Локальный `QA_HARNESS=on` снят, dev-сервер остановлен.

**Результат: F6.2D CLOSED — cleanup выполнен в разрешённых границах, residuals задокументированы и приняты по Option A.**

## 2. Safety confirmation

- Staging ref подтверждён до любых действий: `list_projects` → target `gkdevhytpemrziqxzyeq` (karven-staging); дополнительный ассерт — наличие миграции 0059 (version `20260705170527`) в `supabase_migrations.schema_migrations`.
- Production ref `urlwatjtibfloefdbizd` **не использовался ни в одном вызове** (единственное упоминание — в метаданных `list_projects`, read-only).
- Все SQL-вызовы — **SELECT-only** (снапшоты/верификация). Ни одного INSERT/UPDATE/DELETE/DDL через SQL.
- Удаление — только через штатный app-экшен «Delete request» harness-UI под RLS-сессией admin.
- Секреты/куки/токены/пароли/connection-строки не печатались и не копировались. Содержимое `.env.local` не выводилось (проверки — только boolean/счётчики).
- Триггеры не отключались; `session_replication_role` не использовался; service-role/admin-bypass не применялся.
- `.env.local` git-ignored (`git check-ignore` → ignored), не tracked, не staged, не закоммичен.
- Аутентификация: владелец вручную вошёл как admin в окне браузера; Claude пароли не запрашивал и не вводил, куки не инспектировал.

## 3. Before-cleanup snapshot (staging, SELECT-only)

**Родительские объекты — 3:**

| Объект | id | Статус |
|---|---|---|
| quotation `QA-F6-QUO-1 Sales collab` | `9d6796a7-4b4f-49b3-9f83-bb653699ad96` | draft |
| reservation `QA-F6-RES-1 Final collab` | `7e9e71b4-c665-45e9-9cb1-106122294f2c` | confirmed |
| reservation `QA-F6-ARCH-1 Archived case` | `8712eaca-104b-4cea-8123-ceea911e7a7b` | archived |

**Contributions — 5:**

| id | Объект | Stage/Office | Статус |
|---|---|---|---|
| `9aebdc50-40db-477d-b0be-ea88f0302e46` | QUO-1 | sales / GE | requested |
| `4625e1c4-9646-48e1-b1a1-8c4822662860` | ARCH-1 | final / AM | requested |
| `9ad8a43f-dd7c-458b-9146-7e56ca2ffd76` | RES-1 | final / GE | in_progress (returned_reason set) |
| `65841775-d80f-4fe3-8e9e-c76d7f304736` | RES-1 | final / AM | approved |
| `a4a3d012-9f6d-40b9-8c3d-d2985a1c483a` | RES-1 | sales / GE | ready |

**itinerary_day — 3 (все на RES-1):**

| id | Day | Office | Title |
|---|---|---|---|
| `84fa5ecb-220d-46ec-94ca-1c58c325de88` | 1 | AZ | QA-F6 Arrival (owner day) |
| `3167298f-0363-4a61-ae0d-b20deb5b8d26` | 2 | AZ | QA-F6 Baku city (owner day) |
| `42a27e3a-2ef1-4631-b936-c8862d8d031c` | 3 | AM | Yerevan day (AM) — материализован approve'ом в S6 |

**Счётчики before: parents 3 · contributions 5 · itinerary_day 3.**

Снапшот полностью совпал с handoff §6 — расхождений нет.

## 4. Cleanup actions performed

| # | Объект | Действие | Метод | Результат | Штатный путь? |
|---|---|---|---|---|---|
| 1 | Contribution `9aebdc50` (GE-sales QUO-1, requested) | Delete request | Harness UI `/qa/itinerary-collab/quotation/9d6796a7-…`, кнопка «Delete request», admin-сессия | **Удалён** (подтверждено DB read-back: строка отсутствует) | Да — штатный app-экшен для untouched request |
| 2 | Contribution `4625e1c4` (AM-final ARCH-1, requested) | Delete request (попытка) | Harness UI `/qa/itinerary-collab/reservation/8712eaca-…`, кнопка «Delete request», admin-сессия | **Отказ сервера: «reservation is archived (read-only)»** — archived-guard. Действие остановлено, bypass не применялся | Да — попытка штатная; отказ = корректная работа guard'а |

Прочее (не выполнялось намеренно): ready/approved/in_progress вклады не удалялись и не даунгрейдились; родительские QUO-1/RES-1/ARCH-1 не удалялись (на них остаются 4 вклада — удаление создало бы сирот при полиморфном `object_id` без FK-каскада).

Примечание к UI: после удаления №1 повторный клик вернул штатное сообщение «The request was not found, or it can no longer be deleted (only untouched requests can be)» — подтверждение, что удаление уже состоялось и повторное недоступно.

## 5. After-cleanup snapshot (staging, SELECT-only)

- **Родительские объекты — 3 (без изменений):** QUO-1 draft · RES-1 confirmed · ARCH-1 archived.
- **Contributions — 4:**

| id | Объект | Stage/Office | Статус |
|---|---|---|---|
| `4625e1c4-9646-48e1-b1a1-8c4822662860` | ARCH-1 | final / AM | requested (archived-guard block) |
| `9ad8a43f-dd7c-458b-9146-7e56ca2ffd76` | RES-1 | final / GE | in_progress (returned_reason) |
| `65841775-d80f-4fe3-8e9e-c76d7f304736` | RES-1 | final / AM | approved |
| `a4a3d012-9f6d-40b9-8c3d-d2985a1c483a` | RES-1 | sales / GE | ready |

- **itinerary_day — 3 (без изменений).**

**Счётчики after: parents 3 · contributions 4 (−1) · itinerary_day 3.**

Верификация: production не тронут (ни одного вызова с production ref); pricing/calc/report/export-таблицы не изменялись (SQL был SELECT-only; app-экшен затронул только `itinerary_contribution`); push/deploy не выполнялись.

## 6. Residuals (приняты по Owner decision Option A)

| id / объект | Статус | Почему остаётся | Приемлемо по Option A | Опциональное будущее действие |
|---|---|---|---|---|
| `4625e1c4` — AM-final на ARCH-1 | requested | Archived-guard сервера блокирует любые записи по архивной резервации; bypass не одобрен | Да — guard работает по назначению; временный QA-резидуал | Разархивировать ARCH-1 штатно → удалить request → заархивировать обратно (только по отдельному ордеру) |
| `65841775` — AM-final на RES-1 | approved | Approved не удаляем штатно; удаление не одобрено | Да | Только по отдельному ордеру владельца с явным одобрением пути |
| `9ad8a43f` — GE-final на RES-1 | in_progress + returned_reason | In_progress не удаляем штатно (результат S8-компенсации) | Да | То же |
| `a4a3d012` — GE-sales на RES-1 | ready | Ready не удаляем штатно | Да | То же |
| QUO-1 / RES-1 / ARCH-1 (родители) | draft / confirmed / archived | На них остаются вклады; удаление родителей создало бы осиротевшие вклады (полиморфный `object_id` без FK-каскада) | Да | Удалять только после/вместе с очисткой вкладов |
| itinerary_day 1–3 на RES-1 (вкл. материализованный day 3 AM) | — | Принадлежат живой RES-1; удаление дней не входило в разрешённый скоуп | Да | По отдельному ордеру |
| `karven-app/qa_dev_server.log` (локальный, untracked) | — | Секрет-паттернов не обнаружено (0 hits); оставлен untracked, не коммитится | Да | Владелец может удалить вручную |

## 7. F6.2 overall closure

- **F6.2A** — staging QA preflight (`72592aa`): среда/персоны/ref-safety подтверждены.
- **F6.2B** — QA data creation (`918621f`): созданы QA-F6-QUO-1/RES-1/ARCH-1 + вклады.
- **F6.2B-C REV1** — cleanup strategy (`addd844`): владелец принял Option A; bypass-опции отклонены.
- **F6.2C** — browser QA (`e83a1a1`): PASS with documented owner-operations mapping; S1–S13 живьём; A1 outsider / A2 tenant-B deny живьём; ноль утечек.
- **F6.2D** — cleanup + closure (этот отчёт): 1 requested-вклад удалён штатно; 1 заблокирован archived-guard'ом → residual; harness выключен локально (`QA_HARNESS` снят, dev-сервер остановлен); residuals задокументированы.

**Стадия F6.2 закрыта целиком.**

## 8. Deployment guard (повтор)

- Production `urlwatjtibfloefdbizd` **по-прежнему не имеет 0059**.
- Push/deploy в рамках F6.2D **не выполнялись**; origin по-прежнему отстаёт от локали.
- Деплой кода, зависящего от `itinerary_contribution` / `get_itinerary_readview`, в production **остаётся заблокирован** до X6.1 (применение 0059) или одобренного feature-gate.

## 9. Next recommendation

Рекомендация: **X6.1 — production 0059 apply preflight, только по отдельному RED-ордеру владельца.** Staging QA полностью закрыт, дальнейшая ценность — в подготовке безопасного применения 0059 к production (preflight/backup/rollback-план, без самого apply до явного ордера). Альтернатива: остановиться здесь (staging QA complete, no deploy) — тоже безопасно; F6.3 как отдельная стадия закрытия не требуется, т.к. закрытие F6.2 зафиксировано этим отчётом.

## 10. Acceptance checklist

- [x] Staging only (`gkdevhytpemrziqxzyeq`, ассерт по 0059)
- [x] Production untouched (ни одного вызова с `urlwatjtibfloefdbizd`)
- [x] No push / no deploy
- [x] No SQL-записей / migrations / RLS-изменений (SQL — SELECT-only)
- [x] No trigger disable / no `session_replication_role`
- [x] No service-role / admin bypass (только RLS-сессия admin в UI)
- [x] No code / tests / routes / navigation changes
- [x] No pricing / calc / report / export changes
- [x] No secrets printed (`.env.local` не выводился и не коммитится)
- [x] Residuals documented (§6), приняты по Option A

---

*F6.2D closed. HARD STOP — следующий слайс только по отдельному ордеру владельца.*
