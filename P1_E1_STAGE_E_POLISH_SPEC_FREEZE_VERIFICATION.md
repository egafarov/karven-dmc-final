# P1-E1 — Stage E polish spec freeze: Verification Report

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — спека заморожена; docs-only.
**Scope discipline:** код/тесты не менялись (quote builder, hotelOptions.ts, header.ts, lint-вывод — read-only инспекция) · E2–E5 не имплементированы · no migrations · no RLS changes · no staging writes (Supabase MCP и браузер не использовались) · production untouched · dependencies: No · **calculation logic touched: No** · nothing committed · F/G не начаты · production-apply не выполнялся.

## 1. Environment & git

Branch `p0-implementation` @ `b59e993` (tracked clean до и после). Регресс-гейт: `npm test` ✅ **478/478**, `npm run build` ✅, `npm run lint` ✅ 0 errors / 39 прежних warnings. Созданные файлы (оба untracked): `P1_E1_STAGE_E_POLISH_SPEC_FREEZE.md` + этот отчёт.

## 2. Owner decisions applied

E-Q1…Q8 применены дословно и процитированы в спеке: скоуп E1–E5; порядок с отдельными одобрениями/коммитами; миграции запрещены (E-Q3), RLS запрещены (E-Q4); calc/money-кандидаты исключены (E-Q5); production deferred, E на staging (E-Q6); **duplicate-guard = WARN** и **blank-default = да с placeholder** (E-Q7); все E-optional отложены, fixture tidy-up — отдельным мини-ордером (E-Q8).

## 3. Spec summary

**E2 (§A):** дубликат = равенство hotelId, иначе trim+case-insensitive hotelName; пары lead↔alt/alt↔alt в пределах stay; инлайн-amber-warn, не блокирует save/doc, в snapshot не пишется; blank-строка `{hotelName:""}` с placeholder «Hotel name…» — существующий `coerceAlts` уже гарантирует её невлияние на snapshot/doc (пин-тест). Форма: аддитивный чистый `findDuplicateOptions` в hotelOptions.ts + рендер в QuoteClient. **E3 (§B):** derivation из stays только при пустом override И пустом routeFromProgram; города по hotelId из каталога; manual без города пропускается; consecutive-дедуп; non-consecutive возвраты сохраняются; ` → `, cap 160; derived-route НЕ персистится (иначе STOP); аддитивный `routeFromStays` в header.ts. **E4 (§C):** whitelist-таблица из lint-вывода — 8 гарантированных no-op правок (4 dashboard-импорта, costPP, tripleNet, 2 stale-директивы, officeCode) + 3 case-by-case omit-переменных (deferred, если не строго no-op); все 28 `<img>` — deferred; конфиг/package не трогаются; цель 39→31 (или 28). **E5 (§D):** финальный гейт + обязательный D1-baseline re-check (значения зафиксированы в спеке) после каждого кодового слайса. §E out-of-scope и §F STOP-условия зафиксированы.

## 4. Read-only inspection notes

Подтверждено в коде: «+ option» (QuoteClient) сегодня предвыбирает `hotels[0]` — предмет A2; `coerceAlts` отбрасывает пустые имена — гарантия A2 без новых веток; alternates не участвуют в pricing by design (P0-1) — guard не имеет calc-поверхности; `routeFromProgram` возвращает "" для голых «Day N» — точный триггер E3; в snapshot stays города нет — derivation через каталог по hotelId (правило §B); lint-вывод: 39 warnings = 8 no-op + 3 omit-case + 28 img.

## 5. Guard paths summary

Инспектированные файлы не редактировались; git tracked clean, `git diff` пуст. Расчётные модули упоминались только как forbidden-списки спеки.

## 6. Remaining owner questions

Нет — все поведенческие выборы закрыты E-Q7/Q8; 3 omit-lint-случая решаются внутри E4-правила «только строго no-op, иначе deferred» без отдельного вопроса.

## 7. Acceptance checklist

- [x] Поведение E2/E3/E4/E5 заморожено (дубликат-семантика, blank-default, derivation-правила, whitelist, гейты, STOP)
- [x] Allowed/forbidden файлы на каждый слайс; commit-messages предложены
- [x] Out-of-scope и STOP-and-ask зафиксированы; D1-baseline закреплён числами
- [x] 478/478 / build / lint зелёные; ноль изменений кода/данных/политик/зависимостей
- [x] Nothing committed; E2–E5 не начаты

**Next recommended slice:** E2 — quote options polish (по отдельной команде владельца).

*E1 complete. Nothing committed. Awaiting owner/auditor review.*
