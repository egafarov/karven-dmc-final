# X9.3 — Untracked file verdicts report

**Date:** 6 July 2026 · Risk tier: **GREEN · классификация, НЕ cleanup** · Ни один untracked-файл не изменён/не удалён/не перемещён/не застейджен; .gitignore не тронут

---

## 1. Executive summary

Porcelain-счёт «23 untracked» разворачивается в **134 git-untracked объекта**: 21 корневой .md (Phase-4 аудит + 1 рабочий док), 1 .md в karven-app, и каталог `prototype_audit/` (3 .txt + 109 .png скриншотов-доказательств). Секретов в untracked-файлах **не обнаружено** (единственное совпадение паттерна — слово "service_role" в прозе аудита). Отдельно: внутри `prototype_audit/_capture/` (уже **ignored**, в git не попадёт) живёт capture-инструментарий (~2300 файлов, playwright и т.п.) и, по комментарию .gitignore, **cookies.json с сессионными токенами** — помечено SENSITIVE_REVIEW для владельца. Рекомендация большинства: 20 аудит-доков — **закоммитить** (та же природа, что уже tracked F/X/P-отчёты); скриншоты — **оставить локально** (12+ МБ бинарей раздуют репо); один файл — дубликат-черновик на решение владельца.

## 2. Safety confirmation

Только чтение: git status/ls-files, размеры/даты, hash-сравнение, secret-скан с редакцией, первые строки .md (заголовки). Ни Supabase/Vercel/GitHub-remote вызовов, ни SQL, ни правок кода/тестов/CI/.gitignore. Секреты/полные реквизиты не печатались (редакция `[REDACTED]` применялась даже к безобидным совпадениям).

## 3. Methodology

Команды: `git ls-files --others --exclude-standard`, `git status --porcelain`, Get-Item (размер/дата), Get-FileHash (дубликат-проверка), regex-скан секрет-паттернов (только счётчики/тип), заголовки файлов. **Агенты:** пятипроходная структура ордера (Inventory → Sensitivity → Relevance → Hygiene → Audit) выполнена последовательными проходами одним агентом — полный контекст проекта уже был в сессии, холодный старт субагентов дал бы худшую точность при том же покрытии; качество проходов не сокращалось. Ограничение: .png не открывались попиксельно — суждение по именам/контексту (скриншоты своих же UI-экранов, риск низкий).

## 4. Inventory (сводно; полный список - в git ls-files)

| Группа | Кол-во | Размер | Даты |
|---|---|---|---|
| Корневые Phase-4 аудит-доки (.md) | 20 | ~200 КБ | 01.07.2026 |
| ROADMAP_REVIEW_FOR_CHATGPT.md | 1 | 14 КБ | 06.07.2026 |
| karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md | 1 | 38 КБ | 02.07.2026 |
| prototype_audit/*.txt (инвентарь прототипов) | 3 | ~16 КБ | 01.07.2026 |
| prototype_audit/screenshots/ (.png: app 71 + prototypes 38) | 109 | ~12 МБ | 01–02.07.2026 |
| **Итого git-untracked** | **134** | ~12.3 МБ | |
| (не untracked, ignored) prototype_audit/_capture/ | ~2300 | — | capture-toolchain + cookies |

## 5. Verdicts per file/group

| Файл/группа | Тип | Чувствительность | Секреты | Track? | Ignore? | Del later? | Вердикт | Уверенность |
|---|---|---|---|---|---|---|---|---|
| 10× BATCH_*_VISUAL_SUMMARY / RECHECK | аудит-док | нет | нет | да | нет | нет | **A KEEP_AND_TRACK** | high |
| AUDIT_STATUS_FOR_REVIEW.md | аудит-статус | нет (1 keyword-упоминание, не значение) | нет | да | нет | нет | **A KEEP_AND_TRACK** | high |
| DB_REF_SAFETY_REPORT.md, FUNCTIONAL_COMPARISON, MODULE_TRACEABILITY_MATRIX, PHASE_4_VISUAL_AUDIT_FINAL_SUMMARY, PROTOTYPE_INVENTORY_VERIFIED, REAL_APP_MODULE_INVENTORY, VISUAL_COMPARISON_REPORT, SCREENSHOTS_NEEDED_FROM_OWNER | аудит-доки Phase 0–5 | нет | нет | да | нет | нет | **A KEEP_AND_TRACK** | high |
| KARVEN_ОТЧЁТ_доработка_модулей.md | RU-отчёт владельцу | нет | нет | да | нет | нет | **A KEEP_AND_TRACK** (кириллическое имя git хранит корректно) | medium |
| ROADMAP_REVIEW_FOR_CHATGPT.md | рабочий док второго мнения | нет | нет | да | нет | возможно | **A KEEP_AND_TRACK** (происхождение roadmap-решений); допустимо D | medium |
| karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md | **дубликат-черновик**: root-версия tracked, новее (16:27 vs 16:21) и на 149/942 строк отличается | нет | нет | ? | нет | вероятно | **E NEED_OWNER_VERDICT** (похоже, superseded-черновик → D после diff-просмотра) | medium |
| prototype_audit/*.txt (3) | инвентарь/хеши прототипов | нет | нет | опц. | опц. | нет | **B KEEP_LOCAL_ONLY** (или A вместе со скриншотами, если владелец хочет evidence в репо) | medium |
| prototype_audit/screenshots/** (109 .png) | скриншоты-доказательства аудита (свои UI, демо-данные) | низкая | нет | нет | да | нет | **B KEEP_LOCAL_ONLY** + **C IGNORE_CANDIDATE** (`prototype_audit/` в .gitignore) — 12 МБ бинарей в git-истории навсегда не нужны | high |
| prototype_audit/_capture/ (ignored, вне скоупа untracked) | capture-toolchain + **cookies.json с сессионными токенами** | **высокая** | **возможны (по дизайну)** | НЕТ | уже ignored | да, после проверки | **F SENSITIVE_REVIEW** — владельцу: удалить cookies/каталог, когда capture больше не нужен | high |

## 6. Grouped recommendations

- **Track later (A):** 22 .md (20 аудит-доков + KARVEN_ОТЧЁТ + ROADMAP_REVIEW) — одним docs-коммитом «docs: add phase-4 audit reports» через PR.
- **Keep local only (B):** `prototype_audit/` txt+скриншоты.
- **Ignore later (C):** добавить `prototype_audit/` в .gitignore (отдельный ордер — правка .gitignore сейчас запрещена).
- **Delete later (D):** кандидат — `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` (после владельческого diff-просмотра); только с явного одобрения.
- **Owner verdict (E):** тот же файл P1_B2-дубликат; судьба ROADMAP_REVIEW (track vs delete).
- **Sensitive review (F):** `prototype_audit/_capture/` — токены; ignored, но физически на диске.

## 7. Risk notes

**Accidental commit:** низкий — `git add -A` мог бы утащить 12 МБ скриншотов и дубликат; митигация — точечные add (наша практика) + будущий ignore на prototype_audit/. **Secret/privacy:** untracked-текст чист; единственный реальный риск — _capture/cookies (ignored; рекомендация F). **Generated artifacts:** _capture — генерённый toolchain, в git не попадает. **PR pollution:** коммит группы A добавит 22 файла (~215 КБ текста) — нормально для docs-PR; скриншоты в PR не включать.

## 8. Suggested next cleanup order (черновик, НЕ исполнялось)

1. GREEN/RED-ордер: локальный коммит группы A (22 .md) → включить в общий PR с накопленными 5+1 docs-коммитами → merge через ci-гейт.
2. Отдельный малый ордер: `.gitignore` += `prototype_audit/` (правка .gitignore — вне текущих запретов).
3. Владелец: diff-просмотр P1_B2-дубликата → явное одобрение удаления; ревизия/зачистка `_capture` (cookies) когда capture не нужен.

## 9. Acceptance checklist

- [x] Все untracked инвентаризованы (134 объекта; porcelain 23 из-за схлопывания каталога)
- [x] Ни один untracked не изменён/удалён/перемещён/застейджен; .gitignore не тронут
- [x] Секрет-скан: untracked-текст чист; чувствительная зона (_capture) идентифицирована и НЕ вскрывалась
- [x] Вердикты с уверенностью по каждому файлу/группе; действия — только после ордеров владельца
- [x] Никаких remote-вызовов (Supabase/Vercel/GitHub API); только локальный git/FS

---
*X9.3 complete. HARD STOP.*
