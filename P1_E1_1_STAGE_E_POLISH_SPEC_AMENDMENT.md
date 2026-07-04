# P1-E1.1 — Stage E polish spec: AMENDMENT (fold standalone E4)

**Date:** 4 July 2026 · Branch `p0-implementation` @ `dcb7395` · **Docs-only.** Поправка к принятой спеке `P1_E1_STAGE_E_POLISH_SPEC_FREEZE.md` (коммит `507f612`). По E4/lint-стратегии авторитетен ЭТОТ документ.

## 1. Executive summary

Standalone-слайс **E4 (lint no-op cleanup) расформирован**. Причины: X3.1 §6 — полный цикл «ордер→спека→QA→отчёт→коммит» ради ~8 удалённых импортов несоразмерен ценности; X3.2 (принято владельцем) — следующий шаг после docs-коммитов именно E1.1-поправка до E2. Никакая будущая E2/E3/E5-команда НЕ должна запускать standalone lint-чистку — этот документ делает запрет явным.

## 2. Amended E sequence

**E1** (spec freeze, `507f612`) → **E1.1** (эта поправка) → **E2** quote options polish → **E3** route auto-derivation → **E4: FOLDED/DEFERRED — отдельного слайса имплементации НЕ существует** → **E5** QA + E closure. Каждый оставшийся слайс — по-прежнему отдельный ордер/одобрение/коммит.

## 3. Lint strategy (замороженная, заменяет E1 §C)

Standalone lint-слайс не запускается никогда в E-серии. Естественная чистка разрешена ТОЛЬКО внутри файлов, которые текущий одобренный слайс и так редактирует, и только строго no-op. Конкретно: **E2 МОЖЕТ попутно удалить unused-import `tripleNet` в `QuoteClient.tsx`** (единственный разрешённый lint-райдер — файл уже в allowed-списке E2; удалять только если импорт всё ещё не используется и правка — чистое удаление строки). Всё остальное из E1 §C-whitelist — **deferred/opportunistic**: dashboard/page.tsx (4 импорта), OptionalsClient `costPP`, ReservationsClient 2 stale-директивы, UsersClient `officeCode`, все 3 omit-случая — правятся только если будущий owner-одобренный слайс сам трогает эти файлы. `<img>`-warnings (28) — deferred без изменений; eslint-конфиг и package/зависимости не трогаются; рендер/layout/поведение не меняются. Оставшиеся warnings приняты как есть.

## 4. Impact on slices

**E2:** allowed/forbidden-списки файлов НЕ меняются; поведение НЕ меняется (duplicate-guard = **WARN**, blank-default = **да, placeholder «Hotel name…»**, без pricing/snapshot/schema-изменений); добавлен единственный опциональный райдер — tripleNet (§3). **E3:** правила derivation из E1 §B без изменений; никакой lint-чистки (в затрагиваемых E3-файлах известных warnings нет; если найдётся — только строго no-op в тех же файлах, иначе deferred). **E5:** закрывающая QA обязательна как была; **lint-гейт заменён**: `0 errors`; warnings ≤ текущего базового уровня (39), допускается только естественное снижение за счёт E2/E3; **ни одного НОВОГО warning от E2/E3**; никаких behavior-changing lint-фиксов. D1-baseline re-check остаётся обязательным без изменений (числа из E1 §D).

## 5. Out of scope (подтверждено)

Dashboard-чистка · OptionalsClient · ReservationsClient stale-директивы · UsersClient officeCode · omit-случаи (`_lid`, `_omit`×2) · все `<img>`-warnings · eslint-конфиг · package/lockfiles · любые изменения поведения/рендера.

## 6. STOP-and-ask

Любая lint-правка меняет поведение/типы · любая lint-правка касается файла вне текущего слайса · появляется путь к migrations/RLS/package/calculation · **изменился D1-baseline** (немедленный STOP серии).

*E1.1 amendment frozen. Ничего не имплементировано. Следующий слайс — E2 по отдельной команде.*
