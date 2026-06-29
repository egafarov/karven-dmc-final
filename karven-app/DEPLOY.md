# Karven — Production Deployment

The app is a standard Next.js 16 app (`npm run build` → `npm run start`). The database is already
the live Supabase project (ref `urlwatjtibfloefdbizd`) with migrations `0001`–`0035` applied, so
deploying only means hosting the web app and pointing it at Supabase.

## 0. Repo note
The git repo root is `C:\DMC SOFT\DMC SOFTWARE` and the app lives in the **`karven-app`** subfolder.
Whatever host you use, set the **Root Directory / working directory = `karven-app`**.

## 1. Environment variables (set in the host dashboard)
From Supabase → Project Settings → API:
- `NEXT_PUBLIC_SUPABASE_URL` = the Project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the anon / public key
- `SUPABASE_SERVICE_ROLE_KEY` = the service role secret (server-only — never `NEXT_PUBLIC_`)

(See `.env.example`. `.env.local` holds these for local dev and is git-ignored.)

## 2. Deploy — Railway (recommended per the hosting research)
1. Push the repo to GitHub (no remote is set yet), or use the Railway CLI.
2. Railway → New Project → Deploy from GitHub repo.
3. Settings → **Root Directory = `karven-app`**. Railway (Nixpacks) auto-detects Next.js:
   build `npm run build`, start `npm run start`. Next binds to `$PORT` automatically — no extra config.
4. Add the three environment variables above (Service-role as a normal/secret var).
5. Deploy. Open the generated URL.

(Alternative: **Vercel** is the most zero-config host for Next.js — import the repo, set Root
Directory `karven-app`, add the same 3 env vars. Either works.)

## 3. Supabase hardening (dashboard — not in code)
- **Auth → Providers → Email:** turn **OFF** "Allow new users to sign up". Public signup is already
  removed from the UI/server; this closes it at the API level too. Accounts are created by an admin in
  the app's **/users** screen.
- **Auth → Policies / Password security:** enable **leaked-password protection** (HaveIBeenPwned) — the
  one open security-advisor warning.
- Confirm RLS is on (it is — all tables) and the service-role key is set only as a server var.

## 4. First-run / post-deploy checklist
1. Sign in as the seeded admin (the existing admin account).
2. **/users** — create the office staff accounts (role + office). Confirm a non-admin sees only their
   own office's data (RLS office-scoping).
3. **Settings** — set the tenant brand/requisites/bank, add any extra brands, fill the blackout calendar.
4. **/hotels** — enter real suppliers + rates (or import).
5. Smoke-test one real flow: `/quote` (or `/quote/multi`) → save quotation → Sales Itinerary → convert
   to reservation → cost lines / payments / P&L → Invoice → Voucher / Rooming / Guide sheet.
6. Reports — confirm P&L / AR / AP and the entity (office) breakdown look right.

## 5. Notes
- Migrations live in `supabase/migrations/`. The live prod DB already has them; for any NEW environment
  run them in order (Supabase CLI `supabase db push`, or paste each in the SQL editor).
- Known deferred items (non-blocking): `postcss` moderate vuln inside Next (wait for a Next patch or add
  an npm `override`); UI component consolidation; FOC received-vs-granted; museum open-day catalogue.
