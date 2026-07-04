# P1-D1.2 — Financial reports UI improvements: Verification Report

**Date:** 3 July 2026 · Branch `p0-implementation` @ `54002a5` (ничего не закоммичено) · **Result:** ✅ **PASS**
**Scope discipline:** presentation-only · exportCsv.ts / ReportExportButton.tsx / расчётные модули / миграции / RLS — **не тронуты (guard-diff пуст)** · Pax НЕ добавлен (D1-Q4b deferred) · production: No · dependencies: No · staging writes: No (браузер — read-only просмотры) · **calculation logic touched: No**.

## 1. Что реализовано (всё из замороженного скоупа D1.1 §5)

Status-фильтр (мультивыбор, значения из RESERVATION_LABEL) · Partner-фильтр (distinct из уже загруженных строк; «—» = без партнёра) · AR>0 quick-фильтр · AP>0 quick-фильтр (**чекбокс рендерится и параметр применяется только при canP**) · сортировка колонок кликом по заголовку (▲/▼, toggle asc/desc; финансовые ключи canP-only) · **Summary by month** · **Summary by partner** · G7-бейдж «Includes child offices: …» (office выбран, mode≠parent, есть дети) · колонка **End** (display-only, `reservation.end_date` — уже был в запросе) · «Reset filters» · подпись «N of M reservations (filtered)».

**Архитектура:** новый чистый модуль `lib/reports/grouping.ts` (без БД, без импортов расчётных модулей): `applyReportFilters` / `sortReportRows` (возвращает новый массив; запрещённый ключ → исходный порядок) / `groupByMonth` / `groupByPartner`. Все суммы групп — простое сложение **уже посчитанных** страницей r.revenue/cost/commission/profit/ar/ap; margin группы = та же формула-выражение, что в существующей by-office ячейке (`revenue>0 ? Math.round(profit/revenue*1000)/10 : 0`). Для non-canP группы содержат **только** {key,count,revenue,ar} (финансовые поля не сериализуются — проверено тестом на точный key-set). `page.tsx`: `visible = sort(filter(rows))`; экранные итоги/сводки/by-office — от `visible`; **CSV-пейлоады (оба) по-прежнему строятся от НЕфильтрованных `rows`/`T`/`byOffice` — байты экспорта не меняются (экспорт = D1.3)**.

## 2. Регресс-гейт

`npm test` ✅ **467/467** (456 прежних + 11 новых grouping-тестов: Σгрупп≡Total по каждому полю, non-canP key-set, AP-фильтр canP-only, иммутабельность, fallback финансовой сортировки, месяцы YYYY-MM хронологически, «—»-партнёр, margin-конвенция, End сортируем, нет «pax») · `npm run build` ✅ · `npm run lint` ✅ 0 errors / 39 прежних warnings · guard-diff: `pl.ts, balance.ts, lines.ts, optionals.ts, pricing/**, rates/**, config.ts, exportCsv.ts, ReportExportButton.tsx, supabase/migrations/**, package*.json` — **ноль изменений**.

## 3. Baseline equality (обязательный инвариант D1.1 §4) — байт-в-байт ✅

`/reports?from=2026-01-01&to=2026-12-31`, без новых фильтров:
**admin:** rows **7** · Totals **Revenue 75,361 / Cost 9,019 / Op.income 351 / Profit 66,693 / Margin 88.5% / AR 6,600 / AP 8,430** · by-office **AZ 5·75,361·7,019·68,693·91.2% | GE 1·0·1,000·−1,000·0% | AM 1·0·1,000·−1,000·0%** — все значения идентичны эталону D1.1. Колонок теперь 13 (было 12): добавлен только End.
**regular AZ:** rows **5** · **Revenue 75,361 / AR 6,600** · баннер показан · by-office блока нет · 8 колонок (7 + End) · финансовых колонок нет.

## 4. Браузерная QA (staging, admin cookies + test-regular-audit@…)

**Admin:** `status=confirmed` → 4 of 7, Total (filtered) 11,600/7,353/351/4,598/39.6%/6,600/6,765 (ручная сверка: сумма видимых строк ✓); мультистатус `confirmed+in_operation` → те же 4 ✓; `ar=1` → 1 строка (AUDIT-VISUAL-001) ✓; `ap=1` → 5 строк, Total 38,478/9,019/…/8,430 ✓; `sort=revenue&dir=desc` → заголовок «Revenue ▼», порядок 26,878→18,441→18,441→11,600→0×3 ✓, Totals = baseline ✓; сводки month/partner пересчитываются под фильтры, Σгрупп ≡ Total (filtered) ✓; by-office display тоже отражает фильтры (CSV не зависит) ✓.
**G7-бейдж:** `office=GE&mode=combined` → «Includes child offices: AM» ✓; `mode=parent` → бейджа нет ✓.
**Regular AZ:** AP-чекбокса нет ✓; `ap=1` в URL молча игнорируется (5 строк, «filtered» нет) ✓; `sort=profit` игнорируется (порядок и заголовки без изменений) ✓; `ar=1` работает (1 строка) ✓; сводки — только Month/Partner·Reservations·Revenue·AR ✓; GE/AM строки невидимы (RLS intact) ✓.
**CSV-неизменность:** при `ar=1` (в таблице 1 строка) в серверном payload страницы по-прежнему присутствуют коды всех 7 броней (GE-001, R-260702-ADF0 и т.д.) — оба CSV построены из нефильтрованных строк ✓. exportCsv.ts не редактировался (type-only проблем не возникло — STOP-and-ask не потребовался).

## 5. Наблюдения (не дефекты)

(a) Отображаемые суммы групп могут расходиться с Total на ±1 USD (например AP: 1,666+3,000+3,765=8,431 при Total 8,430) — это независимое `Math.round` каждой ячейки, та же конвенция, что у существующих by-office строк; **точное числовое равенство Σгрупп≡Total доказано unit-тестами до округления**. (b) Для non-canP «первой таблицей» страницы теперь является Summary by month — baseline-скрипт p1d11_baseline.js это поле интерпретирует иначе (management-таблица осталась последней, его основные проверки валидны). (c) `sort=…` помечает отчёт как «filtered» в подписи (7 of 7) — косметика.

## 6. Изменённые/новые файлы

Modified (tracked): `karven-app/src/app/reports/page.tsx` (+137/−21). New (untracked): `karven-app/src/lib/reports/grouping.ts`, `karven-app/src/lib/reports/grouping.test.ts`, этот отчёт. QA-скрипты (`d12_qa.js`, `d12_qa2.js`, выводы) — в gitignored `prototype_audit/_capture/`. Секретов в изменениях нет (сканирован diff: eyJ/sb_/token/password/… — чисто).

## 7. Acceptance checklist

- [x] Все пункты замороженного скоупа D1.2 реализованы; Pax не добавлен; deferred-список не тронут
- [x] Baseline totals/rows/by-office байт-в-байт при отсутствии новых фильтров (canP и non-canP)
- [x] Σгрупп ≡ Total (unit-тесты, все поля + count); группировки только по готовым значениям, ноль SQL-агрегаций
- [x] Role-safety: AP-фильтр/финансовые сортировки/финансовые поля сводок недоступны и не сериализуются для non-canP
- [x] exportCsv.ts и оба CSV-потока не изменены (guard-diff + payload-проба)
- [x] 467/467 · build · lint (0 err) · guard list нетронут · миграций/RLS/данных нет
- [x] Nothing committed; D1.3 не начат

**HARD STOP.** Ничего не закоммичено. Не деплою. D1.3 не начинаю. Жду ревью владельца/аудитора.
