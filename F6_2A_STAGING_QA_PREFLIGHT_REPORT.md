# F6.2A — Staging QA preflight (READ-ONLY)

**Date:** 5 July 2026 · Branch `p0-implementation` @ `5976a2f` · **Read-only preflight. Live-QA НЕ выполнялся, staging-записей НЕТ, production НЕ тронут, push/deploy НЕТ, секреты НЕ печатались.**

## 1. Executive summary

**F6.2A result: READY с одним setup-пунктом** — staging полностью готов по схеме и персонам; harness готов по коду; единственная подготовка перед живым QA — включить `QA_HARNESS=on` в QA-окружении (сейчас флаг не установлен — осознанно, см. §8). Все проверки этой фазы — только чтение; каждый Supabase-вызов шёл строго на staging-ref (перекрёстно подтверждено перед вызовами).

## 2. Environment readiness

- Production ref: `urlwatjtibfloefdbizd` — в этой фазе НЕ использовался ни в одном вызове; остаётся целью только будущего X6.1.
- Staging ref: `gkdevhytpemrziqxzyeq` — подтверждён как единственная цель read-only проверок.
- `QA_HARNESS`: требование понято — server-side флаг, включается ТОЛЬКО в local/staging QA-окружении; в Vercel-production переменная не создаётся вовсе. Проверка имени строки в локальном `.env.local` (значения не читались): **строки `QA_HARNESS=` нет** → перед F6.2C её нужно добавить локально (одна строка, не коммитится).
- `.env`-файлы в git-индексе: только `.env.example` (шаблон, закоммичен исторически — ожидаемо); `.env.local` НЕ закоммичен. Секреты не читались и не печатались.

## 3. Harness readiness (из кода; всё закреплено тестами F6.1 — 748/748 PASS)

- `/qa/itinerary-collab` (индекс) и `/qa/itinerary-collab/[objectType]/[objectId]` существуют, в build зарегистрированы как dynamic.
- Production-блок (`PRODUCTION_REF`-проверка) выполняется **до** `createClient()`/любой загрузки данных → `notFound()` — пин harness.test §static.
- `QA_HARNESS=on` требуется server-side (`process.env.QA_HARNESS`); `NEXT_PUBLIC_QA_HARNESS` отсутствует — пин.
- Навигационных/menu-ссылок на harness нет нигде в src — пин (доступ только прямым URL).
- Service-role не используется — пин; auth — обычный RLS-сеанс с redirect на /login.
- Money-полей в harness-select'ах нет: contribution-select ограничен 13 операционными колонками (whitelist-пин + negative-пин на price/amount/…/snapshot).

## 4. Staging schema readiness (read-only, ref подтверждён)

- Миграция `0059_itinerary_contribution` в леджере: **да** ✅
- Таблица `itinerary_contribution`: **существует** ✅
- RPC `get_itinerary_readview`: **существует** ✅
- Политики новой таблицы: **ровно 4** ✅ (всего 105 — паритет с F3.1B/C)
- Contribution-строк: 0 (чисто); quotation 8 / reservation 8 — фикстурная база на месте
- Production-вызовов: **0** ✅

## 5. Persona readiness (read-only; пользователи НЕ создавались, роли НЕ менялись)

| QA-персона (F6.0 §4) | Staging-наличие | Статус |
|---|---|---|
| Admin | admin @ AZ — 1 | ✅ |
| Owner office sales | regular @ AZ — 2 | ✅ |
| Owner office operations | supervisor/master @ AZ — **нет** | ⚠ mapping: использовать master GE на GE-объекте (owner-семантика та же, F6.0 §4-сноска) либо второго regular AZ; создание нового пользователя НЕ требуется |
| Georgia participant | regular @ GE — 1 (+ finance/master/supervisor GE для субдерева) | ✅ |
| Armenia participant | regular @ AM — 2 | ✅ |
| Outsider office user | regular GE на чисто-AZ объекте без GE-вклада | ✅ (роль от сценария, не от нового пользователя) |
| Read-only / unauthorized | аноним + tenant-B regular — 1 | ✅ |

## 6. Test data readiness (создаст ТОЛЬКО F6.2B; сейчас ничего не создано)

1. **QA-F6 quotation** — новая квота AZ, title-префикс `QA-F6-` (sales-стадия).
2. **QA-F6 reservation** — новая бронь AZ, confirmed, title/code-префикс `QA-F6-`, с owner-днями itinerary_day 1–2 (для конфликт-кейса).
3. **Sales contribution fixture** — вклад GE на квоте (S1–S7 скрипта).
4. **Final contribution fixture** — вклад AM на брони.
5. **Conflict fixture** — вклад GE на брони с dayNo=2 (день занят owner-строкой) → S8.
6. **Archived fixture** — вторая мини-бронь `QA-F6-ARCH`, архивируется на шаге S10.
7. **Cleanup identifiers** — всё помечено префиксом `QA-F6-`; порядок очистки: contributions (через объекты) → itinerary_day → брони/квоты admin'ом; счётчики до/после — в отчёт F6.2D.

## 7. Future F6.2B/C/D split (рекомендация)

**F6.2B** — создание QA-данных §6 на staging (RED, только перечисленные объекты, отчёт со списком id). **F6.2C** — живой 7-персонный browser-QA по скрипту F6.0 §5 (S1–S13) с evidence §7; предварительно: `QA_HARNESS=on` локально + `npm run dev` против staging (или staging-деплой ветки — НЕ предлагается: push запрещён; локальный dev-сервер против staging-БД достаточен и безопаснее). **F6.2D** — cleanup + финальный evidence-отчёт.

## 8. Risks / blockers

- ⚠ `QA_HARNESS=on` не установлен локально — 1-строчный setup перед F6.2C (не блокер, плановый шаг; не коммитится).
- ⚠ Нет отдельного supervisor/master AZ — закрыто mapping'ом §5 (не блокер).
- Локальный harness требует dev-сервера против staging (env уже указывает на staging в `.env.local` — исторически рабочая схема всех QA-фаз).
- Cleanup-путь ясен (§6.7); неснимаемых условий не найдено. Missing 0059 / missing users — НЕ обнаружено. Небезопасных условий — нет.

## 9. Acceptance checklist

- [x] Read-only: ни одной записи в staging; production не тронут (0 вызовов)
- [x] Ни кода, ни тестов, ни миграций/RLS, ни routes/навигации
- [x] Секреты/куки/токены/connection-строки не печатались (проверялись только имена файлов/строк)
- [x] Ни push, ни deploy

*F6.2A preflight complete. HARD STOP — жду ревью и отдельный F6.2B-ордер (создание QA-данных).*
