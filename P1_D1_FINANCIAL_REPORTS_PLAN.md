# P1-D1 — Financial reports: PLAN (plan only — nothing implemented)

**Date:** 3 July 2026 · Branch `p0-implementation` @ `e632019` (tracked clean; B2 закрыт) · Production untouched · No code/migration/policy/data change made by this plan.
**PERMANENT HARD RULE honored:** D1 — только представление/фильтры/экспорт/удобство. Все финансовые ЗНАЧЕНИЯ берутся из существующих, уже вычисленных функций (`reservationPL`, `costLineUSD`, `sumCostUSD`, `invoiceTotal`, `balance`, `optionalsTotals`) — **ни одна формула, агрегация, FX-конверсия или тотал не меняется**. Любая идея, требующая иного — STOP-and-ask (§7).

## 1. Executive summary

Сегодня финансовая отчётность — одна страница `/reports` («Management report»: P&L/AR/AP по резервациям за период + P&L by office) с двумя CSV-экспортами (P0-3, role-safe). D1 расширяет её **представление**: срезы по месяцам/партнёрам, AR/AP-фокусные виды, фильтры по статусу/партнёру, итоги-подзаголовки — всё поверх тех же вычисленных строк. **Migration: не нужна** (все данные уже читаются страницей; агрегации — группировки уже посчитанных USD-значений в TS). **App-code: да, позже** (reports-страница + exportCsv + возможные новые view-страницы), после ваших ответов Q1–Q9. Расчётные модули (`lib/reservation/pl.ts`, `lib/payment/balance.ts`, `lib/invoice/lines.ts`, FX) — не открываются на запись вообще. Production deferred.

## 2. Current state inventory (verified in code)

**Страница `/reports`:** фильтры From/To (по start_date, дефолт — текущий год), Office (все/один), Entity (combined / parent only / children only — AM-под-GE поддержан); таблица: Code (ссылка на карточку), Office, Partner, Start, Status, Revenue, [canP: Cost, Op.income, Profit, Margin], AR, [canP: AP]; tfoot-итоги; блок «P&L by office» (только canP и когда офисов >1); Print (CSS print); баннер для non-canP. **Экспорт:** `Export CSV ↓` (RFC4180+BOM; колонки зеркалят таблицу; finance-поля СЕРВЕРНО не сериализуются для non-canP — P0-3) и `By office CSV ↓` (только canP). **Роли:** canSeeProfit=AMF; офис-скоуп — RLS (B2) + опц. фильтр. **Dashboard:** KPI «AR outstanding» + список unpaid invoices; cockpit (/reservations): Balance-due KPI и Payment-колонка (canSeeFinance); quotation pipeline — свои KPI. **Известные ограничения:** нет разбивки по месяцам/партнёрам; нет фильтра статуса/партнёра; AR/AP только как колонки (нет aging/списка должников); один период (нет сравнения); экспорт только CSV; «All offices» для мастера GE молча включает AM (UX-заметка из B2-плана G7); печать — сырой print CSS.

## 3. Data/source map (формулы существуют и НЕ меняются)

| Область | Источник | UI сейчас | Export | Роли/офис | Расчёт (frozen) |
|---|---|---|---|---|---|
| Reservations/Revenue | reservation.snapshot / invoice.lines | Revenue-колонка | ✅ | все роли / RLS | `invoiceTotal`→`costLineUSD`, иначе `quotedRevenueUSD` |
| Costs | reservation_cost (не cancelled) | Cost (canP) | canP | AMF | `sumCostUSD` @ snapshot.fx |
| Commissions + optionals | reservation_commission, optional_tour | Op.income (canP) | canP | AMF | `sumCostUSD`, `optionalsTotals().profitUSD` |
| Profit/Margin | производные | Profit/Margin (canP) | canP | AMF | `reservationPL` |
| Payments/AR | payment(kind=client,!voided), invoice | AR-колонка; dashboard KPI | ✅ | все / RLS | `balance(revenue, paidUSD)` |
| AP | payment(kind=supplier) vs cost | AP (canP) | canP | AMF | `max(0, cost−supPaid)` |
| Guide cash | guide_cash | только карточка резервации | нет | RLS | суммы как есть |
| Invoices | invoice | dashboard unpaid-список | нет | RLS | `invoiceTotal`/`balance` |

## 4. Candidate D1 improvements

**Low-risk (перегруппировка/фильтры уже посчитанных значений):** L1 разбивка «by month» (группировка rows по месяцу start_date — суммы тех же r.revenue/cost/profit); L2 «by partner» (аналогично, топ-партнёры); L3 фильтры: статус (мультивыбор), партнёр, «только с AR>0» / «только с AP>0»; L4 сортировка колонок; L5 счётчики-подзаголовки (кол-во по статусам); L6 AR-view: те же rows, отфильтрованы ar>0, отсортированы по ar, + возраст в днях от start_date/due_date (арифметика дат, не денег); L7 AP-view аналогично (canP); L8 CSV: те же новые группировки отдельными файлами (через существующий сериализатор, стрип-паттерн P0-3 сохраняется); L9 печатная шапка (бренд/период/фильтры); L10 UX-заметка G7: бейдж «включает под-офисы: AM» при combined-режиме.
**Medium-risk (новые страницы/формат, но данные те же):** M1 отдельная страница AR/AP-aging (тот же серверный расчёт, другой layout); M2 «Partner statement» (резервации+инвойсы+платежи одного партнёра — существующие значения); M3 сохранённые пресеты фильтров (localStorage → **нельзя в artifacts, но это Next-приложение — можно URL-пресеты/квери-ссылки**; рекомендую URL-ссылки «быстрые периоды: этот месяц/квартал/год»); M4 Excel-экспорт (**новая зависимость exceljs — ранее отклонена владельцем; см. Q3**); M5 сравнение двух периодов (два прогона той же серверной сборки, дельты = вычитание уже посчитанных итогов — на грани: помечаю как medium с явным описанием «дельта = существующие значения, новых формул нет»).
**High-risk / STOP-and-ask:** любые изменения `pl.ts`/`balance.ts`/`lines.ts`/FX; пересчёт revenue иначе, чем «invoice→иначе snapshot»; иное определение AR/AP; налоги/сборы; агрегация в SQL вместо существующего TS-пути (изменило бы источник истины) — **не предлагаются**.

## 5. Recommended D1 slices

- **D1.1 — Spec freeze:** зафиксировать выбранные Q1–Q6 колонки/срезы/фильтры в коротком spec-доке + снапшот текущих CSV-заголовков и итогов на фикстурах (эталон «totals unchanged»). Файлы: docs only.
- **D1.2 — Reports UI:** фильтры (статус/партнёр/AR>0), сортировка, by-month и by-partner блоки, quick-period ссылки, G7-бейдж, печатная шапка. Файлы: `app/reports/page.tsx` (+ мелкие клиент-компоненты). Тесты: чистые helpers группировок (новый `lib/reports/grouping.ts` — группирует УЖЕ посчитанные строки; unit-тесты «сумма групп ≡ общий тотал»).
- **D1.3 — Exports:** новые CSV-варианты (by-month/by-partner/AR-aging) через расширение `exportCsv.ts` с тем же canP-стрипом; тесты сериализации + стрип-регресс.
- **D1.4 — AR/AP views (если Q1 приоритезирует):** страница(ы) aging на тех же данных.
- **D1.5 — Role/office QA + финальный отчёт:** матрица admin/finance(SQL)/regular по видимости колонок и CSV; **эталонные тоталы D1.1 байт-совпадают**; 456+ тестов зелёные.
Каждый слайс: guard-diff по расчётным модулям = ноль; отдельное одобрение; HARD STOP перед коммитом.

## 6. Role / privacy model (без изменений, только подтверждение в QA)

canSeeProfit=AMF — колонки Cost/Op.income/Profit/Margin/AP и by-office/AP-виды; supervisor/regular — Revenue+AR only (баннер сохраняется); CSV-стрип остаётся серверным (новые экспорты строятся тем же паттерном «spread only if canP»); офис-скоуп — RLS B2 (admin всё; master/finance subtree; остальные свой офис); consolidated cross-office — admin (canSeeAllOfficeFinance не расширяется).

## 7. Calculation freeze risk analysis

| Улучшение | Формулы | Агрегация | FX | Тоталы | Paid/balance | P&L | Вердикт |
|---|---|---|---|---|---|---|---|
| L1–L10 | нет | только группировка готовых USD-значений | нет | суммы тех же строк (тест «Σгрупп ≡ T») | нет | нет | ✅ |
| M1–M3 | нет | как L | нет | нет | нет | нет | ✅ |
| M4 Excel | нет | нет | нет | нет | нет | нет | ✅, но новая зависимость (Q3) |
| M5 сравнение периодов | нет | дельта готовых итогов | нет | вычитание | нет | нет | ⚠️ Q5-подтверждение |
| Любая правка pl/balance/lines/FX/SQL-агрегация | да | — | — | — | — | — | ⛔ **STOP-and-ask** |

## 8. Test plan

Новые unit-тесты только на новые чистые helpers (grouping/сериализация): «Σ по месяцам ≡ T», «Σ по партнёрам ≡ T», aging-бакеты по датам, CSV-заголовки/стрип для canP=false (регресс P0-3-паттерна); снапшот-тест «эталонные тоталы D1.1 неизменны»; существующие **456 тестов остаются зелёными без правок**; build+lint. Расчётные модули не получают ни одного нового/изменённого теста (не трогаются).

## 9. Browser QA plan (staging only, без мутаций)

admin: полный отчёт + все новые срезы + оба/новые CSV (сверка тоталов с экраном и с эталоном D1.1); finance — SQL-паритет canP (или временный пароль по отдельному одобрению); regular (test-regular-audit): нет profit-колонок/AP/by-office, CSV без finance-полей (открыть файл, проверить заголовки), офис-скоуп AZ; фильтры/сортировка/quick-периоды; печать (визуально); dashboard/cockpit KPI не изменились. Никаких записей; production не трогается.

## 10. Owner decisions required (D1-Q1…Q9)

- **D1-Q1 — Приоритет:** что нужнее всего первым: (a) месячная P&L-разбивка; (b) AR/AP-aging (должники/кому должны); (c) partner-срез; (d) фильтры+сортировка на текущем отчёте?
- **D1-Q2 — Фокус первого слайса:** UI-отчёты, CSV-экспорт, или оба вместе (D1.2+D1.3 одним батчем)?
- **D1-Q3 — Excel:** добавить .xlsx-экспорт (новая зависимость exceljs — ранее вы отклоняли) или остаёмся на CSV? (Рекомендую: CSV сейчас, Excel — отдельным решением в F-серии, как в мастер-плане.)
- **D1-Q4 — Колонки:** текущий набор (Code/Office/Partner/Start/Status/Revenue/Cost/Op.income/Profit/Margin/AR/AP) верен? Что добавить (End-date? Pax? Market?) / убрать? Названия колонок устраивают?
- **D1-Q5 — Срезы:** какие группировки нужны: по офису (есть), месяцу, партнёру, поставщику (для AP), резервации (есть)? Нужно ли сравнение периодов (M5)?
- **D1-Q6 — Supervisor/regular:** оставить как сейчас (Revenue+AR без profit) или сузить до полностью нефинансовой операционки (убрать и Revenue/AR)? (Рекомендую: как сейчас — это уже согласованное P0-3 поведение.)
- **D1-Q7:** подтвердить — никакие расчёты не меняются (план это гарантирует конструктивно).
- **D1-Q8:** подтвердить — без миграций (план их не требует; если какой-то ваш запрос потребует новых полей в БД — STOP-and-ask).
- **D1-Q9:** production остаётся deferred — подтвердить.

## 11. Acceptance checklist (gate для каждого D1-слайса)

- [ ] Q1–Q9 отвечены; scope слайса пиннут (страницы/колонки/срезы/файлы перечислены)
- [ ] Guard-diff: `lib/reservation/pl.ts`, `lib/payment/balance.ts`, `lib/invoice/lines.ts`, pricing/rates/FX, миграции — **ноль изменений**
- [ ] Эталонные тоталы (D1.1 снапшот) байт-совпадают после слайса; Σгрупп ≡ T тест-закреплено
- [ ] canP-стрип в каждом новом экспорте (unit + browser-проверка файла под regular)
- [ ] 456+ тестов, build, lint зелёные; ничего не ослаблено
- [ ] Browser QA по §9; никаких staging-мутаций; production untouched
- [ ] Verification report; HARD STOP перед коммитом

## 12. Final recommendation

D1 готов к имплементации **после ответов Q1–Q9**; определяющие — **Q1 (приоритет)** и **Q2 (состав первого слайса)**. Migration: **нет**. App-code: **да** (reports-страница, exportCsv, новые чистые grouping-helpers; расчётные модули — read-only). Safest first slice: **D1.1 spec-freeze + эталонные тоталы**, затем D1.2/D1.3 по Q2. Перед имплементацией проверить: эталонный снапшот CSV/тоталов на текущих фикстурах снят, guard-список расчётных файлов зафиксирован в чек-листе слайса.

*Plan complete. Ничего не реализовано/не изменено/не закоммичено. E/F/G не начаты. Awaiting owner answers D1-Q1…Q9.*
