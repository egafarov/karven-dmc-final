# P1-D1.3.3 — By-month / by-partner CSV export: Verification Report

**Date:** 3 July 2026 · Branch `p0-implementation`, начат с `338e00e` · **Result:** ✅ **PASS**
**Scope discipline:** CSV-сериализация/подводка only · main all/filtered CSV (D1.3.2) не изменён · отдельных AR/AP-кнопок нет · Excel/зависимостей нет · **migration: No · RLS change: No · staging writes: No (браузер read-only) · production touched: No · dependency added: No · calculation logic touched: No** · ничего не закоммичено · D1.3.4/E-G не начаты.

## 1. Owner decisions applied

(1)(2) by-month + by-partner CSV добавлены. (3) Оба сериализуют **существующие D1.2 GroupSummary** — те же объекты `byMonth`/`byPartner`, что рендерят экранные сводки (построены из `visible`). (4)(5) `_filtered` в имени ровно при активных фильтрах (`exportFiltersActive`; сортировка не в счёт, `ap=1` у non-canP не в счёт). (6)(7)(8) CSV-only, без xlsx, без зависимостей. (9) Отдельных AR/AP-кнопок нет (пин-тест). (10) Main all/filtered не тронут (регрессия §6). (11) By-office CSV не тронут, canP-only, имя прежнее.

## 2. Implementation summary (файлы: page.tsx +21, exportCsv.ts +44, exportCsv.test.ts +68)

`exportCsv.ts` — **аддитивно**: тип `GroupExportRow` (структурно = GroupSummary; finance-поля опциональны) и чистый `serializeReportGroupCsv(label: "Month"|"Partner", groups, canP)` — без БД/расчётных импортов; money = существующий `Math.round`, margin as-is; **без Total-строки** (зеркалит экранные сводки); BOM/RFC4180/CRLF/`csvField`-инъекционная защита — те же; при canP=false gated-поля не читаются, колонки отсутствуют. `reportCsvFilename`: variant-union расширен `"by-month"|"by-partner"` (стем `karven-report-${variant}` — для by-office даёт прежние байты). Существующие `serializeReportCsv`/`serializeByOfficeCsv`/`csvField` — **0 изменённых строк**. `page.tsx`: `byMonthCsv`/`byPartnerCsv` от готовых `byMonth`/`byPartner` + 2 кнопки «Export by month/partner ↓» с `_filtered`-флагом имени. `ReportExportButton.tsx`/`grouping.ts` — не тронуты (STOP-and-ask не потребовался).

## 3. By-month CSV — доказательства

**Admin (canP, живая Chrome-сессия):** заголовок точно `Month,Reservations,Revenue (USD),Cost (USD),Op.income (USD),Profit (USD),Margin %,AR (USD),AP (USD)`; без фильтров 3 группы `2026-07,3,63761,1666,0,62095,97.4,0,1666 · 2026-09,3,0,3000,0,-3000,0,0,3000 · 2026-11,1,11600,4353,351,7598,65.5,6600,3765` — точное эхо экранных сводок D1.2 (сравнено с DOM-захватом D1.2 QA); имя `karven-report-by-month_2026-01-01_2026-12-31.csv`; со `status=confirmed` — 2 группы (2026-09, 2026-11), имя `…_filtered.csv`. **Regular:** скачан файл, заголовок `Month,Reservations,Revenue (USD),AR (USD)`, 3 группы `63761/0/11600`, AR 6600, BOM ✓; `ar=1` → `…_filtered.csv`, 1 группа 2026-11.

## 4. By-partner CSV — доказательства

**Admin:** заголовок точно `Partner,Reservations,Revenue (USD),Cost (USD),Op.income (USD),Profit (USD),Margin %,AR (USD),AP (USD)`; 5 групп (AUDIT-P01/A3/P1C, WINGON, «—,3») = экрану; `status=confirmed` → 2 группы (WINGON, «—,3»), имя `…_filtered.csv`. **Regular:** скачан файл, 4 колонки, 5 групп (у regular «—,1» — GE/AM невидимы, RLS intact), BOM ✓.

## 5. Role/privacy — доказательства

Regular-файлы (скачанные байты): ровно 4 колонки, ни одного gated-заголовка/значения. Unit: non-canP заголовки точные для обоих label; «gated values never read» (canP-shaped группа при canP=false → cost/profit/margin/ap отсутствуют в выводе); вход non-canP — GroupSummary без finance-ключей (пин D1.2). `ap=1` у regular: игнорируется, имена групповых CSV БЕЗ `_filtered` (браузер-проверка R2), main filtered-кнопки нет (D1.3.2). Отдельных AR/AP-сериализаторов/xlsx нет — пин-тест обновлён (`serializeReportGroupCsv` существует; `serializeArCsv`/`serializeApCsv`/`serializeXlsx` и пр. — undefined). By-office — canP-only, без изменений.

## 6. Main CSV regression (D1.3.2 intact)

Без фильтров: 1 main-payload (766); с фильтром: 2 payload'а (766+444) — длина all-rows не изменилась (байт-идентичность доказана в D1.3.2 и длина стабильна после D1.3.3); Regular: «Export all rows» всегда, «Export filtered rows» только при `ar=1`-фильтре ✓; все 22 прежних main/filtered/by-office теста зелёные без правок (кроме заявленного обновления scope-пина D1.3.2, который фиксировал «сериализаторов ещё нет» — теперь фиксирует «доставлены + запрещённых нет»).

## 7. Filename — доказательства

Unit: `karven-report-by-month_…[.csv|_filtered.csv]`, `karven-report-by-partner_…_AZ_filtered.csv`, прежние main/by-office формы байт-неизменны; прежние 4+4 filename-теста не редактировались. Браузер: все 6 реальных имён (§3/§4) соответствуют замороженной конвенции D1.3.1 §2.

## 8. Tests / build / lint

`npm test` ✅ **478/478** (472 + 6 новых: canP-заголовок+эхо by-month, canP-заголовок by-partner, non-canP заголовки/absent-columns, never-read утечка, BOM/CRLF/инъекция, filename-варианты; + обновлён 1 scope-пин) · `npm run build` ✅ · `npm run lint` ✅ 0 errors / 39 прежних warnings.

## 9. Guard paths summary

Zero diff: ReportExportButton.tsx · grouping.ts(+test) · pl/balance/lines/optionals · pricing/** · rates/** · config.ts · reservations-/invoices-actions · migrations/** · package*. Изменены ровно 3 разрешённых файла (+124/−9).

## 10. Known limitations / observations

(a) Admin-QA — по-прежнему через живую Chrome-сессию владельца (headless-cookies истекли; read-only fetch/DOM, скачиваний в этот раз не было). (b) Групповые CSV не имеют Total-строки — как экранные сводки; Σгрупп≡Total доказана grouping-тестами до округления; ±1 USD display-округление принято владельцем в D1.2. (c) Кнопок в шапке стало 5-6 (all/filtered/by-office/by-month/by-partner/Print) — при необходимости компоновку можно улучшить отдельным UI-слайсом.

## 11. Acceptance checklist

- [x] By-month/by-partner CSV сериализуют готовые D1.2 GroupSummary; ноль пересчётов/SQL
- [x] canP/non-canP заголовки точно по замороженной спеке; gated-колонки отсутствуют, не пусты
- [x] `_filtered` ровно при активных фильтрах; sort-only и non-canP `ap=1` — обычные имена
- [x] Main all/filtered (D1.3.2) и by-office — без изменений (payload + тесты)
- [x] BOM/RFC4180/CRLF/formula-injection во всех новых потоках
- [x] 478/478 · build · lint 0 errors · guard-diff пуст · прежние тесты не ослаблены
- [x] Nothing committed · no migrations/RLS/staging-writes/production/dependencies

**Next slice:** D1.3.4 — финальная сквозная export-QA + закрытие D1.3 (или сразу закрытие D1, по решению владельца).

**HARD STOP.** Ничего не закоммичено. Не деплою. D1.3.4 не начинаю. Жду ревью владельца/аудитора.
