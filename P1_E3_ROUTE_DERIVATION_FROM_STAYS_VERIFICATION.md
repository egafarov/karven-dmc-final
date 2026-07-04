# P1-E3 — Route auto-derivation from stays: Verification Report

**Date:** 4 July 2026 · Branch `p0-implementation`, начат с `2ddcb13` · **Result:** ✅ **PASS**
**Scope discipline:** операционный route/header-текст only · **no migrations · no RLS · no staging writes (QA read-only + 3 read-only SELECT для диагностики) · production touched: No · dependencies: No · calculation logic touched: No · money-поля/snapshot-схема не тронуты · derived-route НЕ персистится** · ничего не закоммичено · E5/F/G не начаты · standalone E4 не выполнялся.

## 1. Files changed (ровно 3 + этот отчёт)

`karven-app/src/lib/reservation/header.ts` (+23, аддитивно — только чистый `routeFromStays`; `routeFromProgram` не редактировался) · `karven-app/src/app/reservations/[id]/page.tsx` (+22/−1 — минимальная подводка на единственном route-call-site) · `header.test.ts` (+56, аддитивно — 8 новых тестов). Итого +98/−3.

## 2. Implementation summary

**Хелпер** `routeFromStays(stays, cityById)` — PURE, без БД/расчётных импортов: порядок stays; город по `hotelId` из переданной карты; manual/без-города — пропуск (имена отелей в маршрут не попадают); consecutive-дедуп case-insensitive; **non-consecutive возвраты сохраняются**; joiner ` → `; кап общим `capText(160)`; пусто ⇒ "". **Подводка** (единственный call-site `routeDerived` на странице брони — view-only значение P0-2-header, не персистится): `routeFromProgram(program)` первым (поведение не менялось); фолбэк срабатывает ТОЛЬКО при пустом programme-route И пустом manual-override; города подтягиваются **условным read-only SELECT** `supplier(id, city)` по hotelId'ам stays (выполняется только в fallback-ветке). Snapshot-схема, headerActions, конверсия — не тронуты; записи derived-route нет (STOP-условие не сработало).

## 3. Находка по ходу (исправлена внутри слайса)

Первая версия подводки запрашивала таблицу `hotel` — выяснено read-only диагностикой, что **каталог отелей живёт в `supplier`** (таблицы hotel в схеме нет; supplier.city заполнен: Wyndham→Baku, Macara→Sheki). Запрос заменён на `supplier` — после чего live-фолбэк заработал. Схема/данные не менялись.

## 4. Proofs

**Unit (8 новых):** derivation в порядке stays при голых «Day N» (триггер routeFromProgram()==="" закреплён) · осмысленный programme-route и override-приоритет нетронуты (routeFromProgram-контракты перепроверены) · consecutive-дедуп case-insensitive · возврат Baku → Gabala → Baku сохранён · manual/missing-id/missing-city пропущены (имена отелей не утекают) · пустые stays ⇒ "" · длинный маршрут ≤ 160 через общий capText · чистота/идемпотентность (входы не мутируются). Один тест-ассерт поправлен в ходе слайса (trim-после-slice нюанс capText) — правка только в ассертах нового теста.
**Браузер (regular, headless, read-only — ничего не сохранялось):** P0-2-вёрстка: route-инпут = override-value, placeholder = derived. **R-260702-4149** (программа «Day 1..4» — голая; stays = Macara Sheki + Wyndham Baku): placeholder = **«Sheki → Baku»** — E3-фолбэк живьём ✓. **AUDIT-VISUAL-001**: value = override «Baku → Gabala → Baku» (приоритет ✓), placeholder = programme-derived из осмысленных титулов (прежнее поведение ✓ — E3 не вмешивается при непустом programme-route). **AZ-001** (нет program/stays): прежний пример-placeholder ✓. Ошибок рендера нет ни на одной странице.
**Персистентность:** derived-значение — placeholder/props, в snapshot не пишется (код: ни одного нового write-пути; SELECT-only).

## 5. D1 baseline recheck

**Regular (живьём после E3):** экран `Total USD 75,361 / USD 6,600`, скачанный all-CSV `Total,,,,,75361,6600`, filtered `Total,,,,,11600,6600` — байт-в-байт ✓, gated-колонок нет. **Admin:** браузер-recheck недоступен (известное ограничение сессии/cookies, принято в E2) — компенсация: guard-diff по reports/exports/расчётам **пуст**, все report/export-тесты зелёные.

## 6. Tests / build / lint

`npm test` ✅ **495/495** (487 + 8) · `npm run build` ✅ (после supplier-фикса) · `npm run lint` ✅ 0 errors / **38 warnings** (без новых — E1.1-гейт соблюдён; unrelated lint-чистки не было; в E3-файлах warnings не появилось).

## 7. Guard paths summary

Zero diff: pl.ts · optionals.ts · pricing/** · rates/** · payment/** · invoice/** · lib/reports/** · app/reports/** · **весь lib/quote и app/quote (E2-файлы не тронуты)** · migrations/** · package*. Изменены только 3 файла §1.

## 8. E1.1 compliance

Standalone E4 не выполнялся · unrelated lint-чистки нет · новых warnings нет (38 = E2-уровень).

## 9. Known limitations

(a) Admin-браузер D1-recheck — прежнее принятое ограничение (компенсировано guard-diff+тестами). (b) Live-подтверждение конверсии quote→reservation с derivation не выполнялось (потребовало бы staging-записи) — «not browser-write verified»; покрыто: derivation происходит при рендере страницы брони от уже существующих snapshot-данных (что и проверено живьём на R-4149). (c) Условный SELECT supplier добавляет один read-only запрос только для броней без programme-route и override — на существующих страницах с маршрутом запрос не выполняется.

## 10. Acceptance checklist

- [x] Триггер ровно по спеке: только пустой override И пустой routeFromProgram; осмысленные титулы/override нетронуты (unit + live)
- [x] Правила derivation: порядок stays, города каталога, пропуск manual/без-города, consecutive-дедуп, non-consecutive возвраты, « → », cap 160, ""‑fallback
- [x] Ноль персистентности/схемы/money-полей; routeFromProgram не редактировался
- [x] 495/495 · build · lint 0 err/38 warn (без новых) · guard-diff пуст · D1 regular baseline байт-в-байт
- [x] Nothing committed · no migrations/RLS/staging-writes/production/deps · E5/F/G и standalone E4 не начаты

**Next recommended slice:** **E5 — QA + E closure** (по отдельной команде).

**HARD STOP.** Ничего не закоммичено. Не деплою. E5 не начинаю. Жду ревью владельца/аудитора.
