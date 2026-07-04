# P1-B2.3.4 — Payment / Invoice / Guide-cash write authorization (F1 closure): PLAN (plan only — nothing implemented)

**Date:** 3 July 2026 · Branch `p0-implementation` @ `05ba54b` (tracked clean) · Production untouched · No code/migration/policy/data change made by this plan.
**PERMANENT HARD RULE honored:** every option below is authorization-only (кто может нажать/записать). Totals, paid/balance, invoice numbering (0038), P&L, reports, все расчёты — не меняются ни при каком выборе; это acceptance-гейт (§11).

## 1. Executive summary

B2.3.4 must **decide the business rule** (F1) for the last unguarded money writes: payment INSERT/UPDATE, invoice INSERT/UPDATE, guide_cash INSERT/UPDATE/DELETE. Today they are protected only by office scope (RLS) + the invoice state machine; **no phase/role gate exists either in server actions or in DB** — and, важно, **UI тоже не блокирует их после старта тура** (в отличие от costs/commissions, где инпуты дизейблятся `lock`). This is owner-gated because the правильный ответ — деловое решение: кто в ваших офисах реально принимает платежи и выдаёт гидам авансы после старта тура. Migration likely needed: **yes, small, only after the rule is chosen** (INSERT/UPDATE policies re-pointed; DELETE on payment/invoice уже запрещён 0054). App-action changes likely needed: **yes, minimal guards** (одно условие в начале экшена) — авторизация, не расчёт. Production deferred.

## 2. Current state (verified in code + live policies today)

| Area | UI today | Server action today | RLS today (after 0054/0055) | Triggers/RPC |
|---|---|---|---|---|
| **payment** (supplier via reservation card; client via invoice page) | forms/void visible & **enabled for all roles at any phase** (no `lock`) | `addSupplierPayment`, `voidReservationPayment` (voided=true), invoice `addPayment`, `voidPayment` — **no role/phase guard** | INSERT/UPDATE `tenant+can_see` (no role/phase), **DELETE denied (0054)** | 0036 audit; 0037 archived-lock; никаких RPC |
| **invoice** | create/status/cancel buttons; draft-only edits enforced by state machine | `createInvoiceForReservation` (idempotent), `updateInvoice` (draft-only), `setInvoiceStatus` (draft→sent→paid), `cancelInvoice` (reason RPC) — **no role guard** | same as payment: INSERT/UPDATE can_see, **DELETE denied (0054)** | 0038 numbering (untouchable); cancel-RPC SECURITY INVOKER |
| **guide_cash** | add/update/**delete** controls, no `lock`, visible to all | `addGuideCash/updateGuideCash/deleteGuideCash` — **no guard** | FOR ALL `tenant+can_see` (no role/phase, DELETE allowed) | 0036 audit; 0037 archived-lock |

Fixed already: B2.3.2 (payment/invoice DELETE deny), B2.3.3 (cost/commission phase gate + helper `private.auth_can_edit_money` — **reusable as-is**). Gap remaining: post-start (и вообще любое) tampering окно на INSERT/UPDATE этих таблиц через raw API и через UI любой ролью.

## 3. Business workflow map (current → candidate)

Current: **все 5 ролей** в своём офисе могут в любой фазе: добавить/void платёж, создать/править(draft)/двигать статус/отменить(с причиной) инвойс, добавить/править/удалить guide cash. Admin/master — плюс поддерево/тенант по офисной модели; archived — всё заблокировано 0037 (update/delete финансовых строк).

Candidate target (если выбрана Option B, рекомендация): pre-start — как сейчас (все в своём офисе, ежедневный поток не трогаем); post-start — только admin/master/finance (симметрия с cost/commission; и post-tour платежи поставщикам — реальный кейс, но это как раз AMF-операция «закрытия тура»); archived — только 0037-путь (без изменений). Invoice cancel и payment void — те же правила, что и UPDATE соответствующей таблицы (это и есть UPDATE). ⚠️ Особый вопрос — **post-start supplier payments**: оплата отелям нередко происходит во время/после тура; если её делают regular-координаторы, Option B их заблокирует post-start → это главный вопрос владельцу (D1).

## 4. Strategy options

| | A. Document-only | B. Mirror cost/commission phase gate | C. AMF-only always | D. Split by action | E. App-layer first, RLS later |
|---|---|---|---|---|---|
| Suть | оставить как есть | pre-start все; post-start AMF; app-guard + RLS на INSERT/UPDATE (reuse `auth_can_edit_money`) | payment/invoice/guide_cash пишут только AMF всегда | инвойс-жизненный-цикл строже (create/send всем, cancel/void — AMF?), платежи и guide_cash отдельно | сначала guard в экшенах, RLS-зеркало отдельным слайсом после обкатки |
| Business impact | нулевой | малый: regular теряет post-start платежи/guide cash (если это их работа — см. D1/D5) | **высокий**: regular/supervisor теряют платежи и guide cash вообще — вероятный слом ежедневного потока (UI сегодня открыт всем) | средний, точечный | как B/D, но растянуто во времени |
| Security | нет | закрывает raw-API + UI-дыру симметрично cost/commission | максимальная | хорошая, адресная | полная после 2-го шага |
| Break risk | — | низкий при подтверждении D1/D5 | **высокий** | низкий-средний | самый низкий (проверяем на app-слое до RLS) |
| Migration / app-code | нет / нет | да (малая) / да (мини-guard'ы) | да / да | да / да | нет→да / да |
| Rollback | — | policy-DDL в шапке + git-revert guard'ов | тот же | тот же | git-revert только |
| Test burden | нет | средний (матрица как B2.3.3) | средний | выше (пер-action) | средний ×2 слайса |

**Рекомендация: B через E-последовательность** — выбрать правило B (или D-вариацию по ответам D1–D5), но внедрять «app-guard'ы первым слайсом, RLS-зеркало вторым»: поведение сначала видно в UI/экшенах и легко откатывается git'ом, RLS фиксирует его после подтверждения. Option C не рекомендую (UI сегодня открыт всем — слом потока); Option A оставляет дыру.

## 5. Owner decisions required (D1–D10)

- **D1 — Платежи (ключевой):** правило для payment INSERT/UPDATE (вкл. void): **(a)** как cost/commission — все до старта, AMF после; **(b)** только AMF всегда; **(c)** оставить текущее (все, всегда, свой офис). Уточнение к (a): кто у вас реально проводит оплату поставщикам ВО ВРЕМЯ/ПОСЛЕ тура — координаторы (regular) или финансы? Если regular — нужен вариант (c) или особое правило.
- **D2 — Invoice create/draft-update:** **(a)** как cost/commission; **(b)** AMF всегда; **(c)** статусные правила (create/send всем, draft-edit всем; см. D3 для cancel); **(d)** текущее.
- **D3 — Invoice cancel:** **(a)** AMF only; **(b)** то же фазовое правило, что D2; **(c)** текущее (любой с причиной). Отмена нумерованного инвойса — операция чувствительная; рекомендую (a).
- **D4 — Payment void:** **(a)** AMF only; **(b)** как D1; **(c)** текущее. Рекомендую symmetrию с D1.
- **D5 — Guide cash:** финансовый или операционный? **(a)** как cost/commission (фазовое); **(b)** AMF всегда; **(c)** текущее (операционный — гиды получают авансы в поле, вносят координаторы); **(d)** отдельное правило (напр., add всем всегда, delete — AMF). Note: гид-авансы вносятся именно во время тура — фазовое правило (a) заблокирует regular в самый нужный момент; если вносят координаторы, честнее (c) или (d).
- **D6 — App-guards first:** подтвердить E-последовательность (сначала серверные guard'ы + UI-disable, потом RLS-зеркало)?
- **D7 — RLS в том же слайсе или отдельном:** рекомендую отдельный (B2.3.4.3), после подтверждения поведения.
- **D8 — Archived:** 0037 остаётся единственным archived-hard-lock, без изменений — подтвердить.
- **D9 — Browser QA роль:** реальных паролей finance/master нет; использовать admin-cookies + `test-regular-audit` (AZ) + `test-b1-ban` (AM), finance/master покрывать SQL-матрицей — подтвердить (или одобрить временный сброс пароля `master@a.test` на staging).
- **D10 — Production:** остаётся отложенным — подтвердить.

## 6. Recommended implementation slices (после D1–D10)

- **B2.3.4.1 — Spec/tests freeze (no migration, no behavior):** закрепить выбранное правило в moneyWriteSpec (targets из `owner_gated_tbd` → выбранные) + тесты; UI/guard дизайн-заметка.
- **B2.3.4.2 — App-action guards (+UI disable):** мини-guard'ы в paymentActions / invoices/actions / guideCashActions (переиспользовать `assertCanEditMoney`-паттерн или выбранный ролевой чек) + `lock`-дизейбл соответствующих контролов. **Это первый app-behavior слайс в B2.3 — отдельное одобрение и отдельная QA-матрица.** Никаких расчётов: guard стоит ДО insert/update, суммы не трогает.
- **B2.3.4.3 — RLS mirror (миграция ~0056):** payment/invoice INSERT+UPDATE и guide_cash (verbs по D5) → выбранный предикат (reuse `auth_can_edit_money` для фазовых вариантов; чистый ролевой — новый мини-helper или inline-роль). Rollback-DDL в шапке (текущие 0054/0055-предикаты уже задокументированы в policySpec).
- **B2.3.4.4 — guide_cash отдельно**, если D5 отличается от D1/D2.
- **B2.3.4.5 — SQL/browser матрица** (персоны × verbs × фазы; флипы только in-transaction как в B2.3.3; invoice: полный жизненный цикл draft→sent→paid→cancel в dry-run; numbering-continuity чек; **reports/P&L byte-identical до/после**).

## 7. SQL/RLS design (если выбраны фазовые варианты) — PLAN ONLY

Reuse `private.auth_can_edit_money(reservation_id)` без изменений (parity уже доказан). payment: INSERT WITH CHECK / UPDATE USING+WITH CHECK = `tenant + can_see_office + can_edit_money(reservation_id)`; **нюанс**: клиентские платежи привязаны к invoice → у payment есть и reservation_id, и invoice_id — предикат по reservation_id покрывает оба потока (invoice.reservation_id тот же; проверить NOT NULL reservation_id на payment при имплементации — если nullable для чисто-инвойсных платежей, предикат берёт reservation через invoice join или helper-вариант). invoice: то же по её reservation_id. guide_cash: verbs по D5. DELETE payment/invoice остаётся deny (0054 не трогаем). Никаких изменений helper'ов/0036–0039/расчётов.

## 8. App-action design (если выбраны guard'ы) — PLAN ONLY

В начало каждого экшена: `assertCanEditMoney(supabase, role, reservationId)` (уже существует в costActions — экспортировать/переиспользовать) или ролевой чек по D-ответам; для invoice-экшенов reservation_id уже под рукой; для cancelInvoice/voidPayment — тот же guard перед RPC/update. Reason/audit-поведение не меняется (0039/0038 нетронуты). UI: `disabled={lock}` на payment/guide-cash контролы (симметрия с cost-инпутами). Тоталов/расчётов код не касается — guard возвращает ошибку до какой-либо записи.

## 9. Fixture/test plan (staging only)

Pre-start: существующие AUDIT-VISUAL-001 (6 costs/2 comm/2 payments/1 invoice sent!), GE-001, AM-001. Post-start: **только in-transaction флипы** (метод B2.3.3, ноль коммитов) — если владелец не одобрит иное. Invoice lifecycle dry-run: INSERT (триггер выдаёт номер внутри отката — доказано в B2.3.2), draft-update, status-переходы, cancel-RPC с причиной — всё в BEGIN…ROLLBACK; numbering-continuity: `invoice_counter` пуст после отката (доказано ранее). Матрица персон как в B2.3.3 + артефакт-скан + row-counts + **reports/P&L equality**. Browser smoke по D9.

## 10. Risk assessment

| Risk | Level | Note |
|---|---|---|
| Слом ежедневного потока (платежи/guide cash post-start у regular) | **High при неверном D1/D5** | потому и owner-gated; E-последовательность даёт дешёвый откат |
| Finance tampering (если оставить как есть) | Medium | raw-API + открытый UI |
| App/RLS mismatch | Low | RLS-зеркало отдельным слайсом после обкатки guard'ов; spec-тесты |
| Invoice state machine | Low | guard'ы ставятся ДО state-machine логики, переходы не меняются |
| Guide cash операционный риск | Medium | авансы вносятся в поле во время тура — см. D5 |
| Calculation freeze | — | ни один вариант не касается расчётов; equality-гейт в чек-листе |
| Rollback | Low | app-слайс = git-revert; RLS-слайс = DDL в шапке |
| Production | None | deferred (D10) |

## 11. Acceptance checklist (gate перед любой имплементацией B2.3.4)

- [ ] D1–D10 отвечены; правило зафиксировано per-таблица/verb в moneyWriteSpec (slice B2.3.4.1)
- [ ] App-guards слайс: guard до записи, ни одного изменения расчётов/тоталов/нумерации; UI-disable симметричен cost-инпутам; unit-тесты guard'ов; отдельное одобрение как первый app-behavior слайс
- [ ] RLS-слайс: preflight zero drift; staging-only; rollback-DDL; SQL-матрица (in-txn флипы) точная; zero leftovers; row counts unchanged
- [ ] Invoice: numbering/0038 нетронуты (counter-continuity dry-run); state machine не изменена; cancel-RPC работает по выбранному правилу
- [ ] payment.reservation_id nullable-проверка выполнена до RLS-дизайна (§7)
- [ ] 0036/0037/0039, B2.3.2/B2.3.3 состояние нетронуто (structural-тесты); segment исключён
- [ ] **Reports/P&L byte-identical до/после каждого слайса**; тесты ≥444 зелёные, без ослаблений
- [ ] Verification report с rollback-блоком; HARD STOP перед каждым коммитом

## 12. Final recommendation

B2.3.4 готов к имплементации **после ответов D1–D10**; самое важное решение — **D1 (платежи post-start)** и **D5 (guide cash)**: они определяют, будет ли это зеркало cost/commission (Option B) или точечные правила (Option D). Migration: **да, но последним слайсом** (~0056) после обкатки app-guard'ов (Option E последовательность). App-code: **да, минимальные guard'ы** — первый app-behavior слайс серии, с отдельным одобрением. Перед имплементацией проверить: payment.reservation_id nullability, полный invoice-lifecycle dry-run, и что UI-disable не прячет ничего, что должен видеть finance.

*Plan complete. Ничего не реализовано/не создано/не изменено, ничего не закоммичено. B2.4+/D-G не начаты. Awaiting owner answers D1–D10.*
