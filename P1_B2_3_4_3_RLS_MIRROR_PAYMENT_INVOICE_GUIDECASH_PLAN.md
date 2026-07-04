# P1-B2.3.4.3 — RLS mirror for payment / invoice / guide_cash: PLAN (plan only — nothing implemented)

**Date:** 3 July 2026 · Branch `p0-implementation` @ `7fa828c` (tracked clean) · Staging read-only inspected · Production untouched · No migration/policy/app/data change made by this plan.
**PERMANENT HARD RULE honored:** всё ниже — только авторизация. Тоталы, paid/balance, нумерация (0038), P&L, отчёты, guide-cash-суммы не меняются; варианты, которые потребовали бы **дублировать расчёт в SQL, отклонены именно по этой причине** (§4). Reports/P&L-equality — acceptance-гейт (D8).

## 1. Executive summary

B2.3.4.3 зеркалит в RLS правила, уже включённые на app-слое (B2.3.4.2): payment INSERT — фазовое (reuse `private.auth_can_edit_money`); payment UPDATE/void, invoice create-path, guide_cash DELETE — AMF-only. **High-care из-за `syncInvoicePaidStatus`:** это derived-UPDATE строки invoice (status paid↔sent), выполняемый обычным RLS-клиентом из УЖЕ разрешённой операции платежа; pre-start regular легитимно добавляет клиентский платёж → sync должен обновить invoice.status → наивное RLS-правило «invoice UPDATE = AMF» сломает этот поток. **Вывод плана: invoice UPDATE в RLS не зеркалим в этой серии** (Вариант A/E, §4) — все альтернативы требуют перенести вычисление total/paid в SQL, что запрещено calculation-freeze. Migration нужна: **да, малая (~0056)** для payment INSERT/UPDATE + guide_cash split + invoice INSERT. App-изменения: **нет** (ноль). Production deferred.

## 2. Current app behavior after B2.3.4.2 (все guard'ы ДО записи; verified in code)

payment add (supplier + client via invoice) → `assertPaymentInsertAllowed` (фаза); payment void (обе точки) → `assertMoneyPrivileged`; invoice create-path/update(+draft-lock)/status(+state machine)/cancel(+reason RPC) → `assertMoneyPrivileged`; открытие существующего инвойса — всем (idempotent-путь без guard'а); guide_cash add/update — без guard'а (операционные, D5), delete → `assertMoneyPrivileged`; UI зеркалит всё это. `MONEY_PRIVILEGED_ROLES` тест-пиннут ≡ `POST_START_ROLES` ≡ phase.ts.

## 3. Current RLS state (live, after 0053–0055; = policySpec)

| Table | SELECT | INSERT | UPDATE | DELETE | Gap vs app |
|---|---|---|---|---|---|
| payment | can_see | can_see (no role/phase) | can_see (no role) | **denied (0054)** | INSERT без фазы; UPDATE без AMF |
| invoice | can_see | can_see (no role) | can_see (no role) | **denied (0054)** | INSERT без AMF; UPDATE без AMF (**но см. §4**) |
| guide_cash | can_see | FOR ALL can_see | (тот же FOR ALL) | разрешён (FOR ALL) | DELETE без AMF |

Не трогаются: 0036 audit, 0037 archived-lock (внешний hard-lock), 0038 numbering + deny-all counter, 0039 RPCs, cost/commission (0055), segment/optional/hold.

## 4. syncInvoicePaidStatus — ключевой анализ

**Что это:** после `addPayment`/`voidPayment` приложение перечитывает invoice.lines и платежи, считает `invoiceTotal` и `sumPayments` **в TS (существующие модули, не меняются)** и, если paid≥total>0 → `update invoice set status='paid'`; если paid<total и был 'paid' → `set status='sent'`. Выполняется **обычным user-клиентом под RLS** (не service-role, не RPC). Т.е. derived-запись всегда идёт от имени того, кто сделал платёж — в т.ч. **pre-start regular**.

| Вариант | Суть | Safety | Сложность | **Calc-risk** | Rollback | Тесты | Вердикт |
|---|---|---|---|---|---|---|---|
| **A** invoice UPDATE остаётся broad (can_see), invoice-операции держат app-guard'ы | ничего не ломается; residual raw-API окно на invoice UPDATE остаётся (документируется) | ✅ | нулевая | **нет** | n/a | нет | ✅ **рекомендую (вместе с E)** |
| B SECURITY DEFINER RPC `sync_invoice_paid_status` | RPC должен САМ пересчитать total/paid в SQL (иначе regular передаст произвольный статус) | ок | средняя | **ДА — дублирование invoiceTotal/sumPayments в SQL, запрещено freeze** | средний | высокий | ❌ |
| C DB-триггер на payment, пересчитывающий статус | то же дублирование расчёта + смена пути исполнения | ок | высокая | **ДА** | сложный | высокий | ❌ |
| D «колоночное» исключение в RLS для status-only UPDATE | RLS в Postgres не видит OLD/NEW и не умеет per-column предикаты — чисто не выражается | — | — | — | — | — | ❌ невозможно чисто |
| **E** отложить invoice-UPDATE-зеркало как отдельный будущий дизайн | = A сейчас + явная запись в spec, что full-mirror ждёт отдельного derived-status решения | ✅ | нулевая | нет | n/a | нет | ✅ часть рекомендации |

**Рекомендация (→ D1):** **A+E** — в 0056 инвойсу зеркалим только **INSERT (AMF)**; UPDATE оставляем `can_see` с app-guard'ами; residual-гап фиксируем в moneyWriteSpec (`invoice.UPDATE mirror = deferred_derived_status`) и тестом. Любой будущий full-mirror — отдельный план с владельцем (и он неизбежно упрётся в calc-freeze → вероятно останется app-layer навсегда, что нормально: defense-in-depth уже даёт deny-DELETE + AMF-INSERT + state machine + audit).

## 5. payment.reservation_id / invoice_id (проверено live)

`payment.reservation_id` — **nullable по схеме**, `invoice_id` — nullable; оба app-пути записи ставят `reservation_id` всегда (supplier — из резервации; client — из invoice.reservation_id, который NOT NULL); live-данные: **0 NULL из 2**. RLS-дизайн: предикат должен быть null-безопасным — `private.auth_can_edit_money(coalesce(reservation_id, (select i.reservation_id from invoice i where i.id = invoice_id)))`; если оба NULL (осиротевший платёж, сегодня не существует) → helper вернёт true по ветке «not exists» → **предлагаю жёстче**: `coalesce(reservation_id, (select …)) is not null and can_edit_money(…)` в INSERT WITH CHECK — новый платёж обязан ссылаться на резервацию напрямую или через инвойс (соответствует обоим app-путям; ничего легитимного не ломает). → D3.

## 6. Desired RLS design (PLAN ONLY — миграция не создана)

- **payment INSERT** (WITH CHECK): `tenant + can_see_office(office_id) + [resolved reservation_id IS NOT NULL] + auth_can_edit_money(resolved)` — D1-фаза, resolved per §5.
- **payment UPDATE** (USING=WITH CHECK): `tenant + can_see_office + auth_role() = any(array['admin','master','finance'])` — D4; void остаётся UPDATE; **derived-обновлений payment нет** — безопасно.
- **payment DELETE:** остаётся denied (0054, не трогаем).
- **invoice INSERT** (WITH CHECK): `tenant + can_see_office + AMF-роль` — D2 create-path; триггер нумерации 0038 срабатывает как раньше (вставляет уже-авторизованный).
- **invoice UPDATE:** **НЕ зеркалим** (§4, A+E) — остаётся `can_see`; app-guard'ы (updateInvoice/setInvoiceStatus/cancelInvoice + draft-lock + state machine + reason-RPC) остаются единственным ролевым гейтом. DELETE остаётся denied.
- **guide_cash:** split FOR ALL → INSERT (WITH CHECK can_see) + UPDATE (USING=WITH CHECK can_see) — байт-семантика текущего поведения (D5 keep) + **DELETE (USING): can_see + AMF-роль**. 0037 — внешний hard-lock.

Новых helper'ов не нужно (reuse `auth_can_edit_money`; ролевые проверки inline как в каталогах). Policy count: payment 3→? (insert заменяется, update заменяется: счёт тот же 3+select... сейчас payment: select+insert+update = 3 → остаётся 3, предикаты меняются на 2 из них); invoice 3 → 3 (меняется только insert-WITH CHECK); guide_cash 2 → 4 (select + insert + update + delete). Итого 99 → 101.

## 7. Proposed implementation slices

Порядок «от нулевой нюансности к большей» (все — staging-only, rollback-DDL в шапке, отдельные HARD STOP):

- **B2.3.4.3a — guide_cash split + deny-non-AMF DELETE** (миграция 0056): нюансов ноль (никаких derived-путей), поведение insert/update байт-сохраняется. App-изменений нет.
- **B2.3.4.3b — payment mirror** (миграция 0057): INSERT-фаза (+null-safe resolve §5) + UPDATE-AMF. App-изменений нет. Матрица включает клиентский платёж через invoice_id-путь.
- **B2.3.4.3c — invoice INSERT mirror** (миграция 0058, крошечная): AMF на INSERT; **UPDATE официально deferred** (spec/тест фиксируют residual-гап). App-изменений нет.
- **B2.3.4.3d — финальная SQL+browser матрица** всей серии B2.3 (personas × таблицы × verbs × фазы, in-txn флипы, derived-путь: pre-start regular addPayment → sync → invoice.status — проверяется в dry-run транзакции).

(Мелкие миграции по слайсу — можно объединить 3a+3b+3c в одну 0056 по вашему выбору — D5.)

## 8. SQL impersonation test plan (implementation-time; все записи и флипы в BEGIN…ROLLBACK)

Personas: admin AZ, master GE, finance GE, regular AZ, regular GE, regular AM. По плану §8 заказа: payment insert pre-start regular PASS / post-start regular FAIL(42501) / AMF PASS; payment UPDATE(void) regular **0 строк или 42501** / AMF PASS; invoice INSERT regular FAIL / AMF PASS (номер от триггера внутри отката — continuity-чек как в B2.3.2); invoice UPDATE — **остаётся PASS для can_see (задокументированное решение A/E)** + **derived-сценарий**: в одной транзакции от regular pre-start: insert client payment (сумма ≥ остатка) → повторить sync-логику (UPDATE invoice set status='paid') → PASS → ROLLBACK; guide_cash insert/update regular PASS, delete regular 0 строк/FAIL, delete AMF PASS; кросс-офис FAIL; archived — 0037; row counts unchanged; zero artifacts (скан `B2343%`).

## 9. Browser QA plan (staging; без committed-флипов — D7)

regular AZ pre-start: добавить платёж с валидной суммой (запись реальная — **вопрос**: либо void'ом не убрать (void теперь AMF) → фиксировать как записанную QA-фикстуру, либо тест-скоуп ограничить SQL-dry-runs; предлагаю: браузером проверять только disabled/enabled-состояния, реальный insert — SQL-dry-run; → D7-примечание); regular: void/invoice-операции недоступны (уже проверено в 4.2 — регресс-чек); admin: create/update/cancel работают (без реальных мутаций, состояния кнопок); guide cash add/update доступны, delete disabled; **reports/P&L и invoice totals/paid/balance рендерятся без изменений** (equality-гейт).

## 10. Test updates (в коммите слайсов)

policySpec: payment/invoice/guide_cash предикаты + классы (`money_phase` для payment INSERT; новый класс `amf_role` для AMF-предикатов); counts 99→101; G2-списки: guide_cash/payment покидают «no role gate», остаются optional_tour/hold (+ invoice UPDATE фиксируется отдельным residual-пином); moneyWriteSpec: слайсы 4.3a-c implemented, `invoice.UPDATE mirror deferred` пин; ничего не ослаблено; 0038/B2.3.2/B2.3.3 пины перепроверяются.

## 11. Risk assessment

| Risk | Level | Mitigation |
|---|---|---|
| syncInvoicePaidStatus break | **закрыт дизайном** (invoice UPDATE не зеркалится) + derived-сценарий в матрице | §4 |
| payment.reservation_id NULL | низкий | null-safe resolve + NOT NULL-требование в WITH CHECK (D3) |
| Invoice lifecycle | низкий | INSERT-only mirror; state machine/0038 не тронуты |
| Guide cash workflow | низкий | insert/update байт-сохраняются (split) |
| App/RLS mismatch | низкий | правила уже живут в app 4.2; RLS — копия; spec-тесты |
| Calculation freeze | — | варианты B/C отклонены; equality-гейт |
| Rollback | низкий | старый DDL в шапках; snapshot-тесты |
| Production | нет | deferred (D6) |

## 12. Owner decisions required (D1–D10)

- **D1 (ключевой):** утвердить вариант **A+E** для syncInvoicePaidStatus — invoice UPDATE в RLS не зеркалится (остаётся app-guard + can_see), residual-гап документируется; варианты B/C отклонены из-за дублирования расчёта в SQL (calculation freeze). Согласны?
- **D2:** подтвердить сплит: invoice-зеркало ограничивается INSERT'ом; UPDATE-зеркало — отдельный будущий дизайн (вероятно, останется app-layer навсегда).
- **D3:** payment.reservation_id nullable → утвердить null-safe resolve через invoice_id + требование «новый платёж обязан ссылаться на резервацию (напрямую или через инвойс)» в WITH CHECK.
- **D4:** guide_cash delete-зеркало первым слайсом (4.3a) — подтвердить.
- **D5:** миграции: три малых (0056/0057/0058 по слайсам) или одна объединённая 0056? (Рекомендую одну 0056 на 3a+3b+3c — предикаты просты, rollback общий; но готов делать по слайсам.)
- **D6:** production deferred — подтвердить.
- **D7:** committed-флипов нет; браузерный «реальный insert платежа» заменяем SQL-dry-run'ом (браузер — только состояния контролов) — подтвердить.
- **D8:** reports/P&L + invoice totals equality — acceptance-гейт, подтвердить.
- **D9:** расчётная логика не меняется — подтверждено дизайном (B/C отклонены), возражения?
- **D10:** rollback-стандарт (старый DDL в шапке + snapshot-тесты + rollback-блок в отчёте) — подтвердить.

## 13. Acceptance checklist (gate для имплементации 4.3)

- [ ] D1–D10 отвечены; scope пиннут (таблицы/verbs/предикаты перечислены)
- [ ] Preflight zero drift vs policySpec; BEFORE-матрица снята
- [ ] Миграции staging-only; rollback-DDL; policy count 99→101; SELECT-политики нетронуты
- [ ] §8 матрица точная, включая derived-сценарий (regular pre-start payment → sync-UPDATE инвойса PASS) и invoice-номер-continuity; все записи откачены, zero artifacts, row counts unchanged
- [ ] policySpec/moneyWriteSpec обновлены осознанно; residual-пин invoice-UPDATE; тесты ≥455 зелёные, без ослаблений; 0036–0039/B2.3.2/B2.3.3/segment/optional/hold нетронуты
- [ ] Browser QA per D7; **reports/P&L/invoice totals byte-identical**
- [ ] Verification report с rollback-блоком; guard-diff чист; no secrets; nothing committed; HARD STOP

## 14. Final recommendation

B2.3.4.3 готов к имплементации **после D1–D10**; определяющее решение — **D1** (оно уже фактически безальтернативно: только A+E совместим с calculation freeze). Migration: **да** (одна 0056 или три малых по D5). App-code: **нет**. Safest first slice: **4.3a guide_cash** (ноль нюансов) → 4.3b payment → 4.3c invoice INSERT → 4.3d финальная матрица серии. Перед apply_migration: zero-drift preflight, BEFORE-матрица, и derived-сценарий отрепетирован в dry-run.

*Plan complete. Ничего не создано/не изменено/не закоммичено. B2.4+/D-G не начаты. Awaiting owner answers D1–D10.*
