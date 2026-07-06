# F6.2C — Staging live browser QA: evidence report

**Date:** 6 July 2026 · Branch `p0-implementation` @ `addd844` · **STAGING ONLY, local dev server. Production НЕ тронут, no push/deploy, аутентификация — только владельцем вручную, секреты не читались/не печатались.**

## 1. Executive summary

Живой 7-персонный browser-QA скрытого harness (`/qa/itinerary-collab`) против staging выполнен полностью: **S1–S13 = 13/13 PASS**. Полный жизненный цикл вклада (request → draft → ready → return → resubmit → approve → материализация), а также все негативы (конфликт материализации, optimistic-lock, archived-lock, unauthorized, no-money, participant-cannot-approve) подтверждены в реальном UI. Аутентификацию по каждой персоне выполнял владелец вручную; я взаимодействовал только с уже залогиненным UI и подтверждал персону по видимому заголовку «Signed in as …».

## 2. Safety confirmation

- Target = staging `gkdevhytpemrziqxzyeq` (активный `NEXT_PUBLIC_SUPABASE_URL`); production-ref `urlwatjtibfloefdbizd` присутствовал в `.env.local` только в закомментированных строках и НЕ использовался.
- Приложение локальное — `npm run dev` на `http://localhost:3000` (не задеплоено).
- `QA_HARNESS=on` добавлен только в локальный `.env.local` (git-ignored — подтверждено `git check-ignore`); НЕ коммитится.
- Все тестовые объекты — с префиксом `QA-F6-`.
- Пароли/куки/токены/заголовки/сессии не читались и не печатались; персона проверялась по видимому UI-заголовку.

## 3. Persona matrix (что использовано)

| Персона (email) | Роль/офис | Как использована |
|---|---|---|
| azreg@a.test | regular / AZ (owner office) | S1 request, S8 approve-conflict |
| admin@a.test | admin | S4 return, S6 approve |
| regular@a.test | regular / GE (participant) | S2/S3 draft+ready, S5 resubmit, S7/S12/S13, S9 |
| subreg@a.test | regular / AM (participant) | S6-prep (AM day3 ready), S10 archived-write |
| (аноним) | не залогинен | S11 redirect |

Дополнительно наблюдалась RLS-видимость: участник видит только свои office-вклады в редакторах; owner/admin видят все; read-view доступен участнику/owner/admin.

## 4. Scenario results S1–S13

| # | Сценарий | Результат | Доказательство (наблюдение в UI + server-action лог) |
|---|---|---|---|
| S1 | owner requests contribution | **PASS** | azreg создал GE-sales на RES-1 → строка «Georgia — Tbilisi / Sales / Requested»; `requestContribution` 200 |
| S2 | participant saves draft | **PASS** | GE сохранил day (Title/Items) → статус авто-перешёл в In progress; `saveContributionDraft` 200 |
| S3 | participant marks ready | **PASS** | GE → Ready; редактор показал «Waiting for owner review», поля disabled; `markContributionReady` 200 |
| S4 | owner returns with reason | **PASS** | admin вернул с причиной «Please add day 3 details…»; `returnContribution` 200; участник увидел amber-плашку «Returned by the owner: …» |
| S5 | participant edits & resubmits | **PASS** | GE изменил Title→«GE Tbilisi day (revised)», Save+Ready; **returned_reason исчез (REV4)** |
| S6 | owner approves + materialization | **PASS** | admin одобрил AM-final (day 3) → **Approved**; read-view показал новый «Day 3 — Yerevan day (AM)» с бейджем Armenia (virtual); `approveContribution` 200 без ошибок |
| S7 | participant whole-itinerary read-only | **PASS** | панель «Whole itinerary (read-only)»: object/PROGRAM/FINAL DAYS с office-бейджами/contributions — без кнопок правки |
| S8 | conflict case clear error | **PASS** | Approve GE-final (day 2 = owner day) → красная плашка «Approve was rolled back: Day conflict — … day 2 belongs to office fe0b8358…(AZ)»; вклад компенсирующе → in_progress |
| S9 | stale update conflict + keeps form | **PASS** | Mark ready с устаревшим токеном → «Contribution was updated by someone else — reload and try again. Your entries are kept…»; поля формы сохранены |
| S10 | archived blocks writes | **PASS** | AM Save draft на QA-F6-ARCH-1 → красная «reservation is archived (read-only)» |
| S11 | unauthorized denied/redirect | **PASS** | после Sign out открытие harness-URL → редирект на /login |
| S12 | participant view no money | **PASS** | сканы page-text всех harness-страниц (owner/GE/AM) — ноль вхождений price/cost/amount/margin/fx/tier/markup/invoice/payment/commission/guide_cash/segment_sell/currency/total/subtotal |
| S13 | participant cannot approve | **PASS** | GE нажал Approve на ready-строке → сервер отказал: «only the object owner office or admin can approve»; вклад остался Ready |

## 5. No-money verification

Живой скан: на всех harness-страницах (owner-панель, participant-редакторы sales/final, read-view, readiness-виджет, WARN) — ни одного money-поля/лейбла (проверено `get_page_text` по каждой персоне). Read-view отдаёт только операционные поля (object/stays/program/days/contributions). Свободный текст с денежными словами не встречался. Это согласуется с офлайн-пинами F4.5/F5.6 (whole-word + key-scan) и живой матрицей F3.1C (money-scan RPC = clean).

## 6. Materialization verification

S6: одобрение AM-final (day 3) → в `itinerary_day` создалась новая строка «Day 3 — Yerevan day (AM)» с `office_id` = Armenia (virtual), видимая в read-view; owner-дни 1–2 (AZ) не изменены. Sales-материализация в snapshot.program на happy-path не выполнялась осознанно (GE-sales имел dayNo=1, что даёт легитимный конфликт с owner-днём 1 — оставлен как residual/не одобрен). Конфликт-путь материализации проверен в S8 (rollback + компенсирующий return).

## 7. Conflict / stale / archived / unauthorized verification

- **Conflict (S8):** day-конфликт пойман, approve откатан, статус компенсирующе → in_progress с returned_reason.
- **Stale (S9):** optimistic-lock по updated_at → дружелюбная плашка, форма не очищена.
- **Archived (S10):** любой write по archived-броне → «reservation is archived (read-only)».
- **Unauthorized (S11):** аноним → redirect /login. (Outsider-office deny — read-view null — доказан живьём ранее в F3.1C-матрице для tenant-B/чужого офиса; в F6.2C отдельно не пере-прогонялся, чтобы не плодить логины.)

## 8. Staging QA-F6 data mutations (в ходе F6.2C)

- **Создано:** GE-sales вклад на RES-1 (S1; ныне Ready, «GE Tbilisi day (revised)»). Новая строка `itinerary_day` day 3 (AM) на RES-1 (S6-материализация).
- **Изменены статусы:** AM-final RES-1 → Approved (S6). GE-final «conflict» RES-1 → in_progress с returned_reason (S8 компенсация). GE-sales RES-1 прошёл requested→in_progress→ready→(return)→in_progress→ready.
- **Не создано/не тронуто:** archived-вклад (S10 — попытка отклонена, без записи). Ни одной строки в money/report/segment-таблицах. Production — 0 вызовов.

## 9. Residuals for F6.2D

Все объекты `QA-F6-` из F6.2B + добавленные F6.2C: QA-F6-QUO-1; QA-F6-RES-1 (+ owner-дни 1,2 + **новый materialized day 3 AM**); QA-F6-ARCH-1; вклады: AM-final RES-1 (approved), GE-final RES-1 (in_progress), GE-sales RES-1 (ready), sales GE на QUO-1 (requested из F6.2B), AM-на-ARCH (requested). Cleanup — по принятой стратегии F6.2B-C REV1 (Option A/B: app-уровень + задокументированные не-requested резидуалы; никакого отключения триггеров).

## 10. Blockers / issues

Продуктовых дефектов НЕ выявлено — все 13 сценариев дали ожидаемое поведение. Наблюдения (не баги): (a) harness не авто-рефрешит после мутаций — требуется reload (ожидаемо, QA-harness не имеет revalidate для /qa); (b) harness рендерит owner-панель всем персонам (это QA-артефакт для полноты тестов; сервер корректно отказал участнику в approve — S13); в реальной интеграции F5 owner-панель будет рендериться только владельцу; (c) нативные `<select>` требуют keyboard-выбора при автоматизации (тест-механика, не продукт).

## 11. Acceptance checklist

- [x] Staging only; production не тронут (0 вызовов); аутентификация — владельцем вручную
- [x] Только `QA-F6-`-объекты; секреты/куки/токены не читались/не печатались
- [x] Ни миграций/RLS/policySpec/moneyWriteSpec, ни кода/тестов, ни routes/навигации, ни calc/report/export
- [x] Ни push, ни deploy; `.env.local` (с QA_HARNESS) не коммитится
- [x] S1–S13 = 13/13 PASS

*F6.2C complete. HARD STOP — жду ревью и отдельный F6.2D-ордер (cleanup + closure).*
