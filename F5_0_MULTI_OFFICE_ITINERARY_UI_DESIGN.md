# F5.0 — Multi-office itinerary collaboration: UI DESIGN

**Date:** 5 July 2026 · Branch `p0-implementation` @ `0bd7db2` · **DESIGN ONLY: ни строки UI-кода, staging/production не тронуты, Supabase не вызывался.**

## 1. Executive summary

**F5.0 result: READY** — UX/UI-дизайн стадии F5 зафиксирован на базе read-only инспекции существующих конвенций и замороженной F1 §7-спеки. Два взаимодополняющих экрана-секции (владелец: «Office contributions», участник: «My contributions»), виджет готовности в шапках, WARN-плашки документов, полный error/conflict-UX поверх готовых F4-actions. Реализация — слайсами F5.1–F5.7 (§10), каждый по отдельному ордеру.

## 2. Existing UI inspection (read-only)

**Билдер квоты** (`QuoteClient.tsx`): секционные карточки, чипы `rounded-full border px-2 py-0.5 text-[11px]`, WARN-плашки `rounded-xl border-amber-300 bg-amber-50 text-amber-900`, инлайн-подсказки `text-[11px] text-amber-800`, семантика цветов red/amber/emerald. **Карта брони** (`reservations/[id]`): `ReservationHeader` (P0-2) с чипами и attention-местом; `ReservationDetailClient` — секции (days-редактор с построчными day-полями, notes/activity); cockpit-хелперы `attentionFlags → {level: "red"|"amber", text}` уже питают список броней и KPI «Needs attention». **Final itinerary** — отдельная print-страница (read-only рендер `itinerary_day`), редактирование дней — на карте брони через `dayActions`. **Кнопки/формы**: маленькие rounded-кнопки, server actions + `revalidatePath`, ошибки — текстом у формы. **Вывод:** ничего нового изобретать не нужно — F5 переиспользует чипы, amber-плашки, attentionFlags и построчный day-редактор.

## 3. Owner-office UI — секция «Office contributions» (владелец объекта / admin)

Место: карточка-секция на карте брони и в билдере квоты (под программой). Состав: (a) **+ Request part** — компакт-форма: селект офиса (кроме своего), stage `sales|final` (в квоте — только sales), опциональный диапазон/список дней (подсказка «какие дни просите»), note; submit → `requestContribution`; ошибка дубля — «У офиса уже есть вклад по этой стадии». (b) **Список вкладов**: строка = чип офиса + статус-чип (§6) + note + timestamps + returned_reason (если был). (c) **Review** — раскрытие строки: read-only рендер days вклада (тот же вид, что day-редактор, но disabled) + diff-подсветка позиций дней, которые будут затронуты материализацией. (d) Кнопки по статусу: `requested` → Delete request; `ready` → **Approve** (primary) и **Return with note** (обязательное поле причины, submit disabled пока пусто); `approved` → только **Return** (с подтверждением: «вклад вернётся в работу, дни в документе останутся как есть до повторного approve»). (e) Conflict/error-зона: красная плашка под строкой с текстом ошибки F4 (§9), кнопка «Перечитать». Все кнопки шлют `expectedUpdatedAt` из загруженной строки.

## 4. Participant-office UI — «My contributions»

Место: пункт меню/раздел со списком вкладов, запрошенных у офисов пользователя (RLS отдаёт только свои). Строка: объект (title/code через read-view), stage, статус-чип, **returned_reason крупно в amber-плашке** (если вернули). Открытие → двухпанельный экран: **слева — редактор своей части** (построчные day-поля: dayNo, для final ещё dayDate/title/summary/hotel/guide/transport/meals/notes; для sales — title + items[].name; = существующий day-редактор), кнопки Save draft (→ `saveContributionDraft` c `expectedUpdatedAt`) и **Mark my part as ready** (→ `markContributionReady`; после ready редактор становится disabled с подписью «Ждёт ревью владельца»); **справа — весь itinerary read-only** (§5). После возврата владельцем: плашка причины + редактор снова активен; re-submit той же кнопкой Ready (причина исчезнет — REV4). Участник видит и правит ТОЛЬКО свой вклад; чужие вклады в списке не появляются (RLS), кнопок approve нет вовсе (не рендерятся, а не «disabled»).

## 5. Read-view UI safety

Правая панель участника питается **исключительно** `getItineraryReadview` (F4.4): один вызов, ответ рендерится as-is — объект (title/status/даты), stays (hotelName/nights/orSimilar), program (titles + item-названия), days (операционные поля + officeId), список вкладов. **Запрещено:** любые прямые fetch'и quotation/reservation/snapshot из participant-компонентов (закрепится тестом F5.6 по паттерну F4.5); любые money-поля в пропсах компонентов панели (negative-скан пропсов в F5.6). RPC вернул null → плашка «Нет доступа к этому объекту». Payload-safety уже двойная (RPC-whitelist + F4.4 output-guard) — UI ничего не дообогащает.

## 6. Status / readiness widget

Статус-чипы (существующий стиль `rounded-full border px-2 py-0.5 text-[11px]`): **Requested** — slate/серый; **In progress** — blue; **Ready** — amber (просит внимания владельца); **Approved** — emerald. Размещение: (a) **шапка карты брони/квоты**: компакт-строка «GE: Ready · AM: In progress» (чип на офис, максимум ~4, дальше «+N»); (b) **owner-дашборд (cockpit)**: новый attentionFlag `{level:"amber", text:"Все вклады готовы — ждёт approve"}`, когда ∀ вкладов status=ready и ≥1 вклад (вливается в готовый механизм «Needs attention» без изменения его расчётов); (c) **WARN-плашка документов**: на Sales/Final Itinerary-страницах amber-баннер «Есть вклады не в approved (GE: In progress) — документ может быть неполным» — предупреждение, НЕ блокировка (F1 §7).

## 7. Sales itinerary UI (stage=sales, квота/бронь)

Флоу: владелец в билдере жмёт Request part → участник в «My contributions» заполняет дни программы (title + items) с явным dayNo → Ready → владелец в Review видит, какие позиции программы будут заняты → Approve → материализация вливает дни в `snapshot.program`; в билдере/Sales Itinerary дни вклада получают **тонкую подпись офиса** (бейдж «GE» у заголовка дня — по officeId из программы). Конфликт dayNo (день владельца/другого офиса) → approve откатывается, владельцу красная плашка: «День 3 принадлежит офису AZ — освободите позицию или попросите другой день» (список всех конфликтных дней из MaterializeConflictError). Цены/usageCount в билдере не пересчитываются и не отображаются иначе — программа остаётся не-денежной.

## 8. Final itinerary UI (stage=final, бронь)

Флоу: участник патчит day-строки (day_no + операционные поля) → Ready → владелец Review (diff по day_no: новые строки / изменения своих строк офиса) → Approve → upsert в `itinerary_day` с office_id участника. **Day-ownership видим**: в day-редакторе карты брони и на print-странице у строки — маленький бейдж офиса (по существующему office_id колонки; дни владельца — без бейджа). Конфликт: «День 2 принадлежит офису AZ» — красная плашка у владельца; типовое решение подсказывается текстом («удалите/перенумеруйте свою строку дня 2 или верните вклад с просьбой выбрать другой день»). Скелет `generateDaysFromSnapshot` остаётся как есть; рекомендация в UI-тексте: запрашивать у офисов дни ДО генерации скелета либо не генерировать конфликтующие диапазоны (документируется в howto-подсказке секции; логика не меняется).

## 9. Error / conflict UX (единый маппинг F4-сообщений → плашки)

| Ситуация | UX |
|---|---|
| Stale updated_at | Amber-плашка «Часть обновлена коллегой — перечитайте и повторите», кнопка Reload; форма НЕ очищается |
| Нет прав (RLS/guard) | Красная «У вас нет прав на это действие» |
| Archived-бронь | Серо-красная «Бронь в архиве — только чтение» + все кнопки секции скрыты |
| Approved-lock | «Часть утверждена и заперта — владелец может вернуть её в работу» (участнику кнопка Ready скрыта) |
| Пустая причина возврата | Инлайн-валидация у поля, submit disabled |
| Money-key / safety guard | Красная «В содержимом дня найден денежный ключ "<key>" — денежные данные в этом разделе запрещены» / для read-view: «Ответ удержан защитой — сообщите администратору» |
| Конфликт материализации | Красная плашка со списком конфликтных дней (§7/§8) + подсказка решения |
| Stuck-approved (компенсация не удалась) | Красная критическая «Approve записан, но перенос дней не завершился и авто-возврат не сработал — верните часть вручную кнопкой Return» (кнопка Return тут же) |

## 10. Implementation slices proposal (все — owner-gated, ничего не начато)

**F5.1** — UI-shell: секция «Office contributions» + страница «My contributions» read-only (списки, чипы) поверх F4-read-путей. **F5.2** — owner-флоу: Request-форма, Review, Return, Delete. **F5.3** — participant-редактор: draft/Ready, returned-reason UX, optimistic-conflict UX. **F5.4** — read-view панель «весь itinerary». **F5.5** — readiness-виджет (шапки, cockpit-флаг, WARN-плашки документов) + Approve-кнопка с conflict-UX. **F5.6** — UI-тесты + security-свип (negative-скан пропсов участника, wiring-пины, паритет с F4.5). **F5.7** — финальный F5-отчёт + staging-QA (7 персон живьём в браузере). Approve вынесен в F5.5 сознательно: самая рискованная кнопка идёт после обкатки остального флоу.

## 11. Deployment guard (повтор — действует)

Production НЕ имеет 0059. **UI нельзя пушить/деплоить**, пока прод не получит 0059 одобренным X-pack'ом (план X6.0 готов) либо не появится одобренный feature-gate. F5 разрабатывается только локально + QA на staging. Push/deploy — отдельное решение владельца отдельным ордером.

## 12. Acceptance checklist

- [x] Docs-only: ни кода, ни тестов, ни миграций, ни RLS, ни Supabase-доступа
- [x] Ни production/staging-записей, ни push/deploy
- [x] Реализация F5 НЕ начата; слайсы §10 ждут отдельных ордеров

*F5.0 UI design complete. HARD STOP — жду ревью и отдельный F5.1-ордер (или X6.1 по вашему выбору).*
