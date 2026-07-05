# F4.0 — Multi-office itinerary collaboration: APP GUARDS/ACTIONS DESIGN

**Date:** 5 July 2026 · Branch `p0-implementation` @ `29fbc51` · **DESIGN ONLY: ни строки кода не реализовано, staging/production не трогались, Supabase-вызовов не было.**

## 1. Executive summary

**F4.0 result: READY** — дизайн app-слоя (server actions + чистые guard-хелперы + материализация on-approve) зафиксирован на базе read-only инспекции существующих паттернов и принятых F0–F3 доков. Реализация НЕ начата; она пойдёт слайсами F4.1–F4.6 (§9), каждый — по отдельному ордеру. Ключевой принцип: DB-слой (0059: RLS + guard-триггер) уже enforce'ит машину статусов — app-слой добавляет UX-дружелюбные ранние отказы, материализацию под правами владельца и optimistic-lock, **не дублируя и не ослабляя** DB-правила.

## 2. Current app inspection (read-only)

**Server actions:** единый паттерн `"use server"` + `actionContext()` (`lib/supabase/actionContext.ts`) → `{supabase, userId, tenantId, officeId, role}`; офис берётся ТОЛЬКО из profile; RLS работает под пользовательской сессией (никаких service-role в actions). Завершение — `revalidatePath(...)`. **Quote actions** (`app/quote/actions.ts`): статусные переходы через чистые хелперы (`isValidQuotationTransition`), snapshot никогда не перетирается целиком — точечные ключи; нумерация через `coerceNumbering`. **Final-itinerary actions** (`app/reservations/dayActions.ts`): `generateDaysFromSnapshot` (идемпотентный скелет), `addDay/…` — insert в `itinerary_day` с tenant/office из брони, `day_no`-последовательность. **Permission guards:** паттерн B2.3.4.2 — чистые throw-before-write хелперы (`lib/reservation/moneyGuards.ts`: `assertMoneyPrivileged`, `assertPaymentInsertAllowed`), спарены со спекой и тестами. **Audit/error:** `throw new Error(message)` из actions (UI показывает), audit — DB-триггеры (0036), app в аудит не пишет. **Optimistic/conflict:** отсутствует — actions ставят `updated_at = now` при записи, но НЕ сравнивают прочитанное значение; optimistic-lock для contribution — новый механизм F4 (как и требует F2 §4).

## 3. Required F4 actions design (без реализации)

Новый файл-модуль `app/(collab)/contributionActions.ts` (или `app/reservations/contributionActions.ts` — финализируется в F4.1) + чистые guard-хелперы `lib/itinerary/contributionGuards.ts` (паттерн moneyGuards: throw-before-write, ноль DB, ноль расчётов):

1. **`requestContribution(objectType, objectId, stage, officeId, note?)`** — INSERT строки (status='requested'). Метаданные не передаются — их форсит DB-guard.
2. **`saveContributionDraft(contributionId, days, note, expectedUpdatedAt)`** — UPDATE контента; optimistic-lock §6; авто-переход requested→in_progress делает DB.
3. **`markContributionReady(contributionId, expectedUpdatedAt)`** — UPDATE status='ready' (ready_by/at форсит DB; stale returned_reason чистит DB — REV4).
4. **`returnContribution(contributionId, reason, expectedUpdatedAt)`** — UPDATE status='in_progress' + returned_reason (непустой — валидируется и в app для дружелюбной ошибки, и в DB).
5. **`approveContribution(contributionId, expectedUpdatedAt)`** — ДВА шага в одном action под сессией владельца/admin: (a) UPDATE status='approved'; (b) материализация §5. Порядок и атомарность — §5.
6. **`getItineraryReadview(objectType, objectId)`** — тонкая обёртка `supabase.rpc("get_itinerary_readview", …)`; НИКАКИХ прямых select'ов квоты/брони для участника (§7).
7. **`deleteContributionRequest(contributionId)`** — DELETE (только requested; RLS+guard enforce'ят).

Каждый action: `actionContext()` → быстрый guard-хелпер (роль/владение из уже прочитанных данных) → запись → интерпретация DB-ошибок в понятные сообщения (маппинг известных guard-текстов `itinerary_contribution: …` → локализуемые строки) → `revalidatePath`.

## 4. Permission guard design (per action)

Общие правила для ВСЕХ actions: tenant-изоляция — автоматически (RLS + auth_tenant_id, app ничего не передаёт от клиента как tenant); archived-объект — любой write отвергается DB-guard'ом, app перед записью читает статус объекта и даёт раннюю ошибку «Reservation is archived (read-only)»; approved-lock — контент/статус заперты (только return владельцем); **никакого расширения money-доступа: actions не читают и не пишут ни одной money-таблицы/поля**.

| Action | Может | Owner-rule | Participant-rule | Admin | Deny-кейсы |
|---|---|---|---|---|---|
| request | владелец объекта, admin | can_manage(офис объекта) | ❌ self-add запрещён (F0-Q1) | ✅ | посторонний офис; tenant-B; archived; дубль (UNIQUE) |
| saveDraft | офис-участник, admin | ❌ (владелец не правит чужой вклад) | can_see(office_id вклада) = офис целиком (B2-семантика, зафикс. в F3.1C §9) | ✅ | статус ready/approved; чужой офис; archived; money-ключи/не-массив в days (DB) |
| markReady | офис-участник, admin | ❌ | ✅ из in_progress | ✅ | из requested без контента — разрешён переход requested→in_progress, но ready только из in_progress (DB) |
| return | владелец, admin | ✅ из ready/approved, причина обязательна | ❌ | ✅ | пустая причина; не-владелец |
| approve | владелец, admin | ✅ из ready | ❌ | ✅ | из in_progress; контент+approve одним шагом (DB запрещает) |
| readview | владелец, участник (офис с вкладом), admin | ✅ | ✅ | ✅ | посторонний/tenant-B → null → app показывает «нет доступа» |
| deleteRequest | владелец, admin | ✅ только requested | ❌ | ✅ | после начала работы (след сохраняется возвратами) |

App-guard'ы — это UX-слой; истина — DB (0059). Guard-хелперы будут спарены с F3.1C-матрицей тестами (F4.5).

## 5. Materialization design (on-approve, под правами владельца — F1 §6)

`approveContribution` последовательность: (1) прочитать вклад + объект ПОД СЕССИЕЙ ВЛАДЕЛЬЦА (его RLS-права на объект уже есть — никакие политики не ослабляются); (2) UPDATE status='approved' (DB проверяет право и ready-статус); (3) материализация; (4) при ошибке шага 3 — компенсирующий return в in_progress с системной причиной "materialization failed: <причина>" + понятная ошибка пользователю (двухфазность вместо распределённой транзакции; честно документируется в UI). Альтернатива «сначала материализация, потом approve» отвергнута: DB запрещает контент-изменения объекта связывать со статусом вклада, а полу-материализованный не-approved вклад хуже, чем approved-с-возвратом.

- **Sales stage → `quotation.snapshot.program`:** merge ТОЛЬКО дней, заявленных вкладом (позиция = `dayNo`/порядок в days-массиве вклада); дни владельца и других офисов НЕ трогаются; snapshot патчится точечно (паттерн `withQuoteNumber` — только целевые ключи, никогда wholesale).
- **Final stage → `itinerary_day`:** upsert по (reservation_id, day_no); `office_id` строки = офис-участник (честный day-ownership, F1 §2); операционные поля только из whitelisted-набора (title/summary/hotel/guide/transport/meals/notes/day_date).
- **Конфликт day_no** (день уже занят другим офисом/владельцем и вклад его не «владеет»): **STOP** — материализация не выполняется, approve откатывается компенсирующим return, пользователю — «Day N уже принадлежит <офис>: решите конфликт вручную».
- Участник НИКОГДА не получает прямой write на quotation/reservation — материализацию выполняет только action владельца/admin.

## 6. Conflict / concurrency design

- **Optimistic-lock:** каждый мутирующий action принимает `expectedUpdatedAt` (значение, прочитанное при загрузке формы) и выполняет `.update(...).eq("id", id).eq("updated_at", expectedUpdatedAt)`; 0 rows = конфликт → ошибка «Часть обновлена коллегой — перечитайте и повторите» (без перетирания). DB-guard остаётся второй линией.
- **Simultaneous edits:** двое из одного офиса — второй получает optimistic-отказ; edit vs return — то же (updated_at меняется любым переходом).
- **Stale returned_reason:** уже решено в DB (REV4) — app ничего не делает, только отображает.
- **UI surfacing (F5):** conflict-ошибки — отдельный не-разрушающий баннер с кнопкой «Перечитать»; guard-отказы DB маппятся на человеческие тексты; после любого отказа форма НЕ очищается.

## 7. Read-view usage design

Участниковый «весь itinerary» — ТОЛЬКО через `get_itinerary_readview` RPC; app НЕ делает select полной quotation/reservation (и тем более snapshot) для участника. Ответ RPC уже whitelisted (F3.0 §5, проверено F3.1C + статически F3.1D) — app рендерит его as-is и **не дообогащает** данными из других таблиц. Запрещено к показу и передаче в клиентские компоненты: snapshot.results/tiers/fx/markup/sell/manual-суммы, costs/invoices/payments/commissions/guide_cash/segment_sell/report-величины. Negative-guard ожидания: F4.5-тест сканирует пропсы участникового view на 16-позиционный список запрещённых ключей (паттерн F3.1D); e2e-негативы — в F6.

## 8. Calculation / report safety (подтверждение freeze)

Ноль изменений: pricing engine · supplier costs · invoice/payment/commission/guide_cash · reports/exports · **никаких записей в reservation_segment (segment_sell — деньги)** · usageCount НЕ пересчитывается материализацией (программа — не вход прайсинга, F1 §2; пересчёт возможен только отдельным ордером) · document numbering (0038) не затрагивается. Любое отклонение в ходе F4.x = STOP-and-ask.

## 9. Proposed future implementation slices (все — owner-gated, ничего не начато)

- **F4.1** — типы + guard-хелперы `contributionGuards.ts` + skeleton actions (без материализации) + unit-тесты guard'ов.
- **F4.2** — request/saveDraft/markReady/return/deleteRequest actions + optimistic-lock + error-маппинг + тесты.
- **F4.3** — approve + материализация (sales-merge, final-upsert, конфликт-STOP, компенсирующий return) + тесты merge-хелперов (чистые функции).
- **F4.4** — read-view интеграция (RPC-обёртка + данные для будущего UI) + negative-guard тест.
- **F4.5** — security/spec-linkage тесты слоя (парность app-guard ⇄ F3.1C-матрица), npm test/build/lint.
- **F4.6** — финальный F4-отчёт + закрытие. UI — отдельно stage F5.

## 10. Deployment / production guard (HARD — действует до снятия отдельным ордером)

- Staging имеет 0059; **production НЕ имеет 0059**.
- **Любой app-код, зависящий от `itinerary_contribution` / `get_itinerary_readview`, ЗАПРЕЩЕНО пушить/деплоить в production**, пока: (a) production не получит 0059 отдельным одобренным X-паком по X2-протоколу, ЛИБО (b) код не будет безопасно feature-gated (решение о механизме гейтинга — отдельный ордер; сейчас НЕ решается).
- Push/deploy остаются запрещёнными по умолчанию и требуют отдельного одобрения владельца в любом случае (действующее правило X5).
- Этот guard распространяется на F4.x, F5.x и любые X-слайсы до его явного снятия.

## 11. Acceptance checklist

- [x] Docs-only: ни кода, ни тестов, ни миграций, ни RLS-изменений, ни SQL
- [x] Staging/production не трогались (ни одного Supabase-вызова в F4.0)
- [x] Ни push, ни deploy; расчёты/отчёты не затронуты
- [x] Реализация F4 НЕ начата; слайсы §9 ждут отдельных ордеров
- [x] Deployment-guard §10 зафиксирован как hard-правило F4/F5/X

*F4.0 design complete. HARD STOP — жду ревью и отдельный F4.1-ордер.*
