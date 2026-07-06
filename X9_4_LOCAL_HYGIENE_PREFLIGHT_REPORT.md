# X9.4 — Local hygiene preflight report

**Date:** 6 July 2026 · Risk tier: **GREEN · read-only анализ** · Ничего не удалено/не перемещено/не изменено; .gitignore не тронут; только этот отчёт создан

---

## 1. Executive summary

Два оставшихся untracked-пункта разобраны до конца. **Сюрприз №1:** `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` — **НЕ дубликат**, а самостоятельный документ: детальный 681-строчный **аудит** текущего офисного скоупинга по всем доменам приложения (session context, RLS-архитектура, per-domain анализ), тогда как tracked root-файл — 130-строчный **план внедрения** B2. Уникального контента много; вердикт — **KEEP_AND_TRACK** (переименовав, чтобы убрать коллизию имён). **Сюрприз №2:** страшивший нас `_capture/cookies.json` имеет размер **2 байта** — фактически пуст; реальное содержимое `_capture` — puppeteer-toolchain (node_modules) + QA-скрипты + текстовые чек-логи, 2351 файл / 26.3 МБ, всё под ignore. Риск утечки секретов через git — практически нулевой; ценность `_capture` после закрытия Phase-4/P0/P1-QA — низкая → кандидат на удаление после подтверждения владельца.

## 2. Safety confirmation

Только чтение: git ls-files/diff, размеры/даты, списки имён, redacted-сканы. Ни одного изменения файлов; .gitignore не тронут; Supabase/Vercel/GitHub-API не вызывались; SQL/миграций нет; push/PR/deploy нет; куки/токены/значения не печатались (для cookies.json указан только размер).

## 3. Current git/untracked state

Branch `p0-implementation`, HEAD `ce17710` (merge PR #2), ahead 0 / behind 0, tree чист. Untracked: 2 пункта — `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` и `prototype_audit/` (плюс ignored `_capture` внутри).

## 4. Part A — P1_B2 «дубликат»: анализ и вердикт

| Параметр | Root (tracked) | karven-app (untracked) |
|---|---|---|
| Заголовок | «Multi-Office Data Visibility + RLS Hardening: **PLAN**» | «Multi-Office Scoping & **RLS Audit Plan**» |
| Объём | 22 КБ / 130 строк | 38 КБ / 681 строка |
| Изменён | 02.07 16:27 | 02.07 16:21 |
| Структура | план: слайсы внедрения, migration plan, test matrix, D1–D10 owner decisions | аудит: Session Context/Client Types/Role Matrix; RLS-архитектура (0003/0006/0032/0033); per-domain разбор (Quotations, Reservations, Docs, Finance, Costs, Partners, Hotels, Guides, Restaurants, Transport, Extra, Settings) |
| Пересечение заголовков | 15 уникальных у root | **58 уникальных у karven-app** |

**Семантика:** разные документы одной темы; вероятно аудит-исследование послужило сырьём для плана, но его детальный per-domain разбор в план НЕ вошёл. **Уникальный полезный контент: ДА** — этот аудит прямо пригодится в B2-имплементации и P2.5 live-RLS-валидации. Секрет-скан: 0 hits. **Удалять НЕ безопасно** (потеря анализа).
**Вердикт: KEEP_AND_TRACK** — закоммитить, предварительно переименовав (предложение: `P1_B2_MULTI_OFFICE_SCOPING_AUDIT.md` в корень, рядом с планом), чтобы убрать путаницу одинаковых имён. Требуется решение владельца (переименование = «move», сейчас запрещено).

## 5. Part B — prototype_audit inventory

- **Корень (untracked):** `proto_structure.txt`, `proto_titles.txt`, `prototype_hashes.txt` — инвентарь/хеши прототипов; секрет-скан 0 hits.
- **screenshots/ (untracked):** app 80 png + prototypes 29 png = 109 файлов (~12 МБ) — доказательная база визуального аудита; свои UI, демо-данные.
- **_capture/ (IGNORED, в git не попадает):** 2351 файл, 26.3 МБ: `node_modules/` (puppeteer-core, chromium-bidi — toolchain), ~40 QA-скриптов `*_qa.js`, ~30 чек-логов `*_checks.txt`, download-папки QA-экспортов (d132_dl_admin и т.п.), `x41_prod_pre_snapshot.md` (заметки pre-apply снапшота).

## 6. _capture sensitive review

- Cookie/session/auth-материал: **присутствие — ДА по именам, содержание — фактически ПУСТО**: `cookies.json` = **2 байта** (пустой объект); `x31_cookiecheck.js`/`x31_cookie_probe.txt` — скрипт-пробник и его 69-байтный вывод; остальные совпадения имён — типы puppeteer (`CDPSession` и т.п., toolchain).
- **Риск: НИЗКИЙ** (ранее оценивался высоким по комментарию в .gitignore — фактическая проверка снизила оценку). В git не попадает (ignored) независимо ни от чего.
- Рекомендуемый порядок зачистки: после подтверждения владельца, что capture-инструментарий больше не нужен (Phase-4/P0/P1-QA закрыты) — удалить `_capture/` целиком (26 МБ, восстановимо переустановкой toolchain при нужде). До подтверждения — не трогать.

## 7. Secret/sensitive scan summary

P1_B2-аудит: 0 hits · 3 txt-инвентаря: 0 hits · сам этот отчёт: скан перед коммитом. Значения куки/токенов не читались и не печатались.

## 8. Recommended cleanup actions (по приоритету; КАЖДОЕ — отдельным ордером владельца)

1. **P1_B2-аудит:** переименовать в `P1_B2_MULTI_OFFICE_SCOPING_AUDIT.md` (в корень) + закоммитить через PR — сохранит ценный анализ, уберёт коллизию имён.
2. **.gitignore += `prototype_audit/`** — формализовать KEEP_LOCAL_ONLY статус скриншотов (untracked-шум исчезнет из git status).
3. **_capture/ удалить** после твоего подтверждения ненадобности (26 МБ мусора toolchain; cookies пусты).
4. Опционально: архивировать `prototype_audit/screenshots` в ZIP вне репо (если хочешь сохранить доказательную базу отдельно) — до/вместо ignore.

## 9. Exact owner decisions needed

| # | Решение | Варианты |
|---|---|---|
| 1 | P1_B2-аудит | track с переименованием (рекомендую) / keep local / удалить |
| 2 | prototype_audit/ | ignore (рекомендую) / архив вне репо / track screenshots |
| 3 | _capture/ | удалить сейчас (рекомендую) / удалить после X9.2B / оставить |

## 10. What NOT to do

Не делать `git add prototype_audit` ни при каких обстоятельствах; не коммитить `_capture` (ignored, но не пытаться force-add); не удалять ничего без явного ордера; не печатать содержимое cookie/QA-логов.

## 11. Acceptance checklist

- [x] Оба untracked-пункта разобраны до вердиктов с обоснованием
- [x] «Дубликат» оказался уникальным документом — потеря предотвращена
- [x] _capture фактологически проверен: cookies пусты, риск понижен, план зачистки готов
- [x] Ничего не изменено/удалено/перемещено/застейджено; .gitignore не тронут
- [x] Никаких remote-вызовов; секреты не печатались

---
*X9.4 complete. HARD STOP.*
