# F4 FINAL — Multi-office itinerary collaboration: APP LAYER CLOSURE

**Date:** 5 July 2026 · Branch `p0-implementation` @ `fe9b8d3` · **Docs-only closure. Supabase не вызывался, staging/production не тронуты.**

## 1. Executive summary

**Результат F4 app-слоя: PASS.** Все server actions и тестируемые ядра мульти-офисной работы над программами реализованы локально (request → draft → ready → return → approve+материализация → read-view) поверх DB-слоя 0059 (F3). **Actions НЕ подключены ни к одному UI/route/навигации** — недостижимы из существующих флоу (закреплено статическими тестами). Production/staging в F4 не трогались; push/deploy не выполнялись. UI — отдельная стадия F5.

## 2. Timeline

| Слайс | Коммит |
|---|---|
| F4.0 design | `a0eb280` — docs: design F4 itinerary app guards |
| F4.1 guard skeleton | `9fa7b3e` — feat: add itinerary contribution guard skeleton |
| F4.2 request actions | `4c6f7d4` — feat: add itinerary contribution request actions |
| F4.3 approve + materialization | `dbc2da7` — feat: add itinerary contribution approval materialization |
| F4.4 read-view action | `ef6bddb` — feat: add itinerary contribution readview action |
| F4.5 security coverage | `fe9b8d3` — test: add itinerary contribution app security coverage |

## 3. Implementation summary

**Types** (`contributionTypes.ts`): object_type/stage/status-энумы, ContributionActor, safe-типы контента (SalesProgramDay / FinalDayPatch) — ноль money-полей. **Pure guards** (`contributionGuards.ts`): машина переходов ≡ 0059-триггеру, participant-approve DENY, return-требует-причину, approved-lock, days-array CHECK, money-key guard (normalize + equal-or-contains, 22 терма, только ключи). **Request/save/ready/return/delete** (`contributionActionsCore.ts` + actions): узкий write-port под RLS-сессией пользователя, safe-field whitelisting (метаданные никогда от клиента), optimistic-lock по `updated_at`, friendly error-маппинг (duplicate/RLS/guard). **Approve + материализация** (`contributionApproveCore.ts`, `materialize.ts`): двухфазно — approve под lock'ом → материализация → при сбое компенсирующий return `materialization failed: <reason>`; **sales** — merge только дней вклада в `snapshot.program` (метка officeId, чужие/owner-дни = конфликт-STOP, заменяется ровно один ключ snapshot); **final** — insert/update `itinerary_day` только whitelisted-колонками, `office_id` = офис вклада, конфликт day_no = STOP. **Read-view** (`contributionReadviewCore.ts` + action): только RPC `get_itinerary_readview` (ни одного прямого select'а объекта, tenant_id не от клиента), null → чистый null, локальный output-guard (24 терма) — при hit payload не возвращается. **Security-тесты** (`contributionSecuritySweep.test.ts` + core-тесты): 65-тестовый свип §1–§4 + 100+ юнит-тестов слоя.

## 4. Verification summary

- **npm test: 655/655 PASS** (58 файлов).
- **lint: 0 errors** (38 варнингов — давние, вне F4-файлов: `<img>`/unused-vars в старых страницах).
- **build: Compiled successfully.**
- **Живых Supabase-вызовов не было** — все тесты на моках/чистых хелперах; production/staging записей ноль.
- **Wiring:** import-скан src — actions не импортируются нигде; папка `app/itinerary-contributions/` содержит только `actions.ts` (нет page/route/layout).
- **Push/deploy:** не выполнялись (ветка впереди origin; push только по отдельной команде).

## 5. Safety confirmations

- [x] Production по-прежнему НЕ имеет 0059.
- [x] **Deployment-guard (F4.0 §10) активен:** actions нельзя пушить/деплоить в production, пока не одобрен и не применён production-X-pack 0059 ЛИБО не реализован одобренный feature-gate.
- [x] UI не реализован (ни маршрутов, ни кнопок, ни навигации).
- [x] Расчёты/прайсинг/отчёты/экспорт не тронуты (freeze-пины в тестах).
- [x] Ноль записей в reservation_segment / segment_sell.
- [x] Ноль записей в invoice/payment/reservation_cost/reservation_commission/guide_cash (`.from()`-литералы ограничены itinerary_contribution + itinerary_day — закреплено тестом).

## 6. Security notes

- **Находка F4.5 (исправлена):** read-view guard не ловил одиночный ключ `tier` (список F4.4 содержал только `tiers`, а contains не покрывает более короткий терм) — терм добавлен, покрытие закреплено тестом; DB-guard 0059 этот кейс ловил всегда.
- Money-key guard'ы теперь закрывают ОБА направления: вход (saveContributionDraft — до любого DB-вызова) и выход (read-view output — payload удерживается).
- Сканируются только JSON-КЛЮЧИ; свободный текст значений («total price included…») легален — как в DB-guard'е.
- App-слой НЕ заменяет DB/RLS (0059 остаётся истиной) — это defense-in-depth: ранние дружелюбные отказы + optimistic-lock + узкие whitelist'ы.

## 7. Known residuals

UI не реализован (F5). Production 0059 не применён (будущий X-pack). Actions недостижимы из существующих флоу (осознанно, до F5). E2E/UI-тестов ещё нет (появятся с F5/F6). Deploy заблокирован schema-mismatch'ем production до X-pack'а либо одобренного feature-gate. Verbatim pg_policies-текст 4 политик — на следующем staging-audit слайсе (residual F3.1D).

## 8. Next recommended step

**F5.0 — UI preflight/design (docs-only)**: экраны владельца («Office contributions»: request/review/approve/return), участника («My contributions» + read-view), виджет готовности, WARN-плашки документов — по F1 §7. Параллельно/альтернативно: **планирование X-pack'а production 0059** — обязательная предпосылка любого деплоя F-функциональности. **Push/deploy — по-прежнему нет.**

## 9. Acceptance checklist

- [x] Docs-only: ни кода, ни тестов, ни миграций, ни RLS, ни Supabase-доступа
- [x] Ни production/staging-записей, ни push/deploy
- [x] **F4 закрыт**; F5 не начат

*F4 app layer CLOSED. HARD STOP — жду ревью и отдельный ордер (F5.0 или X-pack планирование).*
