# DB_REF_SAFETY_REPORT — Phase 0 (Safety Freeze & Environment Verification)

**Audit:** Prototype-to-Production Verification
**Generated:** 1 July 2026
**Mode:** READ-ONLY audit. No source, UI, or schema changes. No production migrations.
**Evidence basis:** live git inspection + Supabase `list_migrations` + read-only `SELECT` counts. This report does not rely on any prior report.

---

## 1. Git environment (verified)

| Item | Value | Evidence |
|---|---|---|
| Repo root | `C:/DMC SOFT/DMC SOFTWARE` | `git rev-parse --show-toplevel` |
| Branch at audit start | `alpha-stabilization` | `git branch --show-current` |
| HEAD commit at audit start | `1488af525382e17f1d2a18ba3552a89116e64fce` (`1488af5`) | `git rev-parse HEAD` |
| Working tree status | **Clean except ONE untracked file** | `git status --short` |
| Untracked file | `KARVEN_ОТЧЁТ_дороботка_модулей.md` (the previous narrative report; harmless, documentation only — not source/schema) | `git status --short` |
| Audit branch created | `prototype-porting-verification-audit` (from `1488af5`) | `git checkout -b …` → "Switched to a new branch" |

**Conclusion:** working tree is effectively clean (only a documentation artifact untracked). Safe to proceed. All audit artifacts will be written on the `prototype-porting-verification-audit` branch.

---

## 2. Supabase projects (verified)

| Role | Project ref | Org | Region | Postgres |
|---|---|---|---|---|
| **PRODUCTION** | `urlwatjtibfloefdbizd` | `ihunjzavxioyspoqatuf` | ap-southeast-1 | 17.6 |
| **STAGING** | `gkdevhytpemrziqxzyeq` (`karven-staging`) | `ihunjzavxioyspoqatuf` | ap-southeast-1 | 17.6 |

Evidence: `list_projects`.

---

## 3. Migrations applied per environment (verified via `list_migrations`)

Both environments are at the **same logical schema level** — the final applied migration on each is `reservation_note` (our file `0051`).

### Production `urlwatjtibfloefdbizd` — 52 migration records
Applied individually, foundation → reservation_note. The **module-porting migrations were applied to production** on 2026-06-30:

| File | Prod migration version (timestamp) |
|---|---|
| 0041_landmark_catalogue | 20260630131634 |
| 0042_restaurant_catalogue | 20260630134228 |
| 0043_guide_catalogue | 20260630135137 |
| 0044_transport_catalogue | 20260630135743 |
| 0045_hotel_management | 20260630141052 |
| 0046_office_management | 20260630141923 |
| 0047_optionals_extra_catalogues | 20260630142526 |
| 0048_itinerary_constructor | 20260630143527 |
| 0049 tour_library_capture | 20260630144818 |
| 0050 quotation_pipeline | 20260630145856 |
| 0051 reservation_note | 20260630151926 |

### Staging `gkdevhytpemrziqxzyeq` — 16 migration records
Bootstrapped via two batch migrations (`batch1_0001_0019`, `batch2_0020_0037`) on 2026-06-30, then the same individual migrations `0038 → 0051` as production. End state identical (`reservation_note`).

**Consistency check:** ✅ prod and staging both terminate at `reservation_note` (0051). No drift in final schema level detected at the migration-ledger level. (Table-level column parity will be verified in Phase 7.)

---

## 4. Was production modified during the recent module-porting work?

**YES — schema was modified on production.** Migrations `0041`–`0051` (11 migrations) were applied to the **production** project on 2026-06-30 (timestamps above). These are DDL changes: new catalogue tables (landmark, restaurant, guide, transport), office/hotel management columns, optionals/extra-service tables, itinerary-constructor tables, tour-library capture fields, quotation pipeline date fields, and the reservation_note table + RLS.

This contradicts a pure "staging-only" testing posture. It is **not, by itself, dangerous** given the data finding in §5, but it is the reason for the forward rule in §6.

---

## 5. Does real production data exist?

**NO real business data exists in production.** Read-only row counts (prod, `SELECT count(*)`):

| Table | Rows |
|---|---|
| reservation | 0 |
| quotation | 0 |
| partner | 0 |
| invoice | 0 |
| traveler | 0 |
| payment | 0 |
| audit_log | 0 |
| supplier | 3 (demo seed hotels) |
| auth.users | 1 (owner login) |

**Conclusion:** production is **schema-complete but data-empty** — it contains only demo seed suppliers and a single auth user (the owner). Therefore the porting migrations applied to production operated on an empty database; **no real operational data was ever at risk**. Production is effectively a second "clean" environment at this time.

---

## 6. Security posture (verified, Phase 0 snapshot)

`get_advisors(security)` on **both** projects returns only 2 pre-existing items, **no new issues** from migrations 0041–0051:
- `invoice_counter` — RLS enabled, no policy (INFO). By design: written only by a SECURITY-DEFINER function; no client access intended.
- Leaked-password protection disabled (WARN) — an Auth dashboard toggle; owner deploy step.

New tables from the porting work (`reservation_note`, `program_template_version`, catalogues) all have RLS policies — no `rls_enabled_no_policy` flags for them.

---

## 7. Forward rule (binding for the rest of this work)

> **No new migration may be applied to PRODUCTION (`urlwatjtibfloefdbizd`) without explicit, written owner approval.**
> Staging (`gkdevhytpemrziqxzyeq`) may be used freely for verification.
> During this audit: **zero** DDL on either environment; only read-only `SELECT` for evidence.

---

## 8. Phase 0 verdict

✅ Environment is safe to audit. Working tree clean (bar one doc). Audit branch created. DB refs confirmed. Production carries the porting schema **but is data-empty** (no data-loss exposure). Forward migration rule recorded. Proceeding to Phase 1 (verified prototype inventory) under full read-only freeze.
