# P1-D1.3.1 — Export behavior spec freeze: Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — спека заморожена; docs-only.
**Scope discipline:** код не менялся (exportCsv.ts / ReportExportButton.tsx / page.tsx / grouping.ts — read-only инспекция) · экспорт не имплементирован · no migrations · no RLS changes · no staging writes (Supabase MCP и браузер не использовались) · production untouched · dependencies: No · **calculation logic touched: No** · nothing committed · D1.3.2+ not started.

## 1. Environment & git

Branch `p0-implementation` @ `bfdaf85` (tracked clean до и после). Регресс-гейт без изменений кода: `npm test` ✅ **467/467** (51 файл), `npm run build` ✅ Compiled successfully, `npm run lint` ✅ 0 errors / 39 прежних warnings. Созданные файлы (оба untracked): `P1_D1_3_1_EXPORT_BEHAVIOR_SPEC_FREEZE.md` + этот отчёт.

## 2. Owner decisions applied

D1.3-Q1…Q8 (3 July 2026) применены и заморожены в спеке §1: Q1=C (две явные кнопки; all-rows байт-совместим; filtered — только при активных фильтрах, `_filtered` в имени, Total = экранный filtered-Total; молчаливая замена запрещена); Q2/Q3 = by-month/by-partner одобрены на D1.3.3; Q4/Q5 = отдельных AR>0/AP>0 выгрузок нет, AP строго canP-only; Q6 = CSV-only без зависимостей; Q7 = calc freeze; Q8 = no migrations/RLS, production deferred.

## 3. Spec contents

§1 поведение экспортов (all/filtered/by-office/by-month/by-partner, запреты) · §2 конвенция имён файлов (таблица для ревью владельца: база не меняется; `_filtered`; `karven-report-by-month_…`; `karven-report-by-partner_…`) · §3 role/privacy (non-canP никогда не получает Cost/Op.income/Profit/Margin/AP; canP/non-canP заголовки сводных CSV зафиксированы дословно; by-office canP-only; вход non-canP — GroupSummary без финансовых ключей) · §4 calc-freeze правила (только готовые rows/visible/Tv/GroupSummary; новые сериализаторы без импортов из pricing/rates/FX/pl/balance/lines; существующие функции не редактируются; D1.1 baseline = регрессионный гейт) · §5 порядок срезов D1.3.2→D1.3.3→D1.3.4 · §6 acceptance-gates (8 пунктов) · §7 STOP-and-ask.

## 4. Read-only inspection notes

Подтверждено в коде: main CSV и by-office CSV строятся из нефильтрованных `rows`/`T`/`byOffice` (D1.2-состояние); сериализаторы чистые, Total-строка — эхо переданных итогов (тест «not recomputed from rows»); non-canP «absent, not blank» покрыт 17 существующими exportCsv-тестами; `reportCsvFilename` расширяем без правки существующих 4 тестов имён; ReportExportButton универсален (csv/filename/label props) — правка в D1.3.2/3 не ожидается; GroupSummary non-canP key-set ["ar","count","key","revenue"] закреплён grouping-тестом.

## 5. Acceptance checklist

- [x] Q1–Q8 дословно перенесены в спеку; будущие срезы и запреты зафиксированы
- [x] Конвенция имён файлов задокументирована для ревью владельца
- [x] Role/privacy и calc-freeze правила заморожены; STOP-and-ask записаны
- [x] 467/467 / build / lint зелёные; git tracked чист; ноль изменений кода/данных/политик/зависимостей
- [x] Nothing committed; D1.3.2/D1.3.3/D1.3.4 не начаты

**Next recommended slice:** D1.3.2 (Export all + Export filtered main CSV) — по отдельной команде владельца.

*D1.3.1 complete. Nothing committed. Awaiting owner/auditor review.*
