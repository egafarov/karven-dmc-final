# P1-B2.6 — Final role×office security sweep: B2 CLOSURE REPORT

**Date:** 3 July 2026 · **Result:** ✅ **PASS** — **B2 может считаться закрытым.**
**Scope discipline:** QA/report only · no code / no tests added / no migrations / no RLS / no app changes · no permanent staging data changes (все записи и флипы в BEGIN…ROLLBACK) · production untouched · no dependencies · **calculation logic untouched** · B2.4/B2.5/D-G not started · nothing committed.

## 1. Executive summary

Сквозная матрица role×office (7 персон × 11 доменов × SELECT/INSERT/UPDATE/DELETE × pre/post-start фазы) подтверждает: **цели B2 достигнуты** — офисная subtree-модель едина на всех операционных и денежных таблицах, денежное G2-окно закрыто на app+DB слоях, tenant-изоляция работает, триггерная/RPC-механика (0036–0039) цела, расчётные выводы не изменились. Остаточные пункты — все осознанные и owner-approved (§8).

## 2. Environment

Branch `p0-implementation` @ `19707ce` · tracked git status чист до и после свипа (изменённых файлов нет — только этот отчёт untracked + browser-лог в gitignored `_capture/`). Регресс-гейт: `npm test` ✅ **456/456**, `npm run build` ✅, `npm run lint` ✅ 0 errors (39 прежних warnings). Staging-доступ: SELECT/имперсонации/BEGIN-ROLLBACK-dry-runs only; `apply_migration` не вызывался.

## 3–4. Scope & completed B2 map

B2.1 `f2d1c27` (snapshot+tests) → B2.2 `e847c3f` (0053 G1→subtree) → B2.3: `622555a` (freeze) · `be1b657` (0054 deny-DELETE) · `05ba54b` (0055 phase-gate + helper) · `ecc1f9f` (D1–D5 targets) · `7fa828c` (app-guards+UI) · `1678efe` (0056 gc-delete) · `946bb61` (0057 payment mirror) · `19707ce` (0058 invoice-INSERT). B2.4/B2.5 не начинались (D1/D2 — future owner-gated).

## 5. SQL role×office matrix — PASS

**A/B. Видимость (11 таблиц × AZ/GE/AM/HQB):** admin AZ — полный baseline (quot 7/1/0, res 5/1/1, costs 22/1/1, hotel_rate 4/1/0, supplier 2/1/0 и т.д.) и **HQB=0 по всем 11 таблицам** (tenant-B данные существуют — B-001 — и невидимы: изоляция доказана); master GE и finance GE — **AZ=0 везде**, GE+AM видимы (точно baseline минус AZ); supervisor GE и regular GE — только GE (AM=0); regular AZ — только AZ (полный AZ-срез baseline); regular AM — только AM. G1-семейства (partner/supplier/hotel_rate/template) — subtree-поведение подтверждено повторно.

**C. Денежные записи (всё в BEGIN…ROLLBACK; post-start — in-txn флипы):**

| Кейс | Результат |
|---|---|
| regular AZ **pre-start**: cost ins/upd/del · payment ins direct+**via-invoice** · gc ins/upd | ✅ 1/1/1 · 1/1 · 1/1 |
| regular AZ: payment void/del · invoice del · gc del | ✅ 0/0 · 0 · 0 |
| regular AZ: invoice UPDATE (derived-путь) | ✅ 1 — **задокументированный deferred residual (sync жив)** |
| regular AZ **post-start** (флип): cost ins / payment ins / invoice ins | ✅ 42501 / 42501 / 42501 |
| finance GE **post-start** (флип GE-001): cost+payment+invoice ins | ✅ 1/1/1, **0038 выдал INV-00001 внутри отката** |
| admin: DELETE payment / invoice | ✅ **0/0 — denied даже admin'у**; void — 1 ✅ |
| optional_tour / hold / segment | политики не менялись (пины 456 тестов + policy-count 101) ✅ |

**D. Триггеры/RPC:** 10 audit/lock-триггеров на 6 ключевых таблицах, 11 private-функций, 4 RPC — на месте; **0037** заблокировал archived-UPDATE даже admin'у (23514) ✅; **0039** finance-RPC применил правку + записал reason в audit_log (откачено) ✅; guide_cash без 0037 — residual R2, не failure.

**E. Helper parity re-run:** 5/5 контрольных фаз-фикстур (future/boundary-today/status-wins/archived-null/option-null) ≡ phase.ts, чистые boolean, **TimeZone=UTC** подтверждён.

**Интегритет:** total policies 101; counts res 8 / costs 25 / comm 2 / pays 2 (voided 0) / invs 1 / gc 1 / counter 0 — идентичны до-свиповым; артефакты `B26%` по 4 таблицам + audit_log — **0**; фикстуры байт-исходные (AUDIT-VISUAL-001 `confirmed/2026-11-08`, GE-001 `confirmed`).

## 6. Browser QA — PASS (admin cookies + test-regular-audit AZ; master/finance — SQL-authoritative per D9)

admin: partners 1 / hotels 3 / library 6 / reservations 7 / quotations 8 (**байт-идентично прежним прогонам — equality-гейт выполнен**), invoice-страница с Mark×2/Cancel/void и totals, gc-delete enabled; regular AZ: hotels 2 (GE-отель скрыт), reservations 5, quotations 7, invoice-контролы скрыты при видимых данных, record-payment доступен pre-start, gc-delete disabled; навигация/дашборд/отчёты рендерятся. Никаких записей/флипов через браузер. regular AM в этом прогоне пропущен (SQL-покрыт + проверялся в 4.2/4.3a) — limitation §12.

## 7. Finance/privacy summary

P&L/profit — только AMF (canSeeProfit + P0-3 server-side stripping в CSV, тест-закреплено); денежные записи — авторизация app+RLS согласованы (guard-линковка `MONEY_PRIVILEGED_ROLES ≡ POST_START_ROLES ≡ phase.ts` тест-закреплена); consolidated cross-office finance — только admin.

## 8. Residual risk register (все — осознанные, owner-approved)

| # | Residual | Risk | Owner decision | Recommendation |
|---|---|---|---|---|
| R1 | invoice UPDATE mirror deferred (`syncInvoicePaidStatus` — derived-UPDATE под RLS плательщика; обходы = дублирование расчёта в SQL, запрещено freeze) | Low-Med, смягчён (AMF app-guard + state machine + deny-DELETE + audit + AMF-INSERT) | **D5: permanently deferred** | пересмотр только при отдельном derived-status редизайне |
| R2 | guide_cash без 0037 archived-lock | Low (audit есть, delete AMF) | **D6: future backlog** | мини-миграция при желании владельца |
| R3 | audit_log G3 (tenant-wide для AMF) | Low-Med | **D1: future owner-gated (B2.4)** | после D-серии |
| R4 | каталоги G4 tenant-wide | None-Low — **дизайн** | **D2: закрыто как дизайн** | B2.5 только при смене бизнес-решения |
| R5 | reservation_segment вне money-RLS (смешанные колонки) | Low (money через reason-RPC) | подтверждено | любое включение = STOP-and-ask план |
| R6 | optional_tour/hold keep | Low | Q6/D5 | оставить |
| R7 | production-миграции 0052–0058 не применены | — | **D4: deferred до альфа-одобрения** | отдельный пакетный план с backup |

## 9. B2.4/B2.5 recommendation

B2.4 (audit_log) — future owner-gated, рекомендовано ПОСЛЕ D-серии (schema-change + backfill; функциональная ценность D выше). B2.5 (каталоги) — закрыто как дизайн; возвращаться только если бизнес решит разделить справочники по офисам (продуктовое изменение, не security-фикс).

## 10–11. Calculation freeze & production

Ни один расчётный файл не изменён (изменённых файлов нет вообще); reports/P&L и invoice totals/paid/balance неизменны (browser-counts байт-идентичны, DB-counts идентичны, никаких committed-записей). Production не тронут; пакет 0052–0058 — отдельный будущий план (R7/D4).

## 12. Known limitations

1. master/finance GE в браузере не проверялись (нет staging-паролей; сброс не одобрялся) — SQL-матрица authoritative (D9).
2. regular AM браузером в этом прогоне не гонялся (SQL-покрыт; UI проверялся в 4.2/4.3a).
3. Один MCP-таймаут на длинной browser-цепочке — обойдён редиректом в файл (артефакт окружения).
4. Post-start UI не проверялся браузером (committed-флипы запрещены D7/плановым D2) — покрыт SQL + unit-тестами guard'ов.

## 13. Acceptance checklist

- [x] D1–D7 применены; scope = QA+docs, ноль кода/миграций/политик/данных
- [x] Регресс-гейт 456/456 + build + lint; tracked git чист до/после
- [x] SQL-матрица: 7 персон × 11 доменов точны; HQB/tenant-изоляция доказана; money-CRUD по фазам/ролям точен; deny-DELETE вкл. admin; residual invoice-UPDATE подтверждён как задокументированный
- [x] 0036/0037/0038/0039 живы (archived-block, numbering-continuity INV-00001-в-откате, reason-RPC + audit); helper-parity 5/5; TZ=UTC
- [x] Все записи откачены: counts идентичны, артефакты 0, фикстуры байт-исходные
- [x] Browser-матрица PASS (admin + regular AZ); equality-гейт выполнен
- [x] Residual-регистр R1–R7 с owner-решениями зафиксирован
- [x] Production untouched; nothing committed; B2.4/B2.5/D-G not started

## 14. Final recommendation

**Закрыть B2.** Следующий шаг — **D-серия** (D1 финансовые отчёты; без миграций), если владелец не выберет B2.4/B2.5 из бэклога. Перед production-релизом: отдельный план пакетного применения миграций 0052–0058 (R7).

*B2.6 complete. Nothing committed. Awaiting owner/auditor review.*
