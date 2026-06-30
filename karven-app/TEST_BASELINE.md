# Karven — Test Baseline (alpha smoke-test freeze)

This records the exact frozen state of the app and database at the start of the owner alpha smoke
test, so we can always return to a known-good point.

## Snapshot
| Item | Value |
|------|-------|
| Date / time | 2026-06-30, 09:46 (local) |
| Git branch | `alpha-stabilization` |
| Baseline commit | tag **`alpha-smoke-test-baseline-2026-06-30`** — get the hash with `git rev-parse alpha-smoke-test-baseline-2026-06-30` (also shown in chat) |
| Previous HEAD before freeze | `cba0e7a` |
| Latest migration | **0040** (`0040_function_search_path.sql`) |
| Staging Supabase ref | **`gkdevhytpemrziqxzyeq`** (project "karven-staging", free tier) |
| Production Supabase ref | `urlwatjtibfloefdbizd` (UNTOUCHED, not deployed) |
| App environment target | **Local dev** (`npm run dev`) pointed at **staging** |
| Points to staging, not production? | **YES** — `.env.local` `NEXT_PUBLIC_SUPABASE_URL` = `https://gkdevhytpemrziqxzyeq.supabase.co` (staging). It must NOT contain the production ref `urlwatjtibfloefdbizd`. |

## Quality gates (all green at freeze)
| Check | Command | Result |
|-------|---------|--------|
| Typecheck | `npx tsc --noEmit` | **PASS** — 0 errors |
| Lint | `npx next lint` | **PASS** — no warnings/errors |
| Unit tests | `npx vitest run` | **PASS** — 26 files, **168/168** |
| Production build | `npm run build` | **PASS** — compiled, static pages generated, exit 0 |

## RLS Part B (security) — summary
Run on staging with a 2-tenant fixture under real per-role auth. **All cases pass** (full evidence in
`RLS_PART_B_RESULTS.md`):
- B1 tenant isolation (A cannot see B) — PASS
- B2/B3 tenant_id / office_id write spoof blocked — PASS
- B4 office-scoped cost visibility (admin=all, master/finance=own+sub, supervisor/regular=own) — PASS
- B5 office visibility matrix — PASS
- B6 self role/office change blocked (name allowed) — PASS
- B7 server actions respect RLS; service role isolated to admin module — PASS
- B8 archived financial lock (update blocked, adjustment insert allowed) — PASS

## Invoice Cancel + Reissue (Option A) — status
**Implemented and verified on staging** (not just listed):
- Sent invoice immutable — yes
- Cancel requires a reason — yes (blank rejected)
- Cancelled invoice kept in history — yes
- New invoice can be issued for the same reservation — yes
- New invoice gets the next sequential number (INV-00001 → INV-00002) — yes
- Cancellation reason recorded in `audit_log.reason` — yes

## Known limitations before alpha
See **`KNOWN_LIMITATIONS_BEFORE_ALPHA.md`** — these are accepted for alpha and should NOT be reported
as bugs unless they behave worse than described there.

---

## Staging safety confirmation
- **Production DB is untouched** (`urlwatjtibfloefdbizd`) and the app is **not deployed** anywhere.
- **Staging DB is a separate project** (`gkdevhytpemrziqxzyeq`).
- **`.env.local` must contain ONLY** the staging URL + anon key (two lines). Nothing else is needed.
- **Service-role key is NOT required** for the owner test (only the admin Users screen needs it — skip it).
- **No secrets in public files or screenshots:** never paste the service-role key, DB password, or the
  staging login password into committed files, issue text, or screenshots. The anon key is public-safe.

---

## Rollback note (if you hit serious issues during the smoke test)

**Stop the local app:** in the terminal running `npm run dev`, press **Ctrl + C** (twice if needed).
Closing the terminal also stops it. (Stopping the app changes nothing in the database.)

**Return the code to the baseline:**
```
cd "C:\DMC SOFT\DMC SOFTWARE"
git stash            # park any accidental edits (optional)
git checkout alpha-smoke-test-baseline-2026-06-30
```
To go back to active work afterwards: `git checkout alpha-stabilization`.

**Preserve staging test data for debugging:** do **nothing** — just stop testing. The staging database
keeps all rows as-is. Note the reservation code / invoice number / time of the problem in the Issues
Log so it can be found later. Do **not** re-run or "redo" the action to make it look fixed.

**When NOT to manually edit broken records:** if something looks wrong, do **not** hand-fix the data in
the app or the database to work around it. A broken record is the evidence. Log it (step, expected,
actual, screenshot) and leave it. Fixing the software, not the record, is the point of alpha.

> Note: rolling back **code** does not roll back **staging data**. That is fine for alpha — staging is
> disposable and isolated from production. Do not reset staging data or delete fixture users.
