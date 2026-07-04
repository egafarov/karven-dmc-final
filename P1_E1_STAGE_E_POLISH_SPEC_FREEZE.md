# P1-E1 — Stage E polish: SPEC FREEZE

> **AMENDMENT NOTE (2026-07-04):** E4 standalone lint-cleanup was folded/deferred by `P1_E1_1_STAGE_E_POLISH_SPEC_AMENDMENT.md`. Use E1.1 as authoritative for E4/lint strategy (§C below is superseded; E2/E3/E5 behavior text remains valid, with the E5 lint gate amended by E1.1 §4).

**Date:** 3 July 2026 · Branch `p0-implementation` @ `b59e993` · **Docs-only: код/тесты/миграции/RLS/данные не менялись.**
**PERMANENT HARD RULE:** расчётная логика не меняется ни в одном E-слайсе. E2 — UI-валидация и дефолт формы (движок не видит alternates вообще — P0-1 дизайн); E3 — только операционный route-текст; E4 — no-op. Любой конфликт → STOP-and-ask. Решения E-Q1…Q8 (3 июля 2026) применены дословно: скоуп E1–E5; порядок с отдельными одобрениями/коммитами; миграции и RLS запрещены; calc-кандидаты исключены; production deferred; **guard=WARN**, **blank-default=да с placeholder**; все E-optional отложены.

## A. E2 — Quote options polish

### A1. Duplicate-alternate guard (WARN, не блокирует)

**Что считается дубликатом (по текущей модели `HotelAlt {hotelId?, hotelName}`):** в пределах ОДНОГО stay сравниваются lead-отель и все alternates попарно; (a) если у обеих сторон есть `hotelId` — дубликат ⇔ равенство id; (b) иначе — дубликат ⇔ равенство `hotelName` после trim + case-insensitive (та же нормализация, что `capName`). Пустые имена (незаполненная строка) в сравнении не участвуют. Проверяются пары: lead↔alt1, lead↔alt2, alt1↔alt2. Между разными stays дубликаты НЕ считаются (легитимно: один отель в двух городах-заездах не бывает, но в одном городе двумя stay-строками — решение оператора).
**Поведение:** инлайн-предупреждение под блоком options соответствующего stay (жёлтый/amber текст, тон существующего non-canP баннера): «Duplicate hotel option: “{name}” is listed more than once.» Показывается живьём при выборе/вводе и остаётся видимым; **сохранению, версии, генерации документа НЕ мешает**; в snapshot НЕ пишется; на pricing не влияет (alternates не прайсятся by design); схему snapshot НЕ меняет. Если реализация потребует поля в snapshot — **STOP-and-ask**.
**Реализация (замороженная форма):** чистый хелпер `findDuplicateOptions(stay: {hotelId?, hotelName, alts}) : string[]` в `lib/quote/hotelOptions.ts` (аддитивно; существующие функции не редактируются) + рендер предупреждения в `QuoteClient.tsx`. Старые квоты рендерятся без изменений (предупреждение — чистая функция текущих значений формы).

### A2. Blank default для новой alternate-строки

Сейчас (`QuoteClient.tsx`, кнопка «+ option»): новая строка предвыбирает `props.hotels[0]` (или `{hotelName:"Hotel"}` без каталога). **Замороженное новое поведение:** новая строка = `{ hotelName: "" }` — селект в положении «manual/—», текстовое поле пустое с **placeholder «Hotel name…»**. Гарантия невлияния: существующий `coerceAlts` уже отбрасывает записи с пустым `hotelName` при коэрции — незаполненная строка **не попадает** в snapshot/документ/конверсию без каких-либо новых веток кода (доказать unit-тестом). Старые сохранённые alts совместимы (структура не меняется). Схема/движок/экспорт — не трогаются.

### A3. E2 acceptance gates

Unit: `findDuplicateOptions` — id-дубликат, name-дубликат (case/trim), lead↔alt и alt↔alt, пустые строки игнорируются, нет-дубликата ⇒ []; blank-строка отбрасывается coerceAlts (существующий контракт — дополнительный пин-тест). Browser QA (staging read-only + reopen существующих фикстур): «+ option» даёт пустую строку с placeholder; выбор дубликата показывает warn; save при warn проходит; не-дубликат — без warn; старая квота (AUDIT-P01) открывается как прежде. Guard: pricing/**, rates/**, snapshot.ts-структура, engine, миграции, RLS, package — zero diff. Commit msg: `feat: add hotel option duplicate guard`.
**Файлы (allowed):** `karven-app/src/app/quote/QuoteClient.tsx`, `karven-app/src/lib/quote/hotelOptions.ts` (аддитивно), `hotelOptions.test.ts` (аддитивно). **Forbidden:** всё прочее, в т.ч. `lib/quote/snapshot.ts`, `lib/pricing/**`, quote/actions.ts.

## B. E3 — Route auto-derivation from stays

**Триггер (заморожен):** derivation из stays применяется ТОЛЬКО когда (1) manual override (`snapshot.route`) пуст И (2) существующий `routeFromProgram(program)` вернул пустую строку (т.е. титулы отсутствуют или все — голые «Day N»). Осмысленные титулы программы всегда выигрывают — текущее поведение не меняется.
**Правила derivation:** источник — `snapshot.stays` в их порядке (хронология заездов); для каждого stay город = город каталожного отеля по `hotelId` (lookup в вызывающем коде, где каталог доступен); manual-stay без города — **пропускается** (имена отелей в маршрут не попадают); consecutive-дубликаты городов схлопываются (case-insensitive, как в routeFromProgram); **non-consecutive повторы сохраняются** (возврат в город — реальный маршрут: Baku → Gabala → Baku); соединитель тот же ` → `; итог через `capText(…, 160)` (существующий кап route). Пустой результат (нет stays/городов) ⇒ прежний fallback (пустая строка, экранный прочерк). Мультиязычность: города как записаны в каталоге, без транслитерации.
**Форма реализации (заморожена):** новая чистая функция `routeFromStays(stays: {hotelId?}[], cityById: Record<string,string>): string` в `lib/reservation/header.ts` (аддитивно; `routeFromProgram` НЕ редактируется) + подключение фолбэком в точках, где страница/конверсия вычисляет route. Идемпотентность: чистая функция от входов; derived-значение НЕ записывается в snapshot автоматически (остаётся вычисляемым, как сейчас у routeFromProgram) — если обнаружится, что текущий код route ПЕРСИСТИТ, — **STOP-and-ask** перед любой записью.
**Не трогается:** money-поля брони, pl/balance/lines/optionals/pricing/rates, snapshot-запись конверсии сверх чтения stays, миграции, RLS.
**Acceptance:** unit-таблица — голые «Day N» ⇒ маршрут из городов stays; осмысленные титулы сохраняются; consecutive-дедуп; non-consecutive возврат сохранён; manual-stay без города пропущен; нет stays ⇒ ""; идемпотентность; override всегда приоритетен. QA: header фикстурной брони (read-only) + D1-baseline re-check. Commit msg: `feat: improve route derivation from stays`.
**Файлы (allowed):** `lib/reservation/header.ts` (аддитивно), `header.test.ts` (аддитивно), точки вызова route (reservations/[id]/page.tsx и/или конверсия — только подстановка фолбэка). **Forbidden:** всё money-/calc-, headerActions-запись сверх существующей семантики.

## C. E4 — Narrow lint no-op cleanup (whitelist)

**Разрешённый тип правок:** удаление неиспользуемых импортов/переменных, удаление stale `eslint-disable`-директив, type-only-очистка без изменения поведения. **Запрещено:** `<img>`→`next/image` (меняет рендер — все 28 img-warnings ОСТАЮТСЯ), любые поведенческие/layout-правки, изменения экспортов/тестовой семантики/eslint-конфига/package*, любые правки в pricing/rates/calc/report/export/migrations.

| Файл | Warning | Класс | Вердикт |
|---|---|---|---|
| dashboard/page.tsx:8 | 4× unused import (QUOTATION_LABEL, QuotationStatus, RESERVATION_LABEL, ReservationStatus) | import | **E4 — удалить** |
| optionals/OptionalsClient.tsx:7 | unused import `costPP` | import | **E4 — удалить** |
| quote/QuoteClient.tsx:7 | unused import `tripleNet` | import | **E4 — удалить** |
| reservations/ReservationsClient.tsx:61,69 | 2× stale eslint-disable directive | directive | **E4 — удалить строки директив** |
| users/UsersClient.tsx:16 | unused var `officeCode` | var | **E4 — удалить объявление**, если RHS без side-effect (визуально — чистый map; перепроверить при имплементации) |
| constructor/ConstructorClient.tsx:118 `_lid`; quotations/page.tsx:35 `_omit`; templates/page.tsx:22 `_omit` | intentional-omit деструктуризация | var | **Case-by-case:** правка допустима только если строго no-op (напр. переписать деструктуризацию без omit-переменной); если требует eslint-конфига или семантической правки — **deferred, НЕ E4** |
| 28× `<img>` (все файлы) | no-img-element | поведенческий | **Deferred — не трогаем** |

Итог E4: 39 warnings → целевое 31 (гарантированные 8) или 28 (если 3 omit-случая окажутся строго no-op). Гейт: 478 тестов без изменений; build; `git diff` показывает только удаления по whitelist; guard-diff пуст. Commit msg: `chore: remove unused imports and stale directives`.

## D. E5 — QA + E closure

Финальный прогон: npm test / build / lint (ожидание: 478+новые E2/E3 тесты; 0 errors; warnings = целевому §C); git guard-diff (pricing/rates/pl/balance/lines/optionals/exportCsv/grouping/snapshot/migrations/package — zero за всю E-серию); смоук: quote builder (options+warn+blank), reopen старой квоты, header/route брони; **D1-baseline re-check обязателен: admin 75,361 / 9,019 / 351 / 66,693 / 88.5% / 6,600 / 8,430 · regular 75,361 / 6,600, без gated-колонок** (после КАЖДОГО кодового слайса и в E5 финально); ноль staging-записей (read-only браузер + существующие фикстуры), production не тронут. Выход — closure-отчёт. Commit msg (housekeeping): `docs: add E polish closure report`.

## E. Forbidden / out of scope (вся E-серия)

CSV meta-row · undo/correction money-flows · FX granularity · global search · variance_reason-select · password reset · fixture tidy-up (отдельный мини-ордер) · bulk import · пагинация · production-apply пакета 0052–0058 · любые F/G items · любые миграции/RLS/зависимости.

## F. STOP-and-ask conditions

E2 требует изменения snapshot-схемы или pricing · E3 требует money/calc-изменений, миграции или ЗАПИСИ derived-route в snapshot · E4-правка меняет поведение/типы/конфиг · любой код-путь касается migrations/RLS/package* · требуется production-доступ · любой secret-like value · **D1-baseline изменился** (немедленный STOP всей серии).

*E1 spec frozen. Ничего не имплементировано. Ожидает owner/auditor ревью; следующий слайс — E2 по отдельной команде.*
