# P1-D1.3.4 — Final export QA + D1 closure report

**Date:** 3 July 2026 · Branch `p0-implementation` @ `1e5709b` (tracked clean до и после) · **Result:** ✅ **PASS — рекомендую закрыть D1 целиком.**
**Scope discipline:** QA/report only · код/тесты/экспорт не редактировались · **no migrations · no RLS changes · no staging writes (браузер read-only) · production touched: No · dependencies added: No · calculation logic touched: No** · ничего не закоммичено · E/F/G не начаты.

## 1. Completed D1 map

| Срез | Коммит | Содержание |
|---|---|---|
| D1.1 | `54002a5` | Spec freeze + baseline snapshot (totals/columns/CSV, guard-list, STOP-and-ask) |
| D1.2 | `bfdaf85` | UI: status/partner/AR/AP-фильтры, сортировка, by-month/by-partner сводки, G7-бейдж, End | 
| D1.3.1 | `4dd3c69` | Export behavior spec freeze (Q1=C, имена, privacy, calc-freeze) |
| D1.3.2 | `338e00e` | Main CSV: Export all rows (байт-совместим) + Export filtered rows |
| D1.3.3 | `1e5709b` | By-month + by-partner CSV из готовых GroupSummary |
| D1.3.4 | этот отчёт | Финальная сквозная QA + закрытие |

## 2. Regression gate

`npm test` ✅ **478/478** (51 файл) · `npm run build` ✅ Compiled successfully · `npm run lint` ✅ 0 errors / 39 прежних warnings. Git: tracked clean, `git diff` пуст — ноль изменений кода в этом срезе. Guard-пути (pl/balance/lines/optionals, pricing/**, rates/**, FX/config, money-actions, migrations/**, RLS, package*) — рабочее дерево идентично HEAD, т.е. zero diff по построению.

## 3. Admin export QA (staging read-only; живая Chrome-сессия владельца — headless-cookies истекли, принятый путь)

**A1 без фильтров:** кнопки all/by-month/by-partner/by-office присутствуют, filtered отсутствует; **1** main-payload; all-Total в CSV = **`Total,,,,,75361,9019,351,66693,88.5,6600,8430`** — D1.1 baseline точно (rows 7 — подтверждено DOM: 7 строк, 13 колонок); имена без `_filtered`. **A2 `status=confirmed`:** all-payload НЕИЗМЕНЕН (тот же Total, длина 766 — байт-идентичность доказана fetch-сравнением в D1.3.2 и стабильна); filtered-payload появился: Total `11600,7353,351,4598,39.6,6600,6765` ≡ экранному «Total (filtered)»; имена: main `_filtered`, by-month/by-partner `_filtered`, by-office без (строится от периода). **A3 `ap=1` (canP):** filtered активен, Total `38478,9019,351,29810,77.5,6600,8430` ≡ D1.2-данным. **A4 sort-only:** 1 payload, filtered отсутствует, групповые имена без `_filtered`, all-Total = baseline. Групповые canP-CSV (9 колонок, группы ≡ экранным сводкам) подтверждены в D1.3.3 QA на том же HEAD-коде.

## 4. Regular AZ export QA (headless + реальные скачивания)

**R1 без фильтров:** кнопки all/by-month/by-partner; filtered НЕТ; by-office НЕТ; AP-чекбокса НЕТ; скачанный main CSV: заголовок ровно `Code,Office,Partner,Start,Status,Revenue (USD),AR (USD)`, 5 строк, `Total,,,,,75361,6600`, BOM ✓; **`gatedInHtml: []` — ни один финансовый заголовок вообще не сериализован в HTML страницы**. **R2 `ar=1`:** filtered появился; скачан `…_filtered.csv`: 1 строка, `Total,,,,,11600,6600`; групповые имена `_filtered`. **R3 `ap=1`:** полностью игнорируется — filtered-кнопки нет, все имена без `_filtered`, gated-полей нет. **R4 sort-only:** filtered отсутствует, имена без `_filtered`. **RLS:** во всех сценариях в таблице только офис AZ (GE/AM невидимы). Групповые non-canP CSV (4 колонки Month/Partner·Reservations·Revenue·AR) скачаны и проверены в D1.3.3 на том же HEAD.

## 5. QA invariants — все подтверждены

Main all CSV = D1.1 baseline и не зависит от фильтров ✓ · filtered CSV ≡ видимым строкам + экранному filtered-Total, существует только при активных фильтрах ✓ · by-month/by-partner CSV ≡ экранным сводкам, `_filtered` ровно при фильтрах ✓ · non-canP никогда не получает Cost/Op.income/Profit/Margin/AP (скачанные байты + пустой gatedInHtml + unit-тесты «absent, not blank»/«never read») ✓ · AP строго canP-only ✓ · отдельных AR/AP-кнопок нет, Excel/xlsx/зависимостей нет (пин-тесты) ✓ · BOM/RFC4180/CRLF/formula-injection покрыты тестами ✓ · production не тронут ✓.

## 6. Known limitations

(a) Admin headless-cookies истекли — admin-QA через живую Chrome-сессию владельца (read-only); для будущих headless-admin-прогонов освежить `cookies.json` (receiver-flow) по удобству владельца. (b) Групповые CSV без Total-строки — зеркалят экран; Σгрупп≡Total доказана unit-тестами до округления; ±1 USD display-округление принято. (c) Косметика «7 of 7 (filtered)» при sort-only — принята как не-блокер.

## 7. Residuals / backlog (owner-gated, не начаты)

Pax-колонка (D1-Q4b: source-of-truth) · AR/AP aging · supplier/AP grouping · period comparison · Excel/.xlsx (отложен, зависимостей нет) · компоновка кнопок шапки отчёта (UI-polish) · quick-period ссылки и печатная шапка (из D1.1 §5, не заказывались в D1.2/D1.3) · B2.4 audit_log scoping, B2.5, guide_cash+0037, invoice-UPDATE redesign, production-пакет миграций 0052–0058 — прежний бэклог без изменений.

## 8. Final recommendation

**D1 закрыть целиком.** Все заказанные срезы доставлены и закоммичены (5 коммитов), сквозная QA — PASS, baseline-инвариант держится от D1.1 до финала, приватность non-canP доказана на уровне байтов и HTML-payload, расчётная логика не тронута ни в одном срезе. Следующий батч — по выбору владельца (E/F/G серии или бэклог §7).

## 9. Acceptance checklist

- [x] Regression gate: 478/478 · build · lint 0 errors · tracked clean · zero diff
- [x] Admin QA: 4 сценария PASS, baseline равенство в payload-байтах
- [x] Regular QA: 4 сценария PASS, скачанные файлы чисты от gated-полей, RLS intact
- [x] Все QA-инварианты §5 подтверждены
- [x] Ноль изменений кода/миграций/RLS/данных/зависимостей; production не тронут
- [x] Nothing committed; E/F/G не начаты

**HARD STOP.** Ничего не закоммичено. Не деплою. E/F/G не начинаю. Жду ревью владельца/аудитора.
