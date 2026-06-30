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

## 5. Backup before every migration (do this — it is the only real rollback for data)
Migrations are **forward-only** (no down-scripts). The database is the one thing that cannot be
recreated, so back it up **before** applying any new migration.

1. **Managed backups.** Supabase takes automatic daily backups on paid plans; Point-in-Time Recovery
   (PITR) is available as an add-on and is strongly recommended for production (lets you restore to any
   second). Confirm in Dashboard → Database → Backups which is active.
2. **Manual snapshot right before a migration (always):**
   ```bash
   # full logical backup (schema + data)
   pg_dump "postgresql://postgres:[PASSWORD]@db.urlwatjtibfloefdbizd.supabase.co:5432/postgres" \
     --no-owner --format=custom --file "karven_backup_$(date +%Y%m%d_%H%M).dump"
   ```
   Keep the dump until the new migration has been verified in production. (Connection string:
   Dashboard → Project Settings → Database → Connection string.)
3. **Apply the migration** (Supabase CLI `supabase db push`, or paste the new `00NN_*.sql` in the SQL
   editor). Apply migrations **one at a time, in order**, and re-run `RLS_TEST_PLAN.md` Part A after.

### Rollback
- **App rollback (instant, safe):** redeploy the previous build. Railway and Vercel keep deployment
  history — open the prior successful deploy and "Redeploy"/"Rollback". App code has no persistent
  state, so this is always safe.
- **Database rollback:** there are no down-migrations. Options, in order of preference:
  1. If the bad migration is purely additive and harmless, write a new corrective migration forward.
  2. For a destructive/broken migration, restore from the pre-migration `pg_dump` (step 2) or PITR.
- **What CANNOT be auto-rolled-back:** any data written *after* the migration (new reservations,
  payments, etc.) is lost if you restore an older snapshot. This is why app rollback (code) is
  separated from DB restore (data) — prefer fixing forward in the DB and only restore as a last resort,
  accepting the data-loss window.

### If a migration fails midway
- Supabase runs each migration in a transaction, so a failed migration normally rolls **itself** back —
  the DB is left at the previous version. Verify with:
  ```sql
  select version, name from supabase_migrations.schema_migrations order by version desc limit 5;
  ```
- Fix the SQL and re-apply. Never edit an already-applied migration file; add a new numbered one.
- If the app is already deployed and now mismatches the schema, roll the **app** back to the matching
  build (above) until the DB is fixed.

## 6. Cron monitoring (14-day auto-archive)
The auto-archive runs as a **Supabase `pg_cron`** job in the database (not app/host cron):
`archive-completed-reservations`, schedule `0 2 * * *`, command `select private.archive_due_reservations();`.

Check it is registered and active:
```sql
select jobid, jobname, schedule, active, command from cron.job;
```
Inspect recent runs and detect failures:
```sql
select j.jobname, r.status, r.return_message, r.start_time, r.end_time
from cron.job_run_details r join cron.job j on j.jobid = r.jobid
where j.jobname = 'archive-completed-reservations'
order by r.start_time desc limit 14;
```
- **Healthy:** a row per day with `status = 'succeeded'`.
- **Failure signals:** `status = 'failed'` (read `return_message`), or **no row in the last ~25h**
  (job didn't fire — check `active = true` and that the `pg_cron` extension is enabled).
- **Manual catch-up** if a run was missed (idempotent — only archives reservations already 14 days past
  end): `select private.archive_due_reservations();`
- Optional: schedule a tiny daily check that alerts if the latest run is missing/failed (future).

## 7. Notes
- Migrations live in `supabase/migrations/`. The live prod DB already has `0001`–`0037`; for any NEW
  environment run them in order.
- Sensitive changes (costs, prices, invoice lines, payments, penalties, commissions, status, role/office)
  are recorded append-only in `audit_log` (migration 0036). Archived reservations are financially
  locked at the DB (migration 0037) — corrections go in as adjustment entries.
- Known deferred items (non-blocking): `postcss` moderate vuln inside Next (wait for a Next patch or add
  an npm `override`); UI component consolidation; FOC received-vs-granted; museum open-day catalogue.
