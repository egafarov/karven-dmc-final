# P1-D1.3.1 — Reports export behavior: SPEC FREEZE

**Date:** 3 July 2026 · Branch `p0-implementation` @ `bfdaf85` · **Docs-only: код/тесты/миграции/RLS/данные не менялись.**
**PERMANENT HARD RULE:** расчётная логика не меняется ни в одном срезе D1.3. Все CSV-варианты сериализуют **уже посчитанные** страницей `rows` / `visible` / `T` / `Tv` / `byOffice` / `GroupSummary`. Деньги не пересчитываются, source-таблицы для итогов не запрашиваются, агрегация в SQL не переносится, формулы и FX не меняются. Любой конфликт → STOP-and-warn.

## 1. Export behavior (заморожено по решениям D1.3-Q1…Q8, 3 July 2026)

**Q1 = C.** Main CSV существует в двух явных режимах:
**«Export all rows»** — существующая кнопка/пейлоад без изменений: полный экспорт за период (по `from`/`to`/office/entity), **игнорирует активные UI-фильтры и сортировку**; строится из нефильтрованных `rows`/`T`/`tMargin`, как сейчас; обязан оставаться **байт-совместимым** с текущим main CSV (единственно допустимое отличие — переименование label кнопки на экране; сам файл — байт-в-байт).
**«Export filtered rows»** — новая кнопка (D1.3.2): появляется **только при активных фильтрах** (`filtersActive`); экспортирует ровно видимые строки `visible` в текущем порядке сортировки; Total-строка = экранные `Tv`/`tvMargin` («Total (filtered)» экрана); имя файла содержит `_filtered`. При отсутствии активных фильтров кнопка не рендерится и payload не строится.
Молчаливая замена main CSV на фильтрованный — **запрещена**.
**By-office CSV** — без изменений: canP-only, строится из нефильтрованных rows, кнопка при `canP && byOffice.length > 1`.
**By-month CSV и by-partner CSV** — одобрены (Q2/Q3), реализация в D1.3.3; сериализуют готовые `GroupSummary[]` от **visible** (т.е. отражают активные фильтры, как экранные сводки).
**Отдельных AR>0 / AP>0 кнопок НЕТ** (Q4/Q5) — покрываются UI-фильтром + «Export filtered rows»; AP-фильтр остаётся строго canP-only (существующее поведение D1.2: non-canP `ap=1` молча игнорируется).
**Q6:** CSV-only; без .xlsx/exceljs/любых новых зависимостей. **Q7:** расчёты заморожены. **Q8:** без миграций/RLS; production deferred.

## 2. Filenames (конвенция для ревью владельца)

База (существующая, не меняется): `karven-report_{from}_{to}[_OFFICE].csv`; by-office (существующая): `karven-report-by-office_{from}_{to}[_OFFICE].csv`. Новые варианты — тот же паттерн `karven-report[-VARIANT]_{from}_{to}[_OFFICE][_filtered].csv`:

| Экспорт | Имя файла |
|---|---|
| All rows | `karven-report_{from}_{to}[_OFFICE].csv` — **без изменений** |
| Filtered rows | `karven-report_{from}_{to}[_OFFICE]_filtered.csv` |
| By-month (D1.3.3) | `karven-report-by-month_{from}_{to}[_OFFICE][_filtered].csv` |
| By-partner (D1.3.3) | `karven-report-by-partner_{from}_{to}[_OFFICE][_filtered].csv` |

`_filtered`-суффикс у сводных CSV — только когда активны фильтры (сводки строятся от visible). `[_OFFICE]` — код выбранного офиса, как сейчас. Реализация — расширение `reportCsvFilename()` (новые значения variant + флаг filtered); существующие 4 теста имён не редактируются.

## 3. Role/privacy rules (заморожено)

non-canP CSV (любой вариант) **никогда** не сериализует Cost / Op.income / Profit / Margin / AP — ни в заголовке, ни в строках, ни в Total (контракт P0-3: колонки отсутствуют, не пустые). Filtered-CSV для non-canP использует ту же 7-колоночную форму, что и all-rows. AP-выгрузка отдельно не существует; AP-фильтр canP-only, и даже при `ap=1` в URL non-canP filtered-CSV идентичен нефильтрованному по этому признаку (фильтр молча игнорируется до сериализации — существующая семантика `applyReportFilters`). By-office CSV остаётся canP-only. By-month/by-partner CSV обязаны иметь два варианта заголовка: canP `Month|Partner, Reservations, Revenue (USD), Cost (USD), Op.income (USD), Profit (USD), Margin %, AR (USD), AP (USD)`; non-canP `Month|Partner, Reservations, Revenue (USD), AR (USD)` — вход для non-canP это GroupSummary без финансовых ключей (гарантировано D1.2-тестом key-set ["ar","count","key","revenue"]), сериализатор дополнительно не читает gated-поля при canP=false. Утечки финансов в клиентский payload нет: все пейлоады строятся сервер-компонентом после `canP` со спред-стрипом (паттерн P0-3), payload-проба входит в QA D1.3.4.

## 4. Calculation freeze rules (заморожено)

Сериализаторы принимают только готовые структуры: `ExportRow[]`/`ExportTotals` (существующие), `visible`-строки + `Tv`/`tvMargin`, `GroupSummary[]`. Новые сериализаторы в `exportCsv.ts` — чистые функции без импортов из pricing/rates/FX/pl/balance/lines (тип `GroupSummary` импортируется из `lib/reports/grouping` — сам чистый, ноль импортов). Существующие функции `serializeReportCsv`/`serializeByOfficeCsv`/`csvField` **не редактируются**. page.tsx не меняет использование разрешённых расчётных импортов. Ни одной новой формулы: margin группы — готовое поле GroupSummary; money-ячейки — существующий `Math.round`. **Регрессионный гейт:** all-rows CSV и экранные итоги `/reports?from=2026-01-01&to=2026-12-31` без фильтров = D1.1 baseline байт-в-байт (admin: 7 строк, 75,361/9,019/351/66,693/88.5%/6,600/8,430; regular AZ: 5 строк, 75,361/6,600).

## 5. Future slice plan (заморожен порядок)

**D1.3.2** — main CSV: кнопка «Export filtered rows» (+ label существующей → «Export all rows»), payload из visible/Tv, filename `_filtered`; файлы: page.tsx, exportCsv.ts (только `reportCsvFilename`-расширение, если потребуется), exportCsv.test.ts (дополнение). **D1.3.3** — by-month + by-partner CSV: новые чистые сериализаторы + кнопки у сводных таблиц + canP/non-canP заголовки; файлы: exportCsv.ts (аддитивно), page.tsx, тесты. **D1.3.4** — сквозная QA: role/privacy/browser, байт-сравнение all-rows CSV с до-D1.3 файлом, payload-пробы, отчёт. Каждый срез — отдельный ордер, отдельное одобрение, отдельный commit-order. ReportExportButton.tsx предположительно не меняется (компонент универсален).

## 6. Acceptance gates (для будущей имплементации D1.3.2–D1.3.4)

- [ ] All-rows CSV байт-в-байт равен до-D1.3 файлу на том же периоде/данных (D1.1 baseline)
- [ ] Filtered CSV ≡ видимым строкам (состав, порядок, значения) + Total ≡ экранному Total (filtered); кнопка отсутствует без активных фильтров
- [ ] By-month/by-partner CSV: Σ строк ≡ соответствующим экранным итогам **до display-округления** (unit-тест на числах)
- [ ] non-canP: ни одного gated-заголовка/значения ни в одном скачанном файле; AP-семантика canP-only не ослаблена
- [ ] BOM + RFC 4180 + CRLF + formula-injection защита во всех новых сериализаторах
- [ ] Существующие exportCsv/grouping-тесты не отредактированы и зелёные; tests/build/lint green
- [ ] Ноль миграций / RLS-изменений / новых зависимостей / staging-записей / production
- [ ] Guard-list D1.1 §9 нетронут, кроме разрешённых: page.tsx, exportCsv.ts (аддитивная сериализация), тесты

## 7. STOP-and-ask

Останов и вопрос владельцу, если реализация потребует: изменить существующие сериализаторы/заголовки/Total-семантику all-rows CSV; пересчитать любое значение; запросить source-таблицы; новую зависимость; изменить AP/canP-семантику; изменить D1.1 baseline; тронуть ReportExportButton сверх косметики label-пропа.

*D1.3.1 spec frozen. Nothing implemented. Awaiting owner/auditor review.*
