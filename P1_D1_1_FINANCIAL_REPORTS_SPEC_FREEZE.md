# P1-D1.1 — Financial reports: SPEC FREEZE + baseline snapshot

**Date:** 3 July 2026 · Branch `p0-implementation` @ `e632019` · Docs-only: no code/tests/migrations/RLS/data changed.
**PERMANENT HARD RULE:** ни одна формула/агрегация/FX/тотал не меняется ни в одном D1-слайсе. Все будущие срезы — перегруппировки УЖЕ посчитанных страницей значений.

## 1. Owner decisions frozen (D1-Q1…Q9, 3 July 2026)

Q1 приоритет: (1) filters+sorting на текущем отчёте → (2) by-month → (3) by-partner → (4) AR>0/AP>0 quick-фильтры; AR/AP-aging — позже отдельным слайсом · Q2 порядок: D1.1 (этот док) → D1.2 UI → D1.3 CSV (раздельно) · Q3 только CSV, без .xlsx и без новых зависимостей · Q4 колонки подтверждены (см. §3); Pax/End — см. §6 · Q5 группировки: office/month/partner; supplier-grouping и period-comparison — НЕ делать · Q6 supervisor/regular: Revenue+AR остаются, финансовые колонки скрыты (не сужать) · Q7 расчёты не меняются · Q8 без миграций (новые поля БД ⇒ STOP-and-ask) · Q9 production deferred.

## 2. Current report inventory (verified in code + live)

`/reports` («Reports — P&L / AR / AP», by tour start date): фильтры From/To (дефолт текущий год), Office (all/one), Entity (combined/parent/child; AM-под-GE поддержан); «P&L by office» блок (canP && офисов>1); «Management report» таблица + tfoot-итоги; Print; баннер для non-canP; два CSV-экспорта (P0-3): основной (role-safe) и by-office (только canP). Revenue: invoice→`invoiceTotal`, иначе `quotedRevenueUSD(snapshot)`; всё в USD по snapshot.fx каждой брони.

## 3. Frozen columns (Q4)

**Экран и CSV (canP):** Code · Office · Partner · Start · Status · Revenue · Cost · Op.income · Profit · Margin · AR · AP.
**non-canP:** Code · Office · Partner · Start · Status · Revenue · AR (+ баннер).
**CSV-заголовки (точно из `exportCsv.ts`):** canP → `Code, Office, Partner, Start, Status, Revenue (USD), Cost (USD), Op.income (USD), Profit (USD), Margin %, AR (USD), AP (USD)`; non-canP → `…Status, Revenue (USD), AR (USD)`; by-office → `Office, Reservations, Revenue (USD), Cost (USD), Profit (USD), Margin %`. Money-ячейки = `Math.round` (та же округловка, что экран); RFC4180 + BOM + CRLF; Total-строка = уже посчитанные экранные итоги.

## 4. Baseline snapshot (эталон «totals unchanged» для приёмки D1.2/D1.3)

Снят с живой страницы staging `/reports?from=2026-01-01&to=2026-12-31` (read-only, без мутаций):

| Persona | Колонки | Rows | Totals (порядок tfoot) |
|---|---|---|---|
| **admin (canP)** | 12 (см. §3) | **7** | Total · Revenue **USD 75,361** · Cost **USD 9,019** · Op.income **USD 351** · Profit **USD 66,693** · Margin **88.5%** · AR **USD 6,600** · AP **USD 8,430** |
| **regular AZ (non-canP)** | 7 | **5** | Total · Revenue **USD 75,361** · AR **USD 6,600** — баннер показан; by-office блок/CSV отсутствуют |

**By-office (admin):** AZ · 5 · USD 75,361 · USD 7,019 · USD 68,693 · 91.2% | GE · 1 · USD 0 · USD 1,000 · USD −1,000 · 0% | AM · 1 · USD 0 · USD 1,000 · USD −1,000 · 0%. (Σ офисов ≡ Total ✓ — наблюдение, не пересчёт.)
*Note:* regular AZ видит Revenue-итог 75,361 при 5 строках — весь revenue периода лежит в AZ-бронях (GE/AM строки с revenue 0); совпадение итогов admin/regular — свойство данных, не бага.

**Приёмка будущих слайсов:** после D1.2/D1.3 эти значения (и оба CSV) обязаны совпасть байт-в-байт на том же периоде/фильтрах; плюс новый инвариант «Σ по группам (month/partner/office) ≡ Total».

## 5. Future D1.2 UI scope (frozen; implementation later, отдельное одобрение)

Status-фильтр (мультивыбор) · Partner-фильтр · AR>0 quick-фильтр · AP>0 quick-фильтр (только canP) · сортировка колонок · **by-month summary** и **by-partner summary** (группировка уже посчитанных r.revenue/cost/commission/profit/ar/ap; margin группы = та же формула-строка, что в by-office ячейке) · G7-бейдж «includes child offices: AM» при combined/subtree · quick-period ссылки (this month/quarter/year — URL-параметры) · печатная шапка. Реализация: `app/reports/page.tsx` + новый чистый `lib/reports/grouping.ts` (группирует ГОТОВЫЕ строки; unit-тест Σгрупп≡T) — расчётные модули не трогаются.

## 6. Q4 candidates — вердикт по правилу «только если уже доступно»

**End date:** ✅ доступен — `reservation.end_date` уже выбирается запросом страницы; display-only колонка, войдёт в D1.2.
**Pax:** ⚠️ **deferred — вопрос владельцу перед D1.2:** «pax» неоднозначен: (a) tier-pax из snapshot.results (та величина, что уже используется в `quotedRevenueUSD` — largest-pax tier) или (b) фактическое число travelers (таблица traveler). Оба значения существуют, но выбор — решение о source-of-truth. **D1-Q4b:** какой pax показывать — (a), (b), или отложить?

## 7. Future D1.3 export scope (frozen)

CSV only (Q3); дополнительные CSV-варианты (by-month, by-partner) — только после стабилизации D1.2 UI; каждый новый экспорт строится тем же серверным паттерном P0-3 (`...(canP ? {...} : {})` — finance-поля не сериализуются для non-canP); сериализация — расширение `lib/reports/exportCsv.ts` + unit-тесты заголовков и стрипа.

## 8. Deferred items (не делать без отдельного owner-решения)

AR/AP-aging (после базовых фильтров, отдельный слайс) · supplier/AP-grouping · period comparison · Excel/.xlsx и любые новые зависимости · любые новые поля БД (STOP-and-ask) · любые изменения формул (STOP-and-ask) · Pax-колонка до ответа D1-Q4b.

## 9. GUARD LIST — файлы, которые D1-слайсы НЕ меняют (проверяется guard-diff'ом каждого слайса)

`lib/reservation/pl.ts` (reservationPL/costLineUSD/sumCostUSD/quotedRevenueUSD) · `lib/payment/balance.ts` (sumPayments/balance/paymentStatus) · `lib/invoice/lines.ts` (invoiceTotal/lineAmount/buildDefaultInvoiceLines) · `lib/reservation/optionals.ts` (optionalsTotals) · pricing engine (`lib/pricing/**`) · rates/resolver (`lib/rates/**`) · FX-логика (snapshot.fx, `lib/settings/config.ts` fxDefaults) · invoice numbering 0038 + `invoice_counter` · все money-actions/RLS (B2.3-состояние) · `supabase/migrations/**`. Разрешено менять в будущих слайсах: `app/reports/page.tsx`, `app/reports/ReportExportButton.tsx`, `lib/reports/exportCsv.ts` (только сериализация/заголовки), новый `lib/reports/grouping.ts` + тесты.

## 10. STOP-and-ask rules

Останов и вопрос владельцу, если любой будущий запрос требует: изменить формулу/агрегацию/FX/paid-balance/P&L; пересчитать revenue иначе; перенести агрегацию в SQL; новое поле в БД; новую зависимость; показать pax до ответа D1-Q4b; ослабить canP-стрип или расширить canSeeAllOfficeFinance.
