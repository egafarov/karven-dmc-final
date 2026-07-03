# P1-D1.1 — Financial reports spec freeze: Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — spec заморожена, baseline снят; docs-only.
**Scope discipline:** no app/report/export/test code changed · no migrations · no RLS changes · no staging writes (Supabase MCP не использовался; браузер — read-only просмотр /reports) · production touched: **No** · dependencies: **No** · **calculation logic touched: No** (расчётные модули открывались только на чтение) · nothing committed · D1.2/D1.3/E-G not started.

## 1. Environment & git

Branch `p0-implementation` @ `e632019` (tracked clean до и после — изменённых файлов нет). Регресс-гейт: `npm test` ✅ **456/456**, `npm run build` ✅, `npm run lint` ✅ 0 errors (39 прежних warnings). Созданные файлы (оба untracked): `P1_D1_1_FINANCIAL_REPORTS_SPEC_FREEZE.md` (спека) + этот отчёт; baseline-скрипт `p1d11_baseline.js` — в gitignored `_capture/`.

## 2. Owner decisions applied

D1-Q1…Q9 применены и заморожены в спеке §1: приоритет фильтры→by-month→by-partner→quick-фильтры (aging позже); порядок D1.1→D1.2→D1.3 раздельно; CSV-only без новых зависимостей; колонки подтверждены; группировки office/month/partner; supervisor/regular как сейчас; расчёты/миграции/production — без изменений.

## 3. Inventory & baseline summary

Инвентарь текущего /reports и CSV-поведения — спека §2–§3 (точные заголовки CSV процитированы из `exportCsv.ts`; role-safe стрип P0-3 подтверждён в коде: finance-поля не сериализуются для non-canP, by-office CSV строится только при canP). **Baseline (эталон для приёмки D1.2/D1.3), снят с живой staging-страницы за фикс-период 2026-01-01…2026-12-31:** admin — 12 колонок, 7 строк, Totals: Revenue 75,361 / Cost 9,019 / Op.income 351 / Profit 66,693 / Margin 88.5% / AR 6,600 / AP 8,430; by-office AZ·GE·AM (Σ ≡ Total); regular AZ — 7 колонок, 5 строк, Revenue 75,361 / AR 6,600, баннер показан, by-office отсутствует. Значения только наблюдались (страница сама их вычислила существующими helpers) — ничего не пересчитывалось.

## 4. Q4 candidates

End date — ✅ уже в данных страницы (войдёт в D1.2 display-only). Pax — **deferred, открыт вопрос D1-Q4b** (tier-pax из snapshot vs фактические travelers — выбор source-of-truth за владельцем).

## 5. Guard list

Зафиксирован в спеке §9: `pl.ts`, `balance.ts`, `lines.ts`, `optionals.ts`, pricing/**, rates/**, FX, 0038/counter, money-actions/RLS, migrations — неприкосновенны; разрешённые файлы будущих слайсов перечислены. STOP-and-ask правила — спека §10.

## 6. Acceptance checklist

- [x] Q1–Q9 заморожены; future-scope D1.2/D1.3 и deferred-список зафиксированы
- [x] Инвентарь + точные CSV-заголовки + role/privacy поведение задокументированы
- [x] Baseline totals/columns/rows сняты для canP и non-canP; инвариант приёмки описан
- [x] Guard-list + STOP-and-ask записаны
- [x] 456/456 / build / lint зелёные; git tracked чист; ноль изменений кода/данных/политик
- [x] Nothing committed; D1.2+ не начаты

**Next recommended slice:** D1.2 (UI: фильтры/сортировка/by-month/by-partner/quick-фильтры/G7-бейдж) — после вашего ответа на **D1-Q4b (Pax)** и отдельной команды.

*D1.1 complete. Nothing committed. Awaiting owner/auditor review.*
