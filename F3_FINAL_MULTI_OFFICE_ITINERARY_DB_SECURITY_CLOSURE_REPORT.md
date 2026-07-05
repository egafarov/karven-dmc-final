# F3 FINAL — Multi-office itinerary collaboration: DB/SECURITY LAYER CLOSURE

**Date:** 5 July 2026 · Branch `p0-implementation` @ `e76aca8` · **Docs-only closure. Staging/production в этой фазе НЕ трогались.**

## 1. Executive summary

**Результат F3 DB/security-слоя: PASS.** Миграция **0059_itinerary_contribution применена только на staging** (`gkdevhytpemrziqxzyeq`); **production (`urlwatjtibfloefdbizd`) не тронут** — прод получит 0059 только будущим X-пакетом по X2-протоколу. Полная 7-персонная security-матрица — 78/78 PASS; спеки и структурные тесты закоммичены; **F4 (app-слой) не начат** и требует отдельного ордера владельца.

## 2. Timeline

| Слайс | Содержание | Коммит |
|---|---|---|
| F3.0 | Staging migration preflight (docs-only) | `736dfa8` |
| F3.1A | Черновик 0059 (REV1→REV4, файл-only) | — (вошёл в 9bf0a38) |
| F3.1B | Staging apply + 15-пунктная верификация + отчёт | `9bf0a38` |
| F3.1C | Полная security-матрица 78/78 + отчёт | `8d19a61` |
| F3.1D | Аддитивные policySpec/moneyWriteSpec + структурные тесты | `e76aca8` |

## 3. Migration summary — `0059_itinerary_contribution.sql` (аддитивная, staging-only)

Новая таблица **`itinerary_contribution`** (денежных колонок НЕТ by design; UNIQUE(tenant, object, stage, office); CHECK'и object_type/stage/status + **days = JSON array**). **Ровно 4 новые RLS-политики** (select/insert/update/delete — периметр: участник-офис/владелец-объекта/admin; insert/delete только в requested). **SECURITY DEFINER read-view** `get_itinerary_readview` (закрытый whitelist операционных полей; revoke/grant по 0039-паттерну). **Money-key guard** `private.jsonb_has_money_key` — рекурсивный, нормализует ключи (lower-case + strip non-alphanumeric) и отклоняет equal-or-contains 21 money-терма. **Триггеры:** touch (updated_at/by), guard (машина статусов requested→in_progress→ready→approved + возвраты с причиной, spoof-защита метаданных, archived-lock, REV4-очистка returned_reason при re-submit), audit (0036-паттерн). **Существующие quotation/reservation/money/report-политики не изменены ни байтом.**

## 4. Verification summary

- **Staging apply (F3.1B): PASS** — с первой попытки; леджер `20260705170527`; 15/15 пунктов.
- **Security matrix (F3.1C): 78/78 PASS** — 7 персон + tenant-B: INSERT-права (12), жизненный цикл (25), money/shape/identity (9), archived (4), видимость + read-view (28); все dry-runs в BEGIN…ROLLBACK.
- **Policy fingerprint:** 101 старая политика байт-идентична до/после (`70b489b688459389b6ab8a2af5d78b0f`); итог 105 = 101 + ровно 4 новых.
- **quotation_select / reservation_select:** qual-md5 `408a934978e883afce096fb85686fcf6` — не изменены, не расширены.
- **Residue:** contribution 0 · audit_log 0 · archived 0 · бизнес-счётчики без изменений.
- **Read-view money-key scan:** оба выхода (reservation/quotation) чисты — рекурсивный guard + прямой скан 16-позиционного списка = 0 вхождений.

## 5. Test/spec summary (F3.1D)

`policySpec.ts` — аддитивно: `ITINERARY_CONTRIBUTION_POLICIES` (4 политики, фрагменты в форме исходника 0059) + `LIVE_TOTALS_AFTER_0059` (105/49 + fingerprint); байт-точный baseline POLICIES (101) не тронут. `moneyWriteSpec.ts` — аддитивно: `ITINERARY_CONTRIBUTION_NO_MONEY` (полный список колонок без денег, guard-термы, days-shape CHECK, 16 запрещённых read-view ключей). Новый `itineraryContributionSpec.test.ts` — 24 структурных теста (файл 0059 как локальный source of truth + кросс-чек spec ⇄ исходник в обе стороны). **npm test: 519/519 PASS · build: Compiled successfully.**

## 6. Safety confirmations

- [x] Production apply — НЕ выполнялся (0059 только staging).
- [x] Deploy — не было. Push — не было (ветка впереди origin на 10 коммитов; push — только по отдельной команде).
- [x] App-реализация — нет. UI — нет.
- [x] Расчётная/прайсинговая/отчётная/экспортная логика — не тронута (CALCULATION FREEZE соблюдён во всех слайсах F3).
- [x] Production 0059 — отложен до будущего X-пакета по X2-протоколу.

## 7. Known residuals

1. **Verbatim pg_policies-текст 4 новых политик не захвачен локально** — F3.1D не имел staging-доступа; фрагменты запинены в форме исходника 0059; verbatim-захват в POLICIES — на следующем staging-audit слайсе (задокументировано в policySpec).
2. **Production ещё не имеет 0059** (осознанно; X-пакет).
3. **App-actions/материализация on-approve не реализованы** (граница F3/F4 по F3.0 §6).
4. **UI не реализован** (F5).
5. **F4 требует отдельного ордера владельца.**

## 8. Next recommended step

**F4.0 — preflight/design app-guards/actions**: request/ready/approve/return-действия, материализация on-approve под правами владельца (merge в snapshot.program / upsert itinerary_day, анти-перетирание, конфликт-guard по updated_at) — сначала план, затем owner-approve, затем реализация. **НЕ production, НЕ deploy, НЕ push** без отдельного одобрения.

## Acceptance checklist

- [x] Docs-only: ни SQL, ни staging/production-доступа, ни изменений кода/тестов/миграций/RLS, ни push/deploy
- [x] F4 не начат
- [x] Единственный новый файл — этот отчёт

*F3 DB/security layer CLOSED. HARD STOP — жду ревью и отдельный F4.0-ордер.*
