# P1-X5.2 — Post-deploy hardening confirmation + next-stage note

**Date:** 4 July 2026 · Branch `p0-implementation` @ `e921206` · **Docs-only addendum.**

## 1. Executive summary

X5-деплой принят как **PASS**: production URL https://karven-dmc.vercel.app работает; вход admin'ом успешен; **hardening выполнен владельцем**; за весь deploy-смоук не создано ни одной записи в бизнес-таблицах прода.

## 2. Hardening confirmation (выполнено владельцем вручную, Supabase Dashboard)

- Auth → «Allow new users to sign up» = **OFF** ✓
- Auth → «Prevent use of leaked passwords» = **ON** ✓

## 3. X5 final status

Production-приложение задеплоено (Vercel, Root Directory `karven-app`, приватный GitHub `egafarov/karven-dmc` @ `bc2a75c`-era) · DB-пакет 0052–0058 применён ранее (X4.1, отпечаток политик = staging) · Vercel-деплой успешен · первый вход OK · read-only маршруты OK (`/login` 200; защищённые → 307 на логин). **X5 закрыт.**

## 4. Discipline confirmation (этот addendum)

Ноль изменений кода/тестов/миграций/RLS/зависимостей · ноль прод-записей · повторного деплоя не было · расчётная логика не тронута.

## 5. Future Stage F note (владельческое решение зафиксировано)

Следующий планировочный шаг после закрытия деплоя — **F0 discovery (docs-only)**: multi-office itinerary collaboration. **Решение владельца: вариант B** — вовлечённые офисы **напрямую редактируют свои части программы** и на Sales itinerary, и на Final itinerary; владелец осознанно принимает бо́льшую сложность/риск (потребуется аккуратный RLS/workflow-дизайн — contribution-блоки, статусы «сдано», защита от перетирания чужих частей). **Сейчас НЕ реализуется**: option B — входные данные для F0-спеки; реализация Stage F — отдельное планирование и отдельные owner-аппрувы (RLS-части — по high-care B2-протоколу). Согласованная последовательность: F0 → alpha-1 (владелец, один офис) → Stage F реализация → мульти-офисная alpha-2.

## 6. Known residuals

First-run наполнение за владельцем до реальных документов (users → **Settings, нумерация до первых документов** → реальные отели/тарифы) · write-смоук quote→reservation→invoice ассистентом не выполнялся (только по отдельному явному разрешению) · кастомный домен отложен · вводная строка DEPLOY.md с историческим номером миграций — поправить попутным docs-slice.

## 7. Next recommended step

Коммит этого addendum'а (X5.1-верификация уже закоммичена `e921206`) → **F0 discovery** (docs-only, с option-B как принятым направлением) → alpha-1 → Stage F до мульти-офисной alpha-2.

## 8. Acceptance checklist

- [x] Hardening подтверждён владельцем (signup OFF, leaked-password ON)
- [x] X5-статус зафиксирован; прод-записей за деплой-цикл — ноль
- [x] Option B записан как вход F0; реализация не начата
- [x] Docs-only: ноль кода/миграций/RLS/записей/деплоя; residuals перечислены

*X5 closed. Awaiting owner order for F0 discovery.*
