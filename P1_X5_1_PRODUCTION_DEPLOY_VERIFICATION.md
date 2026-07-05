# P1-X5.1 — Production deploy: Verification Report

**Date:** 4 July 2026 · Branch `p0-implementation` @ `bc2a75c` · **Result: ✅ PASS — приложение задеплоено и работает на production.**

## 1. Executive summary

Karven DMC задеплоен на Vercel: **https://karven-dmc.vercel.app** (хостинг Vercel, Root Directory `karven-app`, приватный GitHub `egafarov/karven-dmc`, ветка `p0-implementation` @ `bc2a75c`). Владелец выполнил деплой-клики по runbook'у сам; env-значения и токены нигде не проходили через ассистента. Первый вход admin'ом успешен (подтверждено владельцем + отметкой входа в auth). Read-only верификация: маршрутизация/авторизация корректны, **ни одной записи в бизнес-таблицы не создано**, БД-состояние нетронуто (леджер @0058, 101 политика).

## 2. Deploy path (как выполнено)

Шаг 2 (ассистент, по явной команде): `git remote add origin` + `git push -u origin p0-implementation` — авторизация GitHub прошла на машине владельца (токен к ассистенту не попадал); при первой отправке URL с плейсхолдером «USERNAME» сработал OBJECTION-протокол — пуш выполнен только после реального URL. Шаги 1, 3–7 (владелец): создание приватного репо → импорт в Vercel → **Root Directory = karven-app** → 3 env-переменные вручную в дашборде → Deploy → первый вход. Отчёт X4.1-эры: прод-БД уже была на уровне staging до деплоя.

## 3. Read-only verification

**HTTP (без сессии):** `/login` → **200** (страница логина, брэндинг, «Accounts are created by your administrator»); `/`, `/dashboard`, `/reports` → **307 → /login** — middleware-защита работает: анониму ничего не отдаётся. **Прод-БД:** бизнес-строк **0** (quote/reservation/invoice/payment/cost/commission/gc/traveler/audit/note — ничего не создано смоуком ✓); tenant_settings 0 (заполнится при первом сохранении Settings — штатно); auth.users 1, **свежий вход зафиксирован** (last_sign_in < 3ч — вход владельца); политик 101; леджер @ `invoice_insert_amf` — всё ровно как после X4.1. **Владелец подтвердил:** Dashboard открылся, /users /settings /reports /quote — без ошибок и белых экранов, ничего не сохранялось.

## 4. Открытые пункты (не блокеры)

(a) **Hardening Q4 — прошу подтвердить выполнение** двух кликов в Supabase Dashboard: Email-signup **OFF** и leaked-password protection **ON** (по SQL это не проверяется; если ещё не сделано — 2 минуты, лучше до создания сотрудников). (b) First-run наполнение (runbook шаг 8): /users сотрудники → /settings (нумерация ДО первых документов!) → /hotels реальные тарифы. (c) Первый write-смоук (квота→бронь→инвойс) — делает владелец, когда готов, либо ассистент по отдельному явному разрешению на прод-записи. (d) Кастомный домен — отложен (Q5). (e) DEPLOY.md вводная строка с устаревшим номером миграций — поправить попутным docs-slice.

## 5. Discipline confirmations

Деплой-клики — только владелец · секреты/env/токены к ассистенту не попадали · прод-записей ассистентом не выполнялось (только чтение) · код/тесты/миграции/RLS/package не менялись · повторного деплоя не было · расчётная логика не тронута · F/G не начаты.

## 6. Next steps

(1) Владелец: подтвердить hardening (§4a) и вести first-run наполнение. (2) По готовности — **F0 discovery** (multi-office itinerary collaboration — требование зафиксировано, план согласован: F0 сразу после deploy-smoke, реализация до мульти-офисной альфы). (3) Альфа-1 — владелец лично, один офис.

**Milestone: продукт в production.** P0 → P1-A → B1 → B2 → D1 → E → X4 (DB) → **X5 (deploy)** — весь путь в аудит-следе репозитория.
