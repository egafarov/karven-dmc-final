# F6.2C — Staging live browser QA: evidence report (REV2, with addendum)

**Date:** 6 July 2026 · Branch `p0-implementation` @ `f5965e1` · **STAGING ONLY, local dev server. Production НЕ тронут, no push/deploy, аутентификация — только владельцем вручную, секреты не читались/не печатались.**
**REV1:** снято завышенное «7-персонный QA / 13/13» → точный учёт. **REV2:** добавлен узкий live-addendum (A1 outsider-office, A2 tenant-B, A3 owner-ops mapping); статусы обновлены; addendum — read/deny only, без мутаций.

## 1. Executive summary

Core live browser-QA скрытого harness (`/qa/itinerary-collab`) против staging: **S1–S10, S12, S13, S11a наблюдались живьём**. Addendum REV2 закрыл главный пробел evidence: **A1 outsider-office deny и A2 tenant-B (cross-tenant) deny наблюдались живьём** (read-view «No access», ноль данных/денег). **Owner-operations** отдельной AZ-персоны на staging НЕ существует (F6.2A) → documented **MAPPED** (покрыто admin + azreg). Живьём аутентифицировано **6 персон** (admin, azreg owner-office, GE-участник, AM-участник, GE-outsider, tenant-B) + аноним; отдельная AZ-operations персона — mapping, не живой логин. Итог: **PASS WITH DOCUMENTED OWNER-OPERATIONS MAPPING.**

## 2. Safety confirmation

- Target = staging `gkdevhytpemrziqxzyeq` (активный `NEXT_PUBLIC_SUPABASE_URL`); production-ref `urlwatjtibfloefdbizd` — только закомментирован в `.env.local`, НЕ использовался.
- Приложение локальное — `npm run dev` на `http://localhost:3000` (не задеплоено).
- `QA_HARNESS=on` только в локальном `.env.local` (git-ignored — подтверждено); не коммитится.
- Все объекты — префикс `QA-F6-`. Пароли/куки/токены не читались/не печатались; персона — по видимому UI-заголовку. Addendum: read/deny only, мутаций не было.

## 3. Persona matrix (точный статус)

| Намеченная персона | Staging-пользователь | Статус |
|---|---|---|
| Admin | admin@a.test | **LIVE OBSERVED** (S4, S6) |
| Owner office sales | azreg@a.test (regular/AZ) | **LIVE OBSERVED** (S1, S8) |
| Owner office operations | master/finance/supervisor AZ | **MAPPED / NOT RERUN** — на staging нет отдельной AZ-ops персоны (F6.2A); owner-действия покрыты azreg + admin |
| Georgia participant | regular@a.test (regular/GE) | **LIVE OBSERVED** (S2/S3/S5/S7/S9/S12/S13) |
| Armenia participant | subreg@a.test (regular/AM) | **LIVE OBSERVED** (S6-prep, S10) |
| Outsider office user | regular@a.test (GE) на ARCH-1 (AZ+AM, без GE-вклада) | **LIVE OBSERVED** (A1) |
| Wrong-tenant | regular@b.test (Tenant B) | **LIVE OBSERVED** (A2) |
| Read-only / unauthorized (anon) | не залогинен | **LIVE OBSERVED** (S11a) |

Живьём аутентифицировано 6 персон + аноним. AZ-operations — documented mapping (нет отдельного пользователя).

## 4. Scenario results

Overall status: **PASS WITH DOCUMENTED OWNER-OPERATIONS MAPPING.**

| # | Сценарий | Результат | Доказательство |
|---|---|---|---|
| S1 | owner requests contribution | **PASS (live)** | azreg создал GE-sales на RES-1; `requestContribution` 200 |
| S2 | participant saves draft | **PASS (live)** | GE сохранил day → авто In progress; `saveContributionDraft` 200 |
| S3 | participant marks ready | **PASS (live)** | GE → Ready; «Waiting for owner review», поля disabled |
| S4 | owner returns with reason | **PASS (live)** | admin вернул с причиной; участник увидел amber-плашку |
| S5 | participant edits & resubmits | **PASS (live)** | Title изменён, Save+Ready; **returned_reason исчез (REV4)** |
| S6 | owner approves + materialization | **PASS (live)** | admin одобрил AM-final (day 3) → Approved; read-view: новый «Day 3 — Yerevan day (AM)» бейдж Armenia |
| S7 | participant whole-itinerary read-only | **PASS (live)** | read-only панель object/PROGRAM/FINAL DAYS/contributions, без кнопок правки |
| S8 | conflict case clear error | **PASS (live)** | Approve GE-final (day2=owner) → «Approve was rolled back: Day conflict … day 2 belongs to office fe0b8358…(AZ)»; компенсирующий → in_progress |
| S9 | stale update conflict + keeps form | **PASS (live)** | stale-токен → «Contribution was updated by someone else…»; форма сохранена |
| S10 | archived blocks writes | **PASS (live)** | AM Save draft на ARCH-1 → «reservation is archived (read-only)» |
| S11a | anonymous redirect | **PASS (live)** | Sign out → harness-URL → redirect /login (лог: 307→/login 200) |
| S11b | outsider-office / cross-tenant deny | **PASS (live, addendum A1+A2)** | GE на ARCH-1 и tenant-B на RES-1 → read-view «No access to this itinerary.», списки пусты, ноль утечки/денег |
| S12 | participant view no money | **PASS (live)** | `get_page_text` всех harness-страниц (owner/GE/AM/outsider/tenant-B) — ноль money-полей |
| S13 | participant cannot approve | **PASS (live)** | GE Approve → сервер «only the object owner office or admin can approve»; вклад остался Ready (см. §5) |

**Live browser PASS: S1–S13 (S11 = S11a anon + S11b outsider/tenant-B via addendum).** Не покрыто отдельной живой персоной: AZ owner-operations (documented mapping, §3).

## 5. Addendum results (REV2, read/deny only)

- **A1 — outsider-office deny: PASS (live).** GE (regular, без вклада на AZ+AM бронь ARCH-1) → READINESS «No contributions», список «No contributions yet.», read-view «No access to this itinerary.», нет редакторов участника, ноль money. AM-вклад на ARCH-1 GE не виден (RLS). Единственное рендерящееся — owner Request-форма (harness-артефакт), данных не утекло.
- **A2 — wrong-tenant deny: PASS (live).** tenant-B (regular@b.test) на tenant-A RES-1 (3 вклада) → «No contributions» / «No contributions yet.» / read-view «No access to this itinerary.»; Office-select пуст (ни одного tenant-A офиса не показано); ноль QA-F6-данных, ноль money. Cross-tenant изоляция подтверждена в UI.
- **A3 — owner-operations mapping: MAPPED / NOT RERUN.** На staging нет отдельной AZ supervisor/master/finance персоны (F6.2A: они в GE). Пользователи не создавались. Owner-side операции покрыты живьём admin + azreg (owner-office AZ). НЕ выдаётся за живое наблюдение отдельной ops-персоны.

## 6. S13 note

Участник (GE) не смог одобрить: **сервер отклонил** («only the object owner office or admin can approve») — это гейт. Видимая кнопка Approve — **harness-артефакт** (harness рендерит owner-панель всем персонам для покрытия), не production-UI участника; в реальной F5-интеграции owner-панель — только владельцу/admin. Серверная защита (0059 guard) сработала. Остаётся observation/residual.

## 7. Materialization / no-money / negatives verification

- **Материализация (S6):** новая `itinerary_day` day 3 (AM) в read-view; owner-дни 1–2 (AZ) не изменены. Sales happy-path материализация не выполнялась осознанно (GE-sales dayNo=1 → легитимный конфликт с owner-днём 1 → residual). Конфликт-путь проверен в S8.
- **No-money (S12/A1/A2):** сканы всех harness-страниц у всех живых персон — ноль money-полей.
- **Negatives:** conflict (S8), stale (S9), archived (S10), anon (S11a), outsider/tenant-B (A1/A2) — все дали ожидаемое поведение живьём.

## 8. Staging QA-F6 data mutations (в ходе F6.2C)

- **Создано:** GE-sales вклад на RES-1 (S1; Ready). Новая `itinerary_day` day 3 (AM) на RES-1 (S6). Addendum A1/A2 — **без мутаций** (read/deny only).
- **Изменены статусы:** AM-final RES-1 → Approved (S6); GE-final «conflict» RES-1 → in_progress+returned_reason (S8); GE-sales RES-1 прошёл полный цикл до ready.
- **Не создано/не тронуто:** archived-вклад (S10 попытка отклонена); money/report/segment-таблицы; production — 0 вызовов.

## 9. Residuals for F6.2D

Объекты `QA-F6-` из F6.2B + добавленные F6.2C: QA-F6-QUO-1; QA-F6-RES-1 (+ owner-дни 1,2 + новый materialized day 3 AM); QA-F6-ARCH-1; вклады: AM-final RES-1 (approved), GE-final RES-1 (in_progress), GE-sales RES-1 (ready), sales GE на QUO-1 (requested), AM-на-ARCH (requested). Cleanup — по F6.2B-C REV1 (Option A/B, без отключения триггеров). **Residual evidence-пробел:** отдельная AZ owner-operations персона живьём не прогонялась (mapping) — при желании закрывается только созданием такого пользователя (out of scope, отдельный ордер).

## 10. Blockers / issues

Продуктовых дефектов не выявлено. Наблюдения (не баги): (a) harness не авто-рефрешит после мутаций — нужен reload; (b) harness рендерит owner-панель всем персонам (артефакт; сервер отказал участнику — S13/§6); (c) нативные `<select>` требуют keyboard-выбора при автоматизации.

## 11. Acceptance checklist

- [x] Нет фабрикации «семь живых персон» — §3 точен (6 live + anon; AZ-ops = mapping)
- [x] Недостающие evidence размечены; S11b закрыт живьём (A1+A2); owner-ops = documented mapping
- [x] Addendum (A1/A2/A3) — read/deny only, staging-записей НЕ делал (основной прогон S1–S10 писал в staging через обычный browser-UI — это ожидаемо для live-QA)
- [x] Production не тронут
- [x] Все взаимодействия — через обычный browser-UI; прямых Supabase/admin/CLI-вызовов в обход UI не было (server-action лог читался только как evidence)
- [x] Секреты/куки/токены/учётные данные в отчёт не включены
- [x] Overall = PASS WITH DOCUMENTED OWNER-OPERATIONS MAPPING

*F6.2C REV2 complete. HARD STOP — далее F6.2D (cleanup + closure).*
