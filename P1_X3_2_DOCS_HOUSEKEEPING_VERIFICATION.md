# P1-X3.2 — Docs housekeeping prep + decisions-log sync: Verification Report

**Date:** 4 July 2026 · Branch `p0-implementation` @ `507f612` (до работы) · **Result:** ✅ **PASS — docs-only, ничего не закоммичено.**

## 1. Executive summary

Подготовлен коммит-пакет канонического аудит-архива (55 файлов категории 1, все чисты по значениям), синхронизирован `OWNER_DECISIONS_LOG.md` (новая секция F: B2/D1/X2-PMP/E/X3.1 решения — ссылками на канонические доки), два устаревших стратегических дока помечены historical-шапками, «дубликат» B2-плана расследован — **это НЕ дубликат** (другой документ) — не удалён и вынесен на ваше решение. Cookies в X3.2 не трогались (решение X3.1 №1 соблюдено). E1 не правился — только зафиксирована рекомендация будущей E1.1.

## 2–3. Environment & scope discipline

`507f612`; tracked-изменения на выходе: ровно 3 дока (§10). Docs-only · no code · no tests · no migrations · no RLS · no staging writes · production untouched · no calculation changes · no dependencies · E2/E3/E4/E5 не имплементированы · F/G не начаты · cookies/login_capture не запускались, значения не собирались и не печатались.

## 4. Category 1 — канонический архив к будущему коммиту (55 файлов, точный перечень из репо)

P0-эра (6): `P0_1_QUOTATION_HOTEL_OPTIONS_PLAN.md`, `P0_1_QUOTATION_HOTEL_OPTIONS_VERIFICATION.md`, `P0_2_RESERVATION_CARD_HEADER_PLAN.md`, `P0_2_RESERVATION_CARD_HEADER_VERIFICATION.md`, `P0_3_REPORTS_EXPORT_PLAN.md`, `P0_3_REPORTS_EXPORT_VERIFICATION.md`; + `P0_4_USERS_CONFIG_VERIFICATION.md`, `P0_ACCEPTANCE_CRITERIA.md` (2).
P1-A (10): `P1_A_SETTINGS_PRODUCTION_GAPS_PLAN.md`, `P1_A1_FX_CONFIG_VERIFICATION.md`, `P1_A2_DEFAULTS_PLAN.md`, `P1_A2_S1_DEFAULTS_VALIDITY_TEXT_VERIFICATION.md`, `P1_A2_S2_MARKUP_LEADERS_PLAN.md`, `P1_A2_S2_MARKUP_LEADERS_VERIFICATION.md`, `P1_A3_DOCUMENT_NUMBERING_PLAN.md`, `P1_A3_DOCUMENT_NUMBERING_VERIFICATION.md`, `P1_A4_BRAND_STAMP_SIGNATURE_PLAN.md`, `P1_A4_1/2/3_*_VERIFICATION.md` (3 файла — итого 12).
B1 (2): `P1_B1_USERS_PERMISSION_MATRIX_AND_BAN_PLAN.md`, `P1_B1_USERS_VERIFICATION.md`.
B2 (16): `P1_B2_MULTI_OFFICE_RLS_PLAN.md` (root), `P1_B2_1_RLS_AUDIT_AND_POLICY_SNAPSHOT_VERIFICATION.md`, `P1_B2_2_G1_RLS_HARMONIZATION_PLAN.md` + `_VERIFICATION.md`, `P1_B2_3_MONEY_WRITE_RLS_PLAN.md`, `P1_B2_3_1_MONEY_WRITE_DESIGN_FREEZE_VERIFICATION.md`, `P1_B2_3_2_DENY_DELETE_PAYMENT_INVOICE_VERIFICATION.md`, `P1_B2_3_3_PHASE_GATE_COST_COMMISSION_PLAN.md` + `_VERIFICATION.md`, `P1_B2_3_4_PAYMENT_INVOICE_GUIDECASH_AUTH_PLAN.md`, `P1_B2_3_4_1_…SPEC_VERIFICATION.md`, `P1_B2_3_4_2_APP_GUARDS_…_VERIFICATION.md`, `P1_B2_3_4_3_RLS_MIRROR_…_PLAN.md`, `P1_B2_3_4_3A/3B/3C_*_VERIFICATION.md` (3), `P1_B2_6_FINAL_ROLE_OFFICE_SECURITY_SWEEP_PLAN.md`.
C (2): `P1_C_QUOTATION_HEADER_FIELDS_PLAN.md` + `_VERIFICATION.md`.
D1 незакоммиченные (5): `P1_D1_FINANCIAL_REPORTS_PLAN.md`, `P1_D1_2_FINANCIAL_REPORTS_UI_VERIFICATION.md`, `P1_D1_3_FINANCIAL_REPORTS_EXPORT_PLAN.md`, `P1_D1_3_2_MAIN_CSV_FILTERED_EXPORT_VERIFICATION.md`, `P1_D1_3_3_GROUP_SUMMARY_CSV_EXPORT_VERIFICATION.md`.
Сквозные (8): `P1_MASTER_PLAN.md`, `P1_X1_HYPER_AUDIT_POST_D1_REPORT.md`, `NEXT_BATCH_RECOMMENDATION_AFTER_A4.md`, `PHASE_4_FIX_BACKLOG_DRAFT.md`, `PHASE_4_OWNER_DECISIONS_NEEDED.md`, `PHASE_4_TO_IMPLEMENTATION_PLAN.md`, `HANDOFF_TO_FABLE5.md`, `IMPLEMENTATION_SAFETY_CHECKLIST.md`.
**Needs owner review (не в авто-пакет):** `P1_X3_1_PRE_E2_PROJECT_HYGIENE_REVIEW.md` и этот отчёт (свежие X3-доки — включить, если хотите полный след одним коммитом).

## 5. Category 2 — prototype-history, отложено (19)

BATCH_1A_RECHECK_AND_CONSTRUCTOR_SUMMARY, BATCH_1A_RECHECK_WITH_DATA, BATCH_1A/1B/2A/2B/2C/3A/3B/3C_VISUAL_SUMMARY (9), VISUAL_COMPARISON_REPORT, FUNCTIONAL_COMPARISON_REPORT, MODULE_TRACEABILITY_MATRIX, PROTOTYPE_INVENTORY_VERIFIED, REAL_APP_MODULE_INVENTORY, AUDIT_STATUS_FOR_REVIEW, DB_REF_SAFETY_REPORT, PHASE_4_VISUAL_AUDIT_FINAL_SUMMARY, SCREENSHOTS_NEEDED_FROM_OWNER, KARVEN_ОТЧЁТ_доработка_модулей. Остаются untracked до отдельного решения.

## 6. Duplicate result — НЕ удалён (не дубликат)

`karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` (38 443 байта) ≠ root-план (22 026): другой заголовок («Multi-Office Scoping & RLS Audit Plan»), другая структура секций — это самостоятельный черновик суб-агента B2-эры, а не копия. По правилу «unique content ⇒ do not delete» — **оставлен**. Рекомендация: канонический план — root-версия (все B2-решения принимались против неё); черновик можно удалить или переименовать в `_DRAFT` следующим ордером — ваше решение.

## 7. OWNER_DECISIONS_LOG sync

Добавлена секция **«F. Post-P0 / P1 decisions sync (2026-07-04)»**: B2 (B2.1 snapshot, B2.2 G1, B2.3 deny-DELETE/phase-gate/gc-AMF/payment-mirror/invoice-INSERT-AMF, invoice-UPDATE deferred, B2.6 closure) · D1 (baseline, D1.2 UI, Q1=C all/filtered, by-month/by-partner, no AR/AP buttons, CSV-only, calc freeze, closure) · X2 PMP-Q1…Q9 (полный список) · E-Q1…Q8 (WARN, blank+placeholder, deferrals) · X3.1 (login_capture отложен, live-Chrome принят, E1.1 ожидается). Только ссылки на канонические файлы; старая история не переписывалась; новых продуктовых решений не введено.

## 8. Historical headers

`PROJECT_ROADMAP.md` и `karven-app/KNOWN_LIMITATIONS_BEFORE_ALPHA.md` — добавлена только шапка-заметка (HISTORICAL NOTE со ссылками на 4 канонических дока); контент не переписан и не удалён.

## 9. Secret scan

Три изменённых дока: **чисто** (0 value-паттернов). Повторный скан всех 55+ кандидатов категории 1: **ALL CANDIDATES CLEAN** (0 значений ключей/токенов/DB-URL/паролей/`-tmp-`; описательные упоминания service_role и один placeholder без значения — допустимы). Значения нигде не печатались.

## 10–12. Files changed / future commit contents

**Изменено/создано сейчас (4):** modified `OWNER_DECISIONS_LOG.md` (+секция F), modified `PROJECT_ROADMAP.md` (+3 строки шапки), modified `karven-app/KNOWN_LIMITATIONS_BEFORE_ALPHA.md` (+3 строки шапки); created `P1_X3_2_DOCS_HOUSEKEEPING_VERIFICATION.md` (untracked). **Будущий X3.2-коммит (по вашему одобрению):** эти 3 modified + 55 файлов §4 (+опционально 2 X3-отчёта) — предложение: 2 коммита — `docs: sync owner decisions log and mark historical docs` (3 modified) и `docs: add P1 planning and verification archive` (§4). **Никогда не включать:** prototype_audit/** (включая _capture), cookies/скриншоты/логи/QA-скрипты/downloads/.env*, `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` (до вашего решения), категория 2 (до решения), любые код/тест/миграции/package-файлы.

## 13. E4 strategy note

В X3.2 E1 **не правился**. Зафиксирована рекомендация: следующий шаг после X3.2-коммита — **отдельный ордер E1.1**: расформировать standalone E4; естественная чистка только в файлах, уже затронутых E2/E3 (E2 попутно убирает unused `tripleNet` в QuoteClient.tsx); остальная lint-чистка — deferred/opportunistic; `<img>`-warnings остаются deferred.

## 14. Risks & mitigations

Массовый docs-коммит (55 файлов) — LOW: все чисты, повторный staged-скан обязателен перед коммитом · Правка decisions-log — LOW: только сведение ссылками, ваше ревью до коммита · Черновик B2 в karven-app — LOW: не коммитится, ждёт решения · Cookies — вне скоупа (X3.1 №1).

## 15. Final recommendation

После вашего ревью: **(1)** commit X3.2 (двумя сообщениями из §10–12) → **(2)** ордер E1.1 (мини-поправка спеки) → **(3)** E2. 

## 16. Acceptance checklist

- [x] Категория 1 перечислена пофайльно из репо (не по памяти); категория 2 отложена; неоднозначные — «needs owner review»
- [x] Дубликат расследован: не дубликат ⇒ не удалён, доложен; другие файлы не удалялись; prototype_audit/ не тронут
- [x] OWNER_DECISIONS_LOG дополнен (tracked, ссылки, без новых решений); historical-шапки добавлены в оба tracked-дока
- [x] Секрет-скан: изменённые + все кандидаты чисты; значения не печатались
- [x] Ноль кода/тестов/миграций/RLS/staging-записей/зависимостей; production не тронут; расчёты не тронуты; E2–E5/F/G не начаты; ничего не закоммичено

**HARD STOP.** Жду вашего ревью: одобрение X3.2-коммита (состав §10–12), судьба B2-черновика, затем E1.1.
