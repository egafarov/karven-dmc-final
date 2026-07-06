# F6.2B-C — QA-F6 data cleanup strategy PREFLIGHT (REV1)

**Date:** 5 July 2026 · Branch `p0-implementation` @ `918621f` · **Docs-only. Cleanup НЕ выполнялся, staging-записей НЕТ, Supabase не вызывался, production НЕ тронут, live-QA НЕТ, push/deploy НЕТ.**
**REV1:** снята противоречивая дефолт-рекомендация с временным отключением guard-триггера — она конфликтовала с принципами §4 и hard-правилами; trigger-disable теперь классифицирован как запрещённый по умолчанию (только отдельное явное RED-исключение владельца).

## 1. Executive summary

**F6.2B-C result: CLEANUP STRATEGY CLARIFIED — WITH OWNER DECISION REQUIRED.** Блокер разобран; безопасный дефолт определён: live-QA может идти после вашего принятия временных резидуалов; очистка — только app-уровнем, неудаляемые строки остаются задокументированными staging-резидуалами. Полная нулевая очистка потребовала бы отдельного явного исключения (§3) и этим отчётом НЕ одобрена.

## 2. Current QA-F6 objects (из принятого F6.2B-отчёта)

- Quotation `9d6796a7-4b4f-49b3-9f83-bb653699ad96` — QA-F6-QUO-1 Sales collab (draft)
- Reservation `7e9e71b4-c665-45e9-9cb1-106122294f2c` — QA-F6-RES-1 Final collab (confirmed)
- Reservation `8712eaca-104b-4cea-8123-ceea911e7a7b` — QA-F6-ARCH-1 (archived)
- itinerary_day `84fa5ecb…` (day 1) · `3167298f…` (day 2) — owner-дни RES-1
- Contributions: sales GE `9aebdc50…` (requested) · final AM `65841775…` (requested) · conflict GE `9ad8a43f…` (**ready**, dayNo=2) · AM-на-ARCH `4625e1c4…` (requested, заперта архивом)

## 3. Cleanup blocker analysis + границы дозволенного

`itinerary_contribution.object_id` полиморфный, **FK-каскада на quotation/reservation нет** ⇒ удаление родителей оставит вклады сиротами. Delete (RLS-политика + DELETE-ветка guard-триггера) разрешён **только для requested** — след работы сохраняется by design (F1 §5). Ready/approved возвращаются владельцем в in_progress, но **in_progress штатно неудаляем вовсе**; ARCH-вклад заперт архивом даже для return. Live-QA создаст новые не-requested состояния — это норма.

**Границы:** полная нулевая очистка потребовала бы обхода guard'а — а текущий дизайн guard'а НАМЕРЕННО блокирует удаление не-requested вкладов. Поэтому: **любая очистка с отключением guard-триггеров, обходом триггеров или schema-level workaround'ом НЕ одобрена этим отчётом и НЕ должна выполняться без отдельного явного RED-исключения владельца.**

## 4. Allowed cleanup principles (без исключений)

Только staging (`gkdevhytpemrziqxzyeq`, с ref-ассертом) · только `QA-F6-`-объекты по явным id · production не трогается · **триггеры НЕ отключаются** · `session_replication_role` НЕ используется · service-role bypass НЕ используется · RLS не ослабляется · миграции не меняются · calculation/pricing/report/export не затрагиваются · аудит сохраняется · счётчики до/после — в отчёт.

## 5. Cleanup options

**Option A — оставить QA-F6-данные в staging временно** (до более позднего решения об очистке). Плюсы: ноль риска, ноль действий, полный след; префикс `QA-F6-` делает мусор опознаваемым. Минусы: клаттер в списках/счётчиках staging. **Классификация: SAFEST** — приемлем как состояние между F6.2C и F6.2D и как fallback навсегда.

**Option B — частичная app-уровневая очистка.** Requested-вклады — штатный delete; ready/approved — return владельцем (останутся in_progress); in_progress/ARCH-вклады — **остаются как задокументированные резидуалы**; родительские объекты НЕ удаляются, если это создаст сирот (см. §6). Никакого trigger/RLS-bypass. Плюсы: минимизация клаттера легальными средствами. Минусы: гарантированные остатки. **Классификация: рекомендуемый рабочий путь для F6.2D.**

**Option C — полная нулевая очистка.** Требует явного исключения (временное отключение guard-триггера или иной schema-обход). **Классификация: HIGH RISK / NOT RECOMMENDED BY DEFAULT / НЕ ОДОБРЕНО СЕЙЧАС** — только отдельным явным RED-exception-ордером владельца, если клаттер когда-либо станет реальной проблемой.

## 6. Recommended path (безопасный дефолт)

1. **F6.2C live-QA стартует** после того, как вы примете риск временных резидуалов (§7-решение A).
2. **F6.2D**: свежий read-back id ПОСЛЕ QA → **сначала app-уровневая очистка** (delete всех requested; return ready/approved — след в audit_log).
3. Оставшиеся не-requested вклады — **известные staging-резидуалы**: помечаются (note = 'QA-F6 residual — safe to ignore', где правка note легальна) и перечисляются в отчёте F6.2D.
4. **Родительские объекты (QA-квота/брони) НЕ удаляются**, если после них остались бы сироты-вклады — кроме случая, когда вы явно примете этот resid-эффект.
5. **Никакое отключение триггеров не одобрено.** Полный ноль — только отдельным будущим exception-ордером (§5-C), не сейчас.

## 7. Required owner decision (до F6.2C)

Выберите:
**A)** Провести live-QA и принять, что после app-уровневой очистки в staging временно останутся задокументированные QA-F6-резидуалы. **← рекомендация по умолчанию**
**B)** Остановиться и сначала спроектировать отдельный high-risk zero-residual exception-план, и только потом live-QA.

## 8. Future F6.2C impact

Live-QA изменит статусы (approved после S6, in_progress после возвратов, материализованные program/itinerary_day-строки) — ожидаемо; F6.2D обязан взять свежие id read-back'ом после QA. Никакой очистки до F6.2C, если вы отдельно не попросите.

## 9. Exact future F6.2D plan (в рамках Option B)

Preflight: ref-ассерт → свежий read-back `QA-F6%` (id/статусы) → счётчики до. Шаги: (1) delete всех requested-вкладов штатно (admin-сессия); (2) return ready/approved → in_progress (след в аудите); (3) пометить неудаляемые note-резидуалами; (4) родителей НЕ удалять при риске сирот (или удалить только при вашем явном принятии эффекта); (5) read-back: счётчики, список резидуалов; (6) production untouched; fingerprint политик неизменен.

## 10. Acceptance checklist

- [x] **Trigger-disable НЕ рекомендован по умолчанию; никакой trigger/RLS-bypass не одобрен**
- [x] Cleanup НЕ выполнялся; Supabase не вызывался; staging-записей нет; production не тронут
- [x] Ни кода/тестов/миграций/RLS-изменений; ни routes/навигации; ни push/deploy; секреты не печатались

*F6.2B-C REV1 complete. HARD STOP — жду вашего решения §7 (A/B) и следующего ордера.*
