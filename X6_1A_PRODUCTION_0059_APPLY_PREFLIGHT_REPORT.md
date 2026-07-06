# X6.1A — Production 0059 apply preflight report

**Date:** 6 July 2026 · Branch `p0-implementation` @ `b76ce2c` · Risk tier: **RED · read-only preflight** · По плану X6.0 (`X6_0_PRODUCTION_0059_MIGRATION_PACK_PLAN.md`)

---

## 1. Executive summary

**X6.1A result: READY FOR OWNER CONFIRMATION TO APPLY 0059 IN X6.1B.** Это preflight-отчёт: 0059 **НЕ применялась**, в production **не было ни одной записи**, в staging — тоже (оба ref'а читались только SELECT'ами по метаданным). Push/deploy не выполнялись. Все STOP-условия X6.0 §8 проверены — ни одно не сработало. Production-леджер оканчивается ровно на 0058; 0059-объекты в production отсутствуют; policy-базлайн production байт-в-байт совпадает со staging. Единственные оставшиеся условия для X6.1B — подтверждения владельца (§6).

## 2. Safety confirmation

- Production ref подтверждён перед каждым чтением: `urlwatjtibfloefdbizd` (каждый вызов — с явным project_id; всего 3 вызова на production, все SELECT-only).
- Staging ref для parity: `gkdevhytpemrziqxzyeq` (2 вызова, SELECT-only, ноль записей).
- Ни одной write/apply/DDL-команды не выполнено ни на одном ref.
- `apply_migration` / `run migration` / push / deploy — не вызывались.
- Секреты/куки/токены/пароли/connection-строки не печатались; env-файлы не читались.

## 3. Git / migration state

- Branch: `p0-implementation`; HEAD: `b76ce2c` — "docs: close F6 staging QA cleanup".
- Tracked tree чист (изменённых tracked-файлов нет); staged до создания отчёта — пуст.
- Origin отстаёт от локали на **38 коммитов** (ahead 38 / behind 0); push запрещён и не выполнялся.
- **Файл миграции:** `karven-app/supabase/migrations/0059_itinerary_contribution.sql` · 26 045 bytes · SHA256 `8D486AB4C1DDF6EC009B95C2D5E27EE8D6CF07EAC21BD16AD630B52D9295FFE2`.
- Checksum **байт-в-байт совпадает** с зафиксированным в X6.0 §2 (REV4, коммит `9bf0a38`) — это та же миграция, что применена к staging (`20260705170527`). **Правки миграции не требуются.**

## 4. Production read-only findings (`urlwatjtibfloefdbizd`)

| Проверка | Ожидание (X6.0) | Факт | Статус |
|---|---|---|---|
| Последняя миграция леджера | 0058 `invoice_insert_amf` | `20260704144458 invoice_insert_amf` (перед ней `payment_rls_mirror`, `guide_cash_delete_amf`) | ✅ |
| 0059 в леджере | отсутствует | 0 записей (`%0059%` / `%itinerary_contribution%`) | ✅ |
| Всего записей леджера | — | 59 | ✅ (0058 — последняя) |
| Таблица `public.itinerary_contribution` | отсутствует | `to_regclass` → NULL | ✅ |
| RPC `public.get_itinerary_readview` | отсутствует | 0 | ✅ |
| 5 private-функций 0059 | отсутствуют | 0 | ✅ |
| Политики на `itinerary_contribution` | 0 | 0 | ✅ |
| Public-политики (базлайн) | 101 | **101** | ✅ |
| Policy-parity со staging | fingerprint неизменен | digest 101 старых политик = `2d22ab29c31568c7671abb44c3445da0` — **идентичен staging** (одинаковый запрос на обоих ref) | ✅ |
| `quotation_select` / `reservation_select` qual-md5 | `408a934978e883afce096fb85686fcf6` | оба = `408a934978e883afce096fb85686fcf6` | ✅ |

Примечания:
- Первичный подсчёт `pg_policies` дал 103 — расхождение разъяснено: 2 политики в схеме `cron` (служебные, есть и на staging: `cron:2`). Базлайн X6.0 (101) относится к `public` — подтверждён точно.
- Исторический fingerprint X4.1/F3 (`70b489b6…`) вычислялся другим методом; вместо воспроизведения метода выполнена более сильная проверка — **кросс-ref парность идентичным запросом** (digest совпал байт-в-байт). Drift-а старых политик нет.
- Данные production не читались (только метаданные схемы/леджера/политик); бизнес-данные не затрагивались.

**Блокеров нет.**

## 5. Staging reference findings (`gkdevhytpemrziqxzyeq`, read-only)

- 0059 в леджере: `20260705170527` ✅
- Таблица `itinerary_contribution` существует ✅ · RPC `get_itinerary_readview` существует ✅ · 5 private-функций ✅ · 4 RLS-политики новой таблицы ✅
- Политики: `public:105` = 101 старых + 4 новых ✅ (101 старых байт-идентичны production)
- Известные прогоны: F3.1B apply PASS (15/15), F3.1C матрица 78/78 PASS, F6.2C browser QA PASS, F6.2D cleanup closed (`b76ce2c`).
- Записей в staging в этом шаге не было.

## 6. Future X6.1B apply checklist (draft — НЕ исполнялось)

Обязательные подтверждения владельца перед X6.1B:

1. **Явное RED-одобрение**: «можно применять 0059 к production» — без него X6.1B не стартует.
2. **Backup/PITR**: владелец подтверждает статус свежего backup/PITR production (как в X4.1; если PITR не подтверждён — владелец явно принимает статус).
3. **Окно**: миграция аддитивная и быстрая; формальное окно не обязательно, но momento применения подтверждает владелец (вне активной работы).

Протокол X6.1B (по X6.0 §5, дизайн):

- Pre-apply snapshot (read-only): леджер = 0058 · public-политики = 101 · digest = `2d22ab29…` · таблицы 0059 нет · бизнес-счётчики (quotation/reservation/itinerary_day/payment/invoice/cost/commission/guide_cash).
- CHECKPOINT владельцу простым языком (формат X4.1).
- **Apply ровно одной миграции**: файл `0059_itinerary_contribution.sql` байт-в-байт из репо (SHA256 сверить = `8D48…FFE2`), через `apply_migration`, target ref строго `urlwatjtibfloefdbizd` (перекрёстный ref-ассерт в каждом шаге).
- **STOP при любой ошибке** (транзакция откатится сама; верифицировать леджер/политики; повтор только с отдельного разрешения владельца).
- Post-apply верификация (X6.0 §6): леджер включает 0059 · таблица+CHECK'и+индексы · 3 триггера · 5 функций + RPC (revoke/grant 0039-паттерн) · ровно +4 политики (101→105 public) · digest старых 101 неизменен (`2d22ab29…`) · quotation_select/reservation_select qual-md5 = `408a9349…` · read-view money-скан (16-позиционный список F3.0 §5) = 0 · бизнес-счётчики идентичны pre-apply · contribution-строк 0.
- Rollback-план: rollback-блок зашит в шапку 0059 (drop 4 policies → 3 triggers → 5 functions → table); безопасен, пока contribution-строк 0 (на проде их будет ровно 0); вторая линия — backup/PITR. STOP вместо rollback при любом отклонении от ожидаемого diff'а (+1 таблица/+5 функций/+3 триггера/+4 политики).
- Отчёт `X6_1B_…` → **HARD STOP. Ни push, ни deploy в том же шаге**; housekeeping-коммит отчёта — отдельным ордером.

## 7. Recommendation

**READY FOR OWNER CONFIRMATION TO APPLY 0059 IN X6.1B.** Все технические предусловия X6.0 §4.1/4.3/4.4 подтверждены read-only проверками; блокеров нет. Открытые пункты — только владельческие: RED-одобрение apply, подтверждение backup/PITR, подтверждение момента применения (§6.1–6.3).

## 8. Acceptance checklist

- [x] Read-only only (production: 3 SELECT-вызова; staging: 2 SELECT-вызова)
- [x] No production writes; 0059 **НЕ применялась**
- [x] No staging writes
- [x] No SQL apply / no migrations / no RLS changes / no policySpec / no moneyWriteSpec
- [x] No code / tests / package / calc / report / export / UI / routes / navigation changes
- [x] No push / no deploy (deployment guard активен; origin behind by design)
- [x] No secrets printed

---

*X6.1A preflight complete. HARD STOP — X6.1B только по отдельному RED-ордеру владельца с подтверждениями §6.*
