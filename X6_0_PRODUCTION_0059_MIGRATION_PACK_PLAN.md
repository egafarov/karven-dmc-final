# X6.0 — Production migration pack plan: 0059_itinerary_contribution

**Date:** 5 July 2026 · Branch `p0-implementation` @ `379950c` · **PLANNING ONLY: ни SQL, ни Supabase-вызовов, staging/production не тронуты, apply НЕ начат.**

## 1. Executive summary

**X6.0 result: READY** — план будущего production-пакета зафиксирован. Рекомендуемый пакет: **применение к production РОВНО ОДНОЙ миграции `0059_itinerary_contribution`** по X2-протоколу (прецедент — успешный X4.1). Зачем до любого push/deploy F-функциональности: F4-код уже живёт в общей ветке `p0-implementation` и ссылается на объекты 0059 — deployment-guard (F4.0 §10) блокирует деплой ветки в прод, пока прод не получит 0059 (либо не появится одобренный feature-gate). Применение 0059 развязывает этот узел и делает схему прода готовой; деплоить оно ничего не деплоит. Само применение — только будущим RED-ордером **X6.1** с вашими чекпойнтами.

## 2. Scope

**Включено ровно одно:** `karven-app/supabase/migrations/0059_itinerary_contribution.sql` (REV4; sha256 `8D486AB4C1DDF6EC009B95C2D5E27EE8D6CF07EAC21BD16AD630B52D9295FFE2`; закоммичена в `9bf0a38`). **Исключено:** деплой app-кода · UI · F5 · любые изменения calculation/pricing/report/export · любые миграции 0060+ · любые правки политик вне 0059 (существующие политики миграция не трогает by design).

## 3. Current known state (из принятых отчётов)

Staging (`gkdevhytpemrziqxzyeq`): 0059 применена (леджер `20260705170527`) и верифицирована — **F3.1B apply PASS** (15/15), **F3.1C матрица 78/78 PASS**, fingerprint 101 старых политик байт-неизменен (`70b489b688459389b6ab8a2af5d78b0f`), итог 105 политик. **F3.1D** — спеки/структурные тесты PASS (519→655 к концу F4). Production (`urlwatjtibfloefdbizd`): леджер до `invoice_insert_amf` (0058, X4.1), **0059 НЕТ**; после X5 прод живой (владелец залогинен), бизнес-данных на момент X5.1 — 0 строк. **F4 app-слой закрыт** (`379950c`), actions не wired, deployment-guard активен.

## 4. Pre-apply requirements (обязательные подтверждения перед X6.1)

1. Цель — **только** production ref `urlwatjtibfloefdbizd`; staging `gkdevhytpemrziqxzyeq` не должен фигурировать ни в одном вызове фазы apply (перекрёстная проверка ref в каждом шаге — как в X4.1).
2. **Backup/PITR подтверждён владельцем** (статус свежего physical backup; PITR — как в X4.1: если не подтверждён, владелец явно принимает статус).
3. Production-леджер оканчивается на **0058** (`invoice_insert_amf`); **0059 в леджере отсутствует** — иначе STOP.
4. Pre-apply snapshot: policy count/fingerprint (ожидаемо 101 / `70b489b6…` — паритет со staging-базлайном после X4.1), бизнес-счётчики (quotation/reservation/itinerary_day/payment/invoice/cost/commission/guide_cash), отсутствие таблицы itinerary_contribution.
5. Окно: миграция аддитивная и быстрая; формальное maintenance-окно не обязательно, но применение — вне активной работы пользователей (сейчас пользователь один — владелец); владелец подтверждает момент.
6. **Явное RED-одобрение владельца** («можно применять 0059») — без него X6.1 не стартует.

## 5. Future X6.1 apply protocol (RED, дизайн)

Preflight snapshot (§4.3–4.4, read-only) → CHECKPOINT владельцу (простым языком, формат X4.1) → **apply ровно одной миграции 0059** (файл байт-в-байт из репо, `apply_migration`) → **STOP при любой ошибке** (по X4.1-прецеденту: транзакция откатывается сама; верифицировать леджер/политики/полсхемы; повтор — только с отдельного разрешения владельца) → верификация: леджер включает 0059 · таблица/функции/триггеры/RLS созданы · **ровно +4 политики** (101→105) · fingerprint старых 101 байт-неизменен · quotation_select/reservation_select qual-md5 = `408a934978e883afce096fb85686fcf6` · read-view money-скан чист · бизнес-счётчики не изменились → production apply report (`X6_1_…`) → HARD STOP. **Ни deploy, ни push в этом же шаге.** Housekeeping-коммит отчёта — отдельным ордером.

## 6. Verification checklist after future apply

- [ ] Леджер: `0059_itinerary_contribution` присутствует, предыдущая запись — 0058
- [ ] Таблица `itinerary_contribution` существует; 4 CHECK'а (object_type/stage/status/days-array), UNIQUE, PK+2 индекса
- [ ] Триггеры: `itinerary_contribution_touch` · `itinerary_contribution_guard` · `audit_itinerary_contribution`
- [ ] Функции: `private.itinerary_object_info` · `private.is_itinerary_object_owner` · `private.jsonb_has_money_key` (REV3-нормализация) · `private.itinerary_contribution_touch/guard` · `public.get_itinerary_readview` (+ revoke/grant 0039-паттерн)
- [ ] Ровно 4 RLS-политики новой таблицы; RLS enabled; всего 105
- [ ] Fingerprint 101 старых политик = pre-apply = `70b489b688459389b6ab8a2af5d78b0f` (paritет со staging)
- [ ] quotation_select / reservation_select не изменены
- [ ] Read-view вызов на прод-фикстуре (или пустом объекте): запрещённые ключи (16-позиционный список F3.0 §5) = 0 вхождений
- [ ] Бизнес-счётчики идентичны pre-apply; contribution-строк 0; audit-residue 0

## 7. Rollback strategy

Rollback-блок зашит в шапку 0059 (точный DDL: drop 4 policies → 3 triggers → 5 functions → table — именно в этом порядке). **Когда безопасен:** всегда, пока в `itinerary_contribution` нет данных — а на проде их будет **ровно 0** (F-UI не существует, actions не задеплоены, создать строку некому). Если бы данные были — потерялись бы только черновики вкладов (осознанно; базовые квоты/брони/деньги не затрагиваются никогда). Fallback второй линии — backup/PITR (§4.2). **STOP вместо rollback**, если верификация показывает что-либо за пределами ожидаемых +4 политик/+1 таблицы/+5 функций/+3 триггеров — сначала диагноз, потом решение владельца.

## 8. Risks and STOP conditions

STOP немедленно, если: production-леджер НЕ на 0058 · 0059 уже в леджере · policy-drift от базлайна X4.1/F3 (fingerprint ≠ `70b489b6…` ДО apply) · любая необходимость править quotation_select/reservation_select · любое money-поле в contribution/read-view · пакет каким-либо образом задевает pricing/cost/invoice/payment/report/export-объекты · read-view money-скан дал вхождение · policy-diff после apply ≠ ровно +4 · любое изменение production-данных вне метаданных схемы/леджера. Любой STOP = отчёт владельцу, никаких самостоятельных ремонтов.

## 9. Relationship to F5 / deploy

F5-UI можно проектировать и разрабатывать локально и QA-ить на staging (там 0059 есть) **независимо от X6.1**. Применение production 0059 **не деплоит ничего** — оно только готовит схему; guard на push/deploy остаётся в силе до отдельного deploy-решения (своя X-фаза, свой ордер). Порядок, согласованный с владельцем: X6.0 план → F5.0 UI design → F5.x реализация → X6.1 production apply — до того, как F-функции поедут пользователям (или раньше, если потребуется срочный деплой чего-то другого из общей ветки).

## 10. Acceptance checklist

- [x] Docs-only: ни SQL, ни Supabase-доступа, ни staging/production-записей
- [x] Ни миграций/кода/тестов/RLS-изменений, ни push/deploy
- [x] Production apply НЕ начат (ждёт RED-ордера X6.1 с вашими подтверждениями §4)
- [x] F5 не начат

*X6.0 plan complete. HARD STOP — жду ревью; далее по вашему выбору: F5.0 UI design (docs) или сразу X6.1 apply (RED).*
