# P1-D1.3.2 — Main CSV: Export all rows + Export filtered rows: Verification Report

**Date:** 3 July 2026 · Branch `p0-implementation`, начат с `4dd3c69` · **Result:** ✅ **PASS**
**Scope discipline:** CSV-сериализация/подводка payload only · by-month/by-partner CSV НЕ реализованы (пин-тест) · отдельных AR/AP-кнопок нет · Excel/зависимостей нет · **migration: No · RLS change: No · staging writes: No (браузер read-only) · production touched: No · dependency added: No · calculation logic touched: No** · ничего не закоммичено · D1.3.3/D1.3.4/E-G не начаты.

## 1. Owner decisions applied (D1.3-Q1…Q8 / ордер D1.3.2)

Q1=C: существующая кнопка → «Export all rows» (payload не изменён: нефильтрованные `rows`/`T`/`tMargin`, прежнее имя файла, игнорирует фильтры и сортировку); новая «Export filtered rows» — только при активных фильтрах, строки `visible` в экранном порядке, итоги `Tv`/`tvMargin`, имя с `_filtered`; без активных фильтров кнопка не рендерится и payload не строится. Сортировка сама по себе — НЕ фильтр (#3). Активные фильтры: status/partner/AR>0/AP>0-при-canP; `ap=1` у non-canP игнорируется и filtered-экспорт НЕ включает (#4). By-office CSV не изменён, canP-only (#6). Q2/Q3 отложены в D1.3.3 (#7), Q6/Q7/Q8 соблюдены.

## 2. Implementation summary (файлы: page.tsx, exportCsv.ts, exportCsv.test.ts)

`exportCsv.ts` — **аддитивно**: `reportCsvFilename` получил опц. 5-й параметр `filtered` (все прежние вызовы дают байт-идентичные имена; прежние тесты имён не тронуты); новый чистый предикат `isFilteredExportActive` (status/partner/AR + AP&&canP; сортировка сознательно не входит). `serializeReportCsv`/`serializeByOfficeCsv`/`csvField` — **не редактировались** (в диффе только контекст-строка ханка). `page.tsx`: маппер `toExportRow` (тот же спред-стрип P0-3) переиспользован для обоих payload'ов; `filteredReportCsv = exportFiltersActive ? serializeReportCsv(visible.map(toExportRow), {Tv…, margin: tvMargin}, canP) : null`; label «Export CSV ↓»→«Export all rows ↓»; вторая кнопка при `filteredReportCsv`. `ReportExportButton.tsx` — **не тронут** (универсален, STOP-and-ask не потребовался). `grouping.ts` — не тронут. Деньги нигде не пересчитываются — только уже посчитанные rows/visible/T/Tv/tMargin/tvMargin.

## 3. All-rows CSV unchanged — доказательства

(a) Код: payload-цепочка exportRows/exportTotals/serializeReportCsv без изменений; unit-тест «Total row echoes passed-in totals» и все 17 прежних P0-3 тестов не редактировались и зелёные. (b) Браузер (admin, живая сессия): fetch-сравнение RSC-payload all-rows CSV страницы **без фильтров** и страницы **с `status=confirmed`** → **байт-идентичны** (`===` true); содержимое = 7 строк + `Total,,,,,75361,9019,351,66693,88.5,6600,8430` — ровно D1.1 baseline. (c) Скачанный админом файл сохранил прежнее имя `karven-report_2026-01-01_2026-12-31.csv`, 12 колонок, BOM. (d) Regular: скачанный all-rows — прежнее имя, 7 колонок, 5 строк, `Total,,,,,75361,6600`.

## 4. Filtered CSV — доказательства

Admin `status=confirmed`: filtered-payload = ровно 4 видимые строки (GE-001, AM-001, AZ-001, AUDIT-VISUAL-001) в экранном порядке, Total `11600,7353,351,4598,39.6,6600,6765` ≡ экранному «Total (filtered)» (сверено с DOM в той же сессии). Regular `ar=1`: скачан `karven-report_2026-01-01_2026-12-31_filtered.csv` — 1 строка (AUDIT-VISUAL-001), `Total,,,,,11600,6600`, BOM ✓. На странице без фильтров filtered-payload отсутствует в HTML вовсе (1 CSV-payload против 2 — проверено fetch'ем).

## 5. Role/privacy — доказательства

Regular: оба файла (all и filtered) — ровно 7 колонок `Code,Office,Partner,Start,Status,Revenue (USD),AR (USD)`; gated-заголовков/значений нет нигде (скачанные байты). `ap=1` у regular: фильтр игнорируется, filtered-кнопки НЕТ (и с сортировкой `sort=start&ap=1` — тоже нет). Admin `ap=1`: filtered-кнопка есть. Unit: non-canP filtered payload «absent, not blank» + «gated values never read»; `isFilteredExportActive(apOnly&&!canP)=false`. By-office CSV: без изменений, canP-only.

## 6. Filename — доказательства

Прежние 4 теста имён не тронуты и зелёные; новые: `…_filtered.csv`, `…_AZ_filtered.csv`, `filtered:false/omitted` = прежние байты. Реальные скачивания подтвердили оба имени (см. §3d/§4).

## 7. Tests / build / lint

`npm test` ✅ **472/472** (467 прежних + 5 новых: filename-suffix, предикат гейта, filtered-echo без пересчёта, non-canP-стрип filtered, **пин «serializeByMonthCsv/serializeByPartnerCsv не существуют»**) · `npm run build` ✅ · `npm run lint` ✅ 0 errors / 39 прежних warnings. Прежние exportCsv/grouping-тесты не ослаблены (только аддитив).

## 8. Browser QA (staging, read-only; ноль записей)

**Admin** (через живую admin-сессию в Chrome владельца — сохранённый `cookies.json` истёк, см. §10): без фильтров — только «Export all rows» ✓; `status=confirmed` — обе кнопки ✓, payload-проверки §3b/§4 ✓, экранный Total (filtered) 11,600/7,353/351/4,598/39.6%/6,600/6,765 ✓; `ap=1` — filtered есть ✓; `sort=revenue&dir=desc` (без фильтров) — filtered ОТСУТСТВУЕТ, сортировка активна (Revenue ▼) ✓. **Regular AZ** (`test-regular-audit@…`, headless): R0 только all ✓ + скачивание ✓; `ar=1` — filtered появился, скачан, 1 строка ✓; `ap=1` — filtered отсутствует ✓; sort-only и `sort+ap=1` — filtered отсутствует ✓.

## 9. Guard paths summary

Zero diff (Windows-git авторитетно): ReportExportButton.tsx · grouping.ts(+test) · pl.ts/balance.ts/lines.ts/optionals.ts · pricing/** · rates/** · config.ts · reservations-/invoices-actions · supabase/migrations/** · package.json/lockfiles. Изменены ровно 3 разрешённых файла: `page.tsx` (+30) · `exportCsv.ts` (+22, аддитив) · `exportCsv.test.ts` (+51) — итого +95/−8.

## 10. Known limitations / observations

(a) **Admin `cookies.json` истёк** (refresh-токен ротирован прошлыми QA-запусками) — admin-браузер-QA выполнена через живую admin-сессию в Chrome владельца (read-only: навигация, чтение DOM/payload, 1 скачивание в Downloads владельца — файл `karven-report_2026-01-01_2026-12-31.csv` оставлен, не удалялся). Для будущих headless-admin-QA потребуется освежить cookies (receiver-flow) — по желанию владельца. (b) Chrome блокирует множественные авто-скачивания — контент filtered-CSV у admin проверен по серверному payload (эквивалентно байтам Blob). (c) Экранная подпись «7 of 7 (filtered)» при только-сортировке — прежняя D1.2-косметика, на экспорт не влияет (filtered-кнопки нет). (d) Sandbox-mount показывал устаревший снапшот диффа — все git-проверки перепроверены нативным Windows git.

## 11. Acceptance checklist

- [x] All-rows CSV: payload байт-идентичен при активных фильтрах и без них; прежнее имя; baseline D1.1 totals в файле
- [x] Filtered CSV: ровно visible-строки в экранном порядке; Total ≡ экранному Total (filtered); `_filtered` в имени; без фильтров не существует (ни кнопки, ни payload)
- [x] Сортировка сама по себе не активирует filtered-экспорт (admin+regular, браузер)
- [x] non-canP: 7 колонок в обоих файлах, gated-полей нет; `ap=1` игнорируется и не включает filtered
- [x] BOM/RFC4180/CRLF/formula-injection: прежние тесты + новые проверки зелёные
- [x] 472/472 · build · lint 0 errors · guard-diff пуст · пин «no by-month/by-partner»
- [x] Nothing committed · no migrations/RLS/staging-writes/production/dependencies

**Next slice:** D1.3.3 — by-month + by-partner CSV (по отдельной команде).

**HARD STOP.** Ничего не закоммичено. Не деплою. D1.3.3 не начинаю. Жду ревью владельца/аудитора.
