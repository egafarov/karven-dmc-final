# P1-B2.3.4.2 — App-action guards + UI disable (payment / invoice / guide_cash): Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — frozen D1–D5 targets enforced at the app layer; 455/455 tests; UI QA consistent.
**Scope:** migration: **No** · RLS change: **No** (DB = B2.3.2/B2.3.3 state, test-pinned) · production touched: **No** · staging writes: **No** (browser QA read-only: control states only) · dependencies: **No** · **calculation logic touched: No** · invoice numbering/0038 untouched · no delete path added for payment/invoice · nothing committed · B2.3.4.3/B2.4+ not started.

## 1. Environment & files changed

Branch `p0-implementation` @ `ecc1f9f` (tracked clean before work).

```
?? karven-app/src/lib/reservation/moneyGuards.ts        (new — pure auth helpers)
?? karven-app/src/lib/reservation/moneyGuards.test.ts   (new — 9 tests)
 M karven-app/src/app/reservations/paymentActions.ts    (guards D1/D4)
 M karven-app/src/app/invoices/actions.ts               (guards D1–D4)
 M karven-app/src/app/reservations/guideCashActions.ts  (guard D5 delete-only)
 M karven-app/src/app/invoices/[id]/page.tsx            (amf + canRecordPayment flags)
 M karven-app/src/app/invoices/[id]/InvoiceClient.tsx   (UI gating)
 M karven-app/src/app/reservations/[id]/page.tsx        (amf prop)
 M karven-app/src/app/reservations/[id]/ReservationDetailClient.tsx (UI gating)
 M karven-app/src/app/reservations/ReservationsClient.tsx (cockpit "I" button gating)
 M karven-app/src/lib/db/moneyWriteSpec.ts / .test.ts   (appGate=b2342_guards; slice 4.2 implemented)
?? this report (untracked)
```

## 2. Server guards implemented (all run BEFORE any write; authorization only)

| Action | Guard | Rule |
|---|---|---|
| `addSupplierPayment` | `assertPaymentInsertAllowed` (reads reservation status/start_date under RLS) | **D1**: pre-start любой в своём офисе; post-start AMF |
| invoice `addPayment` (client payment) | same, via the invoice's reservation | D1 |
| `voidReservationPayment`, invoice `voidPayment` | `assertMoneyPrivileged("void payments")` | **D4**: AMF only; void остаётся UPDATE |
| `createInvoiceForReservation` | guard on the **CREATE path only** — idempotent «вернуть существующий» остаётся открытым, чтобы любой мог ОТКРЫТЬ уже выписанный инвойс | **D2**: AMF only |
| `updateInvoice` | AMF + прежний draft-only lock (не менялся) | D2 |
| `setInvoiceStatus` | AMF; state machine draft→sent→paid не менялась | D2 |
| `cancelInvoice` | AMF; reason-обязательность и RPC/audit-путь не менялись | **D3** |
| `deleteGuideCash` | `assertMoneyPrivileged("delete guide cash entries")` | **D5**; `addGuideCash`/`updateGuideCash` **не тронуты** (операционные) |

`moneyGuards.ts` — чистые функции (role/phase → allow/throw); `MONEY_PRIVILEGED_ROLES` тест-закреплён ≡ `POST_START_ROLES` спеки ≡ поведению `canEditMoney`. Ни один guard не видит сумм — сигнатуры закреплены тестом.

## 3. UI disable / visibility

Invoice page (`amf`, `canRecordPayment` считаются на сервере): для non-AMF Mark/Cancel/Re-issue/Save и line-инпуты скрыты (read-only отображение, данные видны); void скрыт; **Record payment** виден pre-start любой роли и заменяется поясняющей строкой «🔒 Tour has started…» post-start для non-AMF. Reservation card: Record (supplier payment) — `disabled={lock}` + title (симметрия с cost-инпутами, D1); void — только AMF; guide-cash ✕ — disabled для non-AMF с title; add/update guide cash — без изменений. Cockpit: кнопка «I» для резервации БЕЗ инвойса задизейблена для non-AMF с title («issue» = create); открытие существующего — всем. Read-only данные нигде не скрыты; тоталы/отображения сумм не менялись.

## 4. Tests / build / lint

`npm test` ✅ **455 passed / 50 files** (было 446: +9 `moneyGuards.test.ts` — D1 pre/post × все роли, boundary-дата, все 6 AMF-операций × 5 ролей, guard⇄spec⇄phase-линковка, guide-cash keep_current-пин, «guards never see amounts» сигнатурный пин; один промежуточный fail — устаревший пин 4.1 «4.2 not approved», обновлён осознанно). `npm run build` ✅ compiled successfully (после всех app-правок). `npm run lint` ✅ 0 errors (39 прежних warnings). moneyWriteSpec: `appGate = "b2342_guards"` у трёх таблиц; `F1_APP_ENFORCED_RLS_PENDING`; slice 4.2 implemented; **DB-состояние по-прежнему тест-закреплено как pre-B2.3.4** (RLS-зеркало = 4.3). Ничего не ослаблено: B2.3.2/B2.3.3/0036–0039/segment/optional/hold пины целы.

## 5. Browser QA (staging, read-only — состояния контролов; никаких записей/флипов)

| Проверка (invoice INV-261101-AUD1 «sent» + карта AUDIT-VISUAL-001, pre-start) | admin | regular AZ |
|---|---|---|
| Mark-кнопки / Cancel… | 2 / да | **0 / нет** ✔ |
| void (client + supplier) | 1 + 1 | **0 + 0 (скрыты)** ✔ |
| Record payment (invoice, pre-start) | да | **да** ✔ (D1 — regular может до старта) |
| «🔒 Tour has started…» note | нет (pre-start) | нет ✔ |
| Guide-cash ✕ | enabled | **disabled** ✔ |
| Страницы рендерятся, данные видны | ✔ | ✔ |

Артефакты скрипта (не баги): «Balance due» matched как false из-за CSS-uppercase в innerText; Record-кнопка у обеих ролей disabled из-за пустого поля суммы (`!(amount>0)`) — фазовое правило проверено юнит-тестами и title-атрибутом. Post-start UI не проверялся в браузере (нет committed-флипа по правилам) — покрыт юнит-тестами guard'ов. Master/finance — покрыты тестами (D9).

## 6. Known limitations / notes for B2.3.4.3

1. `syncInvoicePaidStatus` (автопересчёт paid/sent из платежей) остаётся вне guard'ов — это derived-обновление, вызываемое ТОЛЬКО из уже-разрешённых операций (addPayment/voidPayment). **Заметка для RLS-зеркала:** pre-start клиентский платёж от regular триггерит этот derived UPDATE инвойса → RLS-предикат «invoice UPDATE amf_only» в лоб сломает легитимный поток; в 4.3 нужно решение (исключение для derived-пути / SECURITY DEFINER-функция / оставить UPDATE-зеркало только на app-слое).
2. `payment.reservation_id` nullability — проверить перед 4.3 (открытый пункт плана §7).
3. Regular по-прежнему может открыть существующий инвойс (задумано, D2 = «issue»); RLS SELECT не менялся.

## 7. Rollback

App-слайс: `git checkout` / revert затронутых файлов (миграций нет, DB не тронута) — поведение мгновенно возвращается к pre-4.2; спека/тесты откатываются теми же файлами.

## 8. Acceptance checklist

- [x] Все guard'ы стоят ДО записи; суммы/тоталы/paid-balance/нумерация/state machine/reason-RPC/расчёты не тронуты (guard-diff: pricing/rates/quote/cost-calc/reports — ноль)
- [x] D1–D5 enforced ровно по замороженной матрице; guide-cash add/update и optional/hold/segment не тронуты
- [x] Delete-путей для payment/invoice не добавлено; B2.3.2 deny-DELETE и B2.3.3 phase-gate тест-закреплены нетронутыми
- [x] UI-гейты зеркалят серверные guard'ы; read-only данные не скрыты
- [x] 455/455, build, lint green; ничего не ослаблено
- [x] Browser QA консистентен (admin vs regular); staging-данные не менялись; production не тронут
- [x] Nothing committed; B2.3.4.3 (RLS mirror) not started

**Next slice:** B2.3.4.3 — RLS-зеркало (~0056), только после вашего одобрения и решения по заметке §6.1 (syncInvoicePaidStatus).

*B2.3.4.2 complete. Nothing committed. Awaiting owner/auditor review.*
