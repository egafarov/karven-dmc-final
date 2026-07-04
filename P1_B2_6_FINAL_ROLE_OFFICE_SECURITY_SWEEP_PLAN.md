# P1-B2.6 — Final role×office security sweep & B2 closure: PLAN (plan only — nothing implemented)

**Date:** 3 July 2026 · Branch `p0-implementation` @ `19707ce` (tracked clean) · Production untouched · No code/migration/policy/data change made by this plan.
**PERMANENT HARD RULE honored:** B2.6 — только аудит/QA/документация; расчётная логика не затрагивается ни при каком варианте; reports/P&L/invoice-totals equality — acceptance-гейт.

## 1. Executive summary

**B2.1–B2.3 достигли основных целей B2:** офисная модель гармонизирована на всех операционных и денежных таблицах (subtree-семантика D3), денежное G2-окно закрыто на app- И DB-слоях, всё закреплено 456 тестами и живым снапшотом политик. **B2.6 должен верифицировать это сквозной матрицей role×office** (SQL-имперсонации + браузер) и формально закрыть B2, зафиксировав остаточные пункты. **B2.4 (audit_log G3) и B2.5 (каталоги G4) — owner-gated и НЕ следуют автоматически**: G4 — задокументированный дизайн («каталоги общие на тенант», D11), не дефект; G3 — низко-приоритетное неудобство (audit видят только admin/master/finance), исправление требует schema-change (office_id на audit_log). Migration в B2.6: **нет**. App-code: **нет** (рекомендация — вариант A/C: docs+QA-only). Production deferred.

## 2. Completed B2 map (все закоммичены; staging-миграции 0053–0058 применены)

| Слайс | Коммит | Содержание |
|---|---|---|
| B2.1 | f2d1c27 | policy snapshot (48 RLS-таблиц) + структурные тесты + drift-guard |
| B2.2 | e847c3f | 0053: G1-гармонизация 10 pre-0032 таблиц → subtree helpers |
| B2.3.1 | 622555a | money-write design freeze + phase-parity фикстуры |
| B2.3.2 | be1b657 | 0054: deny DELETE payment/invoice |
| B2.3.3 | 05ba54b | 0055: phase-gate cost/commission + helper `auth_can_edit_money` (parity 18/18) |
| B2.3.4.1 | ecc1f9f | D1–D5 auth-таргеты заморожены |
| B2.3.4.2 | 7fa828c | app-guards (`moneyGuards`) + UI-disable |
| B2.3.4.3a/b/c | 1678efe / 946bb61 / 19707ce | 0056 guide_cash DELETE AMF · 0057 payment mirror (фазовый INSERT c null-safe resolve + AMF UPDATE) · 0058 invoice INSERT AMF |

Плюс смежные: B1 (роли/бан/матрица возможностей), P0-3 (role-safe экспорт), 0036 audit / 0037 archived-lock / 0038 numbering / 0039 reason-RPCs — нетронуты и test-pinned.

## 3. Final role×office matrix (ожидаемое состояние — верифицируется в B2.6)

| Возможность | admin | master | finance | supervisor | regular |
|---|---|---|---|---|---|
| Видит записи (quotes/res/partners/suppliers/money) | **все офисы** | свой + виртуальные дети (GE⇒GE+AM, не AZ) | свой + дети | только свой | только свой |
| Пишет операционку (quotes/res/travelers/days) | все | subtree (`can_manage`) | **нет** (can_manage исключает) | свой офис | свой офис |
| Видит profit/P&L | ✅ | ✅ | ✅ | ❌ | ❌ |
| Пишет деньги pre-start (cost/comm/payment-insert) | ✅ | ✅ | ✅ | свой офис ✅ | свой офис ✅ |
| Пишет деньги post-start / void / invoice-ops / gc-delete | ✅ | ✅ | ✅ | ❌ | ❌ |
| DELETE payment/invoice | ❌ (deny-all) | ❌ | ❌ | ❌ | ❌ |
| Users/Settings | ✅ | ✅ | ❌ (banner) | ❌ | ❌ |
| Reports: finance-колонки + by-office CSV | ✅ (+консолидация) | ✅ subtree | ✅ subtree | ops-only | ops-only |

Офисы: AZ, GE — корни; AM — виртуальный ребёнок GE; TR отсутствует (0005); HQB — изоляционная фикстура tenant-B (кросс-tenant «ничего не видно» — включить одну проверку в матрицу).

## 4. Domain-by-domain final check (ожидание / app-guard / RLS / покрытие / статус)

| Domain | App guard | RLS (live, test-pinned) | Покрытие | Статус B2 |
|---|---|---|---|---|
| users/profiles | requireAdmin, ban-guards (B1) | self-select ∨ AMF; update=full_name-grant | B1-тесты + P0-4 recheck | **закрыт** |
| quotations / reservations / docs | actionContext + canSeeProfit display | can_see / can_manage (0032) | B2.2-матрица + 429+ тестов | **закрыт** |
| partners/suppliers/rates/templates (+allotment/stop_sale/contacts) | office-check в quote-save | subtree (0053) | B2.2 матрица 7 персон | **закрыт** |
| payments | phase-insert + AMF-void guards (4.2) | 0057: INSERT money_phase (null-safe resolve), UPDATE amf, DELETE deny | 4.3b матрица + moneyGuards-тесты | **закрыт** |
| invoices | AMF create/edit/status/cancel guards; state machine; reason-RPC | 0058 INSERT amf; UPDATE **broad (deferred)**; DELETE deny | 4.3c матрица + residual-пины | **закрыт с задокументированным residual** |
| reservation_cost / commission | assertCanEditMoney + reason-RPC | 0055 verb-политики money_phase | 4.3-матрицы + parity 18/18 | **закрыт** |
| guide_cash | delete-guard (4.2) | 0056: ins/upd can_see, DELETE amf | 4.3a матрица | **закрыт** (0037-gap — residual) |
| optional_tour / hold | — | can_see (keep, Q6/D5) | пины | **закрыт по решению** |
| reservation_segment | segment-money через reason-RPC | hybrid (не тронут) | §5a-анализ + пины | **исключён (STOP-and-ask)** |
| reports/exports | canSeeProfit server-side stripping (P0-3) | наследует таблицы | P0-3 тесты | **закрыт** |
| settings/brands/defaults | admin/master actions | tenant-select, AM-write | A-серия QA | **закрыт** |
| audit_log | UI admin-gated | **tenant-wide для AMF (G3)** | пин в policySpec | **future owner-gated (B2.4)** |
| shared catalogues | role-write (ams) | **tenant-wide by design (G4, D11)** | пины | **закрыт как дизайн** (B2.5 — если бизнес захочет) |
| blackout / notes | supervisor+ edit / visibility-политики | G5 tenant-select / 3-policy notes | пины | **закрыт** |

## 5. Residual risk register

| # | Residual | Risk | Причина отсрочки | Owner decision | Рекомендация |
|---|---|---|---|---|---|
| R1 | invoice UPDATE mirror deferred | Low-Med (raw-API окно; смягчено: app-guard AMF + state machine + deny-DELETE + audit + numbering-целостность) | `syncInvoicePaidStatus` — derived-UPDATE под RLS плательщика; все обходы = дублирование расчёта в SQL (запрещено freeze) | D5 | оставить permanently deferred; пересмотр только при отдельном derived-status дизайне |
| R2 | guide_cash без 0037 archived-lock | Low (audit 0036 есть; delete уже AMF) | существующее состояние БД, вне scope B2.3 | D6 | future decision; если да — крошечная миграция «attach 0037-trigger» |
| R3 | audit_log G3 tenant-wide для AMF | Low-Med (master/finance видят чужой audit c before/after JSON) | нужен schema-change (office_id + backfill) | D1 | future owner-gated (B2.4); не блокирует закрытие B2 |
| R4 | каталоги G4 tenant-wide | None-Low | **дизайн** (D11): офисы делят справочники | D2 | закрыто как дизайн; B2.5 только если бизнес изменится |
| R5 | reservation_segment вне money-RLS | Low (money-поля через reason-RPC + hybrid-офис) | смешанные money/операционные колонки | — | оставить; любое включение = отдельный STOP-and-ask план |
| R6 | optional_tour/hold keep | Low | операционные (Q6/D5) | — | оставить |
| R7 | production-миграции 0052–0058 не применены | — | по правилу (D9/Q7) | D4 | применить пакетом после полного альфа-одобрения, отдельным планом с backup |

## 6. B2.4 / B2.5 recommendation

**B2.4 (audit_log):** *later, owner-gated* — выгода умеренная (закрывает чтение чужого аудита master/finance), цена — schema-change + backfill office_id + policy. Не входит в критический путь; рекомендую в очередь ПОСЛЕ D-серии (отчёты), т.к. функциональная ценность D выше. **B2.5 (каталоги):** *not now, вероятно never* — текущее состояние является бизнес-решением (общие справочники); делать только если владелец решит разделить справочники по офисам (это уже продуктовое изменение с UI/backfill, не security-фикс). **Recommended path: B2.6-implementation → закрыть B2 → D-серия; B2.4/B2.5 остаются в бэклоге owner-gated.**

## 7. Final QA matrix proposal (B2.6-implementation; staging only; все записи BEGIN/ROLLBACK; post-start — in-txn флипы; без committed-мутаций)

**SQL-матрица (7 персон + HQB-изоляция):** admin AZ / master GE / finance GE / superv GE / regular AZ / regular GE / regular AM ×: SELECT-counts по quotation, reservation, partner, supplier, hotel_rate, program_template, payment, invoice, reservation_cost, guide_cash (AZ/GE/AM-разрезы — консолидированный повтор B2.2+B2.3-матриц одним прогоном); write-споты: cost pre/post × regular/finance; payment insert pre/post + via-invoice; void/invoice-ops/gc-delete по ролям; deny-DELETE payment/invoice (включая admin); RPC-кейсы; archived (0037); helper-parity re-run (8 фикстур); кросс-tenant HQB = 0 везде.

**Browser-матрица (по D9: admin-cookies + test-regular-audit AZ + test-b1-ban AM; master/finance — SQL):** на персону: dashboard, quotations/reservations lists (counts + отсутствие чужих кодов), partners/hotels/library, reservation card (cost/payment/gc-контролы по ролям), invoice page (контролы + totals), reports + CSV-экспорт (колонки по роли), /users, /settings. **Equality-гейт:** reports/P&L и invoice totals/paid/balance байт-идентичны до/после всего прогона.

**Выход:** `P1_B2_6_FINAL_SECURITY_SWEEP_REPORT.md` (закрытие B2) + при желании владельца — обновление CURRENT_STATE_FOR_OWNER.md одной секцией «B2 closed» (отдельно одобряемый коммит).

## 8. Tests/build/lint plan — рекомендация

**Вариант A+C (docs-only аудит + QA-отчёт), кода нет.** Обоснование: все инварианты уже закреплены 456 тестами (снапшот, классы, residual-пины, parity, guard-линковка) — новые тесты дублировали бы существующие; ценность B2.6 — в СКВОЗНОМ live-прогоне и формальном отчёте закрытия. `npm test/build/lint` прогоняются как регресс-гейт (без изменений кода должны остаться 456/456). Вариант B (tests-only) — не нужен; отклонён.

## 9. Owner decisions required (D1–D7)

- **D1:** B2.4 (audit_log-скоупинг) — считать future owner-gated, сейчас не делать? (Рекомендую: да, в бэклог после D-серии.)
- **D2:** B2.5 (каталоги) — считать future owner-gated / «закрыто как дизайн»? (Рекомендую: да.)
- **D3:** B2.6 = QA+отчёт без нового кода (вариант A+C)? Или добавить тесты (не рекомендую — дублирование)?
- **D4:** production остаётся deferred до полного альфа-одобрения; миграции 0052–0058 применяются пакетом отдельным планом — подтвердить.
- **D5:** invoice UPDATE mirror — permanently deferred, пересмотр только при одобренном derived-status редизайне — подтвердить.
- **D6:** guide_cash + 0037 archived-lock — future decision (в бэклог)? Или включить мини-миграцией в B2.6-implementation (единственный кандидат на код в B2.6 — но рекомендую бэклог, чтобы B2.6 остался чистым QA)?
- **D7:** подтвердить: расчётная логика не меняется (B2.6 by design её не касается).

## 10. Recommended next step

**B2.6-implementation (QA-sweep + closure-отчёт, вариант A+C)** по отдельной команде → после PASS объявить **B2 закрытым** → перейти к **D-серии** (D1 финансовые отчёты — без миграций, высокая функциональная ценность). B2.4/B2.5 — в owner-gated бэклог (R3/R4).

## 11. Acceptance checklist (gate для B2.6-implementation PASS)

- [ ] D1–D7 отвечены; scope = QA+docs, ноль кода/миграций/политик/данных
- [ ] Регресс-гейт: 456/456 tests, build, lint — без изменений
- [ ] SQL-матрица §7 точная по всем персонам/доменам/фазам (все записи откачены, zero artifacts, counts unchanged, HQB-изоляция подтверждена)
- [ ] Helper-parity re-run 8/8; deny-DELETE подтверждён включая admin; residual-пины на месте
- [ ] Browser-матрица по D9; **reports/P&L/invoice totals байт-идентичны до/после**
- [ ] Residual-регистр §5 включён в closure-отчёт с owner-решениями
- [ ] Production не тронут; nothing committed без одобрения; HARD STOP

*Plan complete. Ничего не реализовано/не изменено/не закоммичено. B2.4/B2.5/D-G не начаты. Awaiting owner answers D1–D7.*
