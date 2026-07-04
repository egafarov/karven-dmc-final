# P1-X5.0 — Production app deploy preflight: Report

**Date:** 4 July 2026 · Branch `p0-implementation` @ `aa4ef1c` · **Preflight/read-only only — деплоя НЕ было, прод-записей НЕ было, ничего не закоммичено.**

## 1. Executive summary

**Result: ✅ READY AFTER OWNER INPUTS (X5-Q1…Q6).** Всё технически готово к деплою приложения: прод-БД на уровне staging (пакет 0052–0058, отпечаток политик байт-в-байт, X4.1); прод-БД к первому запуску готова (tenant + офисы AM/AZ/GE + ваш admin-профиль + активный auto-archive cron + 1 брэнд); код собран и зелёный (495/495 · build · lint 0 err); в репо есть готовая инструкция `karven-app/DEPLOY.md` (Railway/Vercel, 3 env-переменные, hardening-чеклист). Блокеров нет; главные развилки — выбор хостинга и то, что **у репозитория нет git-remote** (для деплоя «из GitHub» его надо создать).

## 2. Что проверено (read-only)

**Прод-БД (`urlwatjtibfloefdbizd`):** tenant=1; offices=AM,AZ,GE; profiles=1 (role=admin — ваш аккаунт готов ко входу); tenant_settings=0 строк (заполнится при первом сохранении Settings — п.4 DEPLOY-чеклиста); brand=1; cron `archive-completed-reservations` активен; 5 демо-тарифов (seed — можно заменить реальными после запуска). **Репозиторий:** tracked clean @ `aa4ef1c`; **git-remote НЕ настроен**. **Код:** 495/495 · build ✅ · lint 0 errors/38 warnings. **DEPLOY.md:** актуален по шагам (env-имена, Root Directory=karven-app, hardening); примечание — его вводный текст упоминает «миграции 0001–0035/0037» (историческая строка; фактически прод теперь на 0058) — поправим при следующем docs-slice, на инструкцию деплоя не влияет.

## 3. План деплоя (по DEPLOY.md, уточнённый)

1. **Хостинг** (X5-Q1): Railway (рекомендация DEPLOY.md) или Vercel (максимально zero-config для Next.js). Root Directory = `karven-app`.
2. **Репозиторий** (X5-Q2): создать приватный GitHub-репо и запушить `p0-implementation` (или деплой через CLI хостинга без GitHub). Пуш могу выполнить я после того, как вы создадите репо и дадите remote-URL (пуш = отправка уже закоммиченной истории; секретов в истории нет — проверено сканами всей серии).
3. **Env-переменные** (X5-Q3, только вы, значения не должны попадать ко мне): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only) — из Supabase → Project Settings → API прод-проекта, вводятся прямо в дашборд хостинга.
4. **Supabase hardening** (X5-Q4, вы в Dashboard, 2 клика): Auth → Providers → Email → **выключить** «Allow new users to sign up»; Auth → включить leaked-password protection.
5. **Deploy** → открыть URL → **first-run чеклист** (DEPLOY.md §4): вход admin'ом → /users создать сотрудников → Settings заполнить (реквизиты/FX/нумерация/markup — новые A-разделы) → /hotels реальные тарифы → сквозной смоук quote→reservation→invoice→docs→reports.
6. **App-rollback**: мгновенный (redeploy предыдущего билда на хостинге) — безопасен всегда.

## 4. Owner inputs required — X5-Q1…Q6

**X5-Q1** Хостинг: Railway или Vercel? (оба ок; Vercel чуть проще для Next.js, Railway — рекомендация ранней проработки). **X5-Q2** GitHub: создаёте приватный репо и даёте remote-URL для пуша (рекомендую), или деплой CLI-путём без GitHub? **X5-Q3** Подтвердите, что 3 env-переменные вводите вы сами в дашборде хостинга (значения не проходят через меня). **X5-Q4** Подтвердите 2 hardening-шага в Supabase Dashboard (signup OFF, leaked-password ON) — до или сразу после деплоя. **X5-Q5** Домен: генерируемый URL хостинга достаточно для старта, или сразу свой домен? **X5-Q6** Кто выполняет клики деплоя: вы по моей пошаговой инструкции (рекомендую — токены хостинга не попадают ко мне), или дадите мне доступ (потребует отдельного решения о токенах)?

## 5. Риски

Все LOW: секреты — только в ваших руках (Q3/Q6-рекомендация); нет remote — решается Q2; tenant_settings пуст — штатно (first-run); demo-rates в проде — заменяются в first-run; DEPLOY.md вводная строка устарела номером миграций — косметика.

## 6. Next step

После ваших ответов X5-Q1…Q6 — отдельный ордер **X5.1 DEPLOY** (RED): пуш в remote (если Q2=GitHub), ваша настройка env/hardening, деплой, first-run смоук по чеклисту, отчёт.

**HARD STOP.** Деплоя не было. Прод — только чтение. Ничего не закоммичено. Жду X5-Q1…Q6.
