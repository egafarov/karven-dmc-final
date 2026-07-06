# P2.1A — Settings / Brand / Numbering preflight report

**Date:** 6 July 2026 · Risk tier: **GREEN · read-only** · Ни одного изменения кода/схемы/данных; Supabase не вызывался (инспекция только репозитория)

---

## 1. Executive summary

**Главный вывод: P2.1 НЕ требует новой миграции.** Хранилище `tenant_settings.config jsonb` создано миграцией **0052** и уже применено к production (в составе пакета X4.1); все Settings-менеджеры P1-A существуют в коде (FX, markup-тиры, child policy, нумерация, бренды со stamp'ами). Из решений владельца «из коробки» работают: FX ручной ввод + snapshot, валюты AZN/GEL/AMD/EUR, markup 10%, child policy-текст, ≥3 брендов с реквизитами, tour-code вручную. **Два gap'а: (1) инвойс-номер сейчас = per-tenant `INV-00001`, а не партнёрский `WGN-2706-03` — но триггер 0038 принимает номер, переданный приложением → партнёрская нумерация решается app-код-слайсом БЕЗ миграции (до Beta); (2) брендовый fallback-каскад «тихий» — GE-бронь без выбранного бренда молча получит дефолт (INTER SG, чужое юрлицо) → на Alpha дисциплина, до Beta валидационный слайс.**

## 2. Read-only safety confirmation

Инспектировались только файлы репозитория (миграции, src, тесты). Supabase не вызывался; production/staging не тронуты; migration-файлы не создавались; код/тесты/CI/RLS не менялись; push/PR/deploy не выполнялись; секреты/полные реквизиты не печатались.

## 3. Inspected files (основные)

`supabase/migrations/`: 0019/0021 (tenant_settings), **0026_brands.sql**, **0038_invoice_cancel_reissue.sql**, 0040, **0052_settings_production_config.sql**. `src/lib/settings/`: config.ts, numbering.ts, brand.ts. `src/lib/quote/`: headerMeta.ts, snapshot.ts. `src/lib/invoice/lines.ts`. `src/app/settings/`: actions.ts, FxDefaultsManager, CommercialDefaultsManager, QuoteDocDefaultsManager, NumberingManager, BrandsManager (+brandActions), BlackoutManager.

## 4. Findings by zone

**4.1 tenant_settings.** Колонка `config jsonb default '{}'` существует (0052) и **уже в production**. Парсер `parseTenantConfig` (tolerant, empty=сегодняшнее поведение): `fxDefaults` (валюта→units-per-USD, любые ISO-коды → AZN/GEL/AMD/EUR поддержаны), `quoteDefaults` (validityDays, leaders, **tiers с markup-% — это и есть markup-ладдер**), `documentDefaults` (childPolicy-текст, packageExcludes), `numbering` (паттерны reservation/quotation). UI-менеджеры для всех секций существуют. **Вердикт: works now via existing UI/schema. Миграция НЕ нужна.**

**4.2 Brand / юрлицо.** Таблица `brand` (0026): name, contact'ы, address, website, **bank_details**, invoice_notes, logo_url, + **stamp_url/show_stamp** (0052); N записей на tenant; `is_default` (уникальный один на tenant); RLS admin/master-write. Выбор в документах: **`reservation.brand_id` → `partner.default_brand_id` → tenant-default** (комментарий 0026 + brand.ts c DEFAULT_BRAND-фоллбэком). ≥3 брендов — поддержано ✓. **Gap'ы:** привязки бренда к офису/стране НЕТ; «GE без дефолта» как концепция НЕ существует (tenant-default один и глобальный); каскад тихий. **Вердикт: 3 бренда заводятся сейчас; принудительность выбора для GE и Tempel-only для AM — app-код-слайс позже.**

**4.3 invoice_counter.** 0038: счётчик **per-tenant** (`tenant_id pk, next_no`), формат `INV-00001`, без годового сброса ✓, без измерения «юрлицо» ✓, но и **без измерения «партнёр» ✗** — текущий стиль НЕ `WGN-2706-03` (это был прототип; реальное приложение выдаёт INV-NNNNN; политика D1 от 02.07 сознательно оставила инвойс-номер DB-сиквенсом). **Ключевая находка: триггер `set_invoice_number` присваивает номер ТОЛЬКО если `number` пуст** — приложение может передать свой номер, и триггер его уважит. → Партнёрская нумерация `WGN-DDMM-seq` реализуема **app-кодом без миграции** (генерация: prefix партнёра + дата + max(seq партнёра)+1; при одном пользователе на Alpha гонки нет; для Beta можно добавить per-partner counter отдельной миграцией, если понадобится строгая атомарность). **Вердикт: gap, закрывается app-слайсом до Beta; на Alpha — владельцу выбрать: жить с INV-NNNNN или сделать слайс до первого живого инвойса.**

**4.4 Quotation / tour-code.** P1-C: `snapshot.tourCode`, **cap 160 символов**, произвольный текст → `WG-2026AZGEAM-5NH-01` (20 симв.) помещается свободно ✓. Печатается на Sales Itinerary, при конверсии едет в snapshot брони ✓. Отдельно существует авто-`quoteNumber` по паттерну `Q-{YY}{MM}{DD}-{RAND4}` (без {SEQ} по дизайну D6/D8) — формат владельца им НЕ выразим (нет токенов партнёра/стран/ночей/sequence), но это и не нужно: tour-code вводится вручную. **Вердикт: works now (ручной ввод); автогенерация формата — app-слайс до Beta при желании.**

**4.5 Выбор бренда/реквизитов в документах.** Документы берут бренд по каскаду 4.2; при полном отсутствии — хардкод DEFAULT_BRAND (MICE&Travel). **Тихий fallback подтверждён** — это риск №1 для GE (инвойс с реквизитами INTER SG вместо MTI/TEMPEL). Бронь хранит выбранный бренд (`reservation.brand_id`) ✓ — механика выбора есть, обязательности нет. **Вердикт: gap на принудительность.**

**4.6 GE принудительный выбор.** Схема/UI не заставляют выбирать бренд. **Alpha-митигация:** (а) имена брендов с юрлицом и страной: «MICE&Travel — INTER SG (AZ)», «MICE&Travel — MTI (GE)», «TEMPEL TRAVEL CAUCASUS (GE/AM)»; (б) tenant-default = INTER SG (AZ) — для AZ-броней каскад корректен; (в) **правило: на любой брони с GE/AM-сегментом бренд выставляется вручную ДО генерации документов** (работаешь только ты — исполнимо); (г) partner.default_brand_id для «грузинских» партнёров НЕ задавать. **Beta-слайс:** валидация «офис→допустимые бренды» (маппинг в config + guard в doc-generation/UI; вероятно без миграции — конфиг+код).

**4.7 AM Tempel-only.** Валидации нет. Alpha — та же дисциплина (4.6); Beta — тот же валидационный слайс (AM → только TEMPEL).

**4.8 FX snapshot.** `snapshot.fx: FxTable` — курсы **фиксируются в снапшоте котировки** ✓; загруженный снапшот всегда выигрывает; `fxDefaults` из config префиллит только НОВЫЕ котировки (`fxForNewQuote`, USD=1 принудительно) ✓. Ручной ввод — FxDefaultsManager ✓. **Вердикт: works now, полное соответствие решению 2.8.**

## 5. P2.1 feasibility matrix

| Решение владельца | Статус | UI-путь | Миграция | App-код | Alpha-митигация | Beta-слайс |
|---|---|---|---|---|---|---|
| FX ручной + snapshot | ✅ работает | Settings→FX Defaults | нет | нет | — | автозагрузка CBAR/NBG (позже) |
| Валюты AZN/GEL/AMD/EUR | ✅ работает | там же (ISO-коды) | нет | нет | — | — |
| Markup 10% | ✅ работает | Settings→Commercial Defaults (tiers pct=10) | нет | нет | — | — |
| Child policy 10/20/11 (текст) | ✅ работает | Settings→Quote Doc Defaults | нет | нет | проверить в dry-run и расчётную часть | — |
| ≥3 брендов с реквизитами/печатями | ✅ работает | Settings→Brands | нет | нет | именование с юрлицом+страной | — |
| GE: обязательный выбор бренда | ⚠ gap | выбор есть, принуждения нет | нет | **да** | ручная установка brand_id до документов | валидация офис→бренды |
| AM: Tempel-only | ⚠ gap | — | нет | **да** | дисциплина (Alpha=только владелец) | та же валидация |
| Инвойс `WGN-2706-03` partner-only | ⚠ gap | сейчас INV-NNNNN | **нет** (триггер принимает внешний номер) | **да** | INV-NNNNN на alpha ИЛИ слайс до первого инвойса | app-генерация партнёрского номера |
| Котировка `WG-2026AZGEAM-5NH-01` | ✅ вручную | поле Tour code (160 симв.) | нет | нет (авто — позже) | ручной ввод, журнал = список котировок | автогенерация+счётчик |
| Историческая бронь = референс | ✅ правило | — | нет | нет | не вводить в прод | — |

## 6. Required migrations — **НЕТ**

`tenant_settings.config` (0052) уже в production. Черновик SQL не требуется. (Если Beta-валидация офис→бренд захочет колонку `brand.office_scope` — это отдельное решение отдельным RED-ордером; на сегодня достаточно config-маппинга.)

## 7. Required app-code changes (все — ПОЗЖЕ, не в P2.1)

1. Партнёрская инвойс-нумерация (генерация номера в create-invoice action; триггер уже совместим) — **до первого живого инвойса или до Beta, по решению владельца**.
2. Валидация офис→бренд (GE принудительный выбор; AM Tempel-only) — до Beta.
3. Автогенерация tour-code — опционально, до Beta.

## 8. Alpha-safe mitigations (свод)

Бренды с юрлицом в имени; tenant-default = INTER SG (AZ); GE/AM-брони — бренд вручную до документов; грузинским партнёрам default-бренд не задавать; tour-code вручную по формату (котировочный список = журнал против дубликатов); инвойсы на alpha либо INV-NNNNN, либо ранний слайс нумерации; полные IBAN — только в документах, не в отчётах.

## 9. Risks

GE-документ с чужим юрлицом (тихий fallback) — митигация §8, закрыть слайсом до Beta · AM×MICE&Travel — та же · FX не snapshot'ится — **риска нет, снапшот реализован** · Инвойс-сиквенс ≠ ожиданию владельца — решить пункт §7.1 до первого живого инвойса · Дубликаты ручного tour-code — журнал+автогенерация позже.

## 10. Recommended next step

Миграция не нужна → **P2.1B = UI/config entry preflight → исполнение**: пошаговый план ввода конфигурации через Settings-UI production (offices → 3 бренда → FX AZN/GEL/AMD/EUR → tiers 10% → child policy → numbering-паттерны с дефолтами) — **RED (production-записи), только после закрытия X9-гейтов**. Перед ним один вопрос владельцу: инвойс-нумерация на Alpha — INV-NNNNN или сначала app-слайс `WGN-…`?

## 11. Acceptance checklist

- [x] Read-only: ни кода, ни схемы, ни данных, ни Supabase-вызовов
- [x] Migration-файлы не создавались; SQL-драфт не потребовался (миграция не нужна)
- [x] Все 8 зон инспектированы, матрица §5 полная
- [x] Секреты/полные банковские реквизиты не печатались

---
*P2.1A complete. HARD STOP.*
