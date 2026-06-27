# Karven app — local setup (M0 skeleton)
Stack: Next.js + TypeScript + Tailwind + Supabase. Money is stored as integer minor units (see `src/lib/money.ts`).

## 1. Environment variables
Create a file `karven-app/.env.local` (do NOT commit it) with values from your Supabase project (Supabase → Project → Settings → API):
```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-ANON-KEY
```

## 2. Run the app (development)
```
cd karven-app
npm.cmd run dev
```
Open http://localhost:3000

## 3. Run the tests (money/rules logic)
```
npm.cmd run test
```
Tests-first: every money rule gets a test BEFORE the logic changes.
