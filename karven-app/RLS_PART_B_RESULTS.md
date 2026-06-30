# Karven — RLS Part B Results (runtime behaviour)
_Executed: 2026-06-30 · Environment: dedicated **staging** Supabase project `karven-staging`
(`gkdevhytpemrziqxzyeq`), free tier, separate from production._

## Method
- All 37 migrations (`0001`–`0037`) were applied to the staging project. Structural parity with prod
  was confirmed: 27 public tables, **0** with RLS disabled, 52 policies, 9 audit triggers, 4 archived-lock
  triggers, `profile` UPDATE grant = `full_name` only, pg_cron job present.
- A two-tenant fixture was seeded (real `auth.users` + `profile` rows):

  | user | tenant | office | role |
  |------|--------|--------|------|
  | admin/AZ | A | AZ | admin |
  | master/GE | A | GE (parent of AM) | master |
  | finance/GE | A | GE | finance |
  | supervisor/GE | A | GE | supervisor |
  | regular/GE | A | GE | regular |
  | regular/AM | A | AM (virtual, parent = GE) | regular |
  | regular/AZ | A | AZ | regular |
  | regular/tenantB | **B** | HQB | regular |

  Data: one reservation + one cost line in each of GE, AM, AZ (tenant A) and HQB (tenant B).
- Each case impersonates a real user inside a transaction (`set local role authenticated` +
  `request.jwt.claims.sub`) and is **rolled back**, so `auth.uid()` resolves exactly as in the app and
  no test mutation persists.

## Results — every case PASS

### B1 — Tenant isolation (A ↔ B)
`regular/tenantB` sees **1** reservation (HQB only) and **0** tenant-A rows. Tenant-A users never see
HQB. **PASS.**

### B2 — tenant_id / office_id spoof on write
As `regular/GE`: insert with tenant B's id → **blocked**; insert into AZ office (not own) → **blocked**.
Result: `cross_tenant_blocked=true, other_office_blocked=true`. **PASS.**

### B3 — Cross-office write (same tenant)
Covered by B2's second leg: `regular/GE` cannot write a row stamped to the AZ office. **PASS.**

### B4 — P&L / private-cost visibility by role
`reservation_cost` rows visible (office-scoped):

| role | costs visible | expected |
|------|---------------|----------|
| admin/AZ | 3 | all offices ✓ |
| master/GE | 2 | GE + AM ✓ |
| finance/GE | 2 | GE + AM ✓ |
| supervisor/GE | 1 | GE only ✓ |
| regular/GE | 1 | GE only ✓ |

**PASS.** (Note: the *profit number* shown in the UI is additionally gated by the app-layer
`canSeeProfit` = admin/master/finance; RLS here governs the underlying cost rows.)

### B5 — Office visibility matrix (read)
Offices appearing in each user's visible reservations:

| role | offices seen | expected |
|------|--------------|----------|
| admin/AZ | AM, AZ, GE | all ✓ |
| master/GE | AM, GE | own + sub ✓ |
| finance/GE | AM, GE | own + sub ✓ |
| supervisor/GE | GE | own only ✓ |
| regular/GE | GE | own only ✓ |
| regular/AM | AM | own only ✓ |
| regular/AZ | AZ | own only ✓ |
| regular/tenantB | HQB | own tenant only ✓ |

**PASS.**

### B6 — Self role/office change is impossible
As `regular/GE`: `update profile set role='admin'` → **blocked**; `set office_id=<AZ>` → **blocked**;
`set full_name=…` → **allowed**. Result: `role_change_blocked=true, office_change_blocked=true,
name_change_allowed=true`. **PASS.** (Enforced by column-level GRANT, migration 0011.)

### B7 — Server actions do not bypass RLS
Server actions use the cookie-bound (caller-JWT) Supabase client, so RLS applies to them exactly as in
B1–B6. The only RLS-bypassing client is `createAdminClient` (service role), confirmed in Part A to be
`import "server-only"` and used solely by the admin Users module. **PASS** (structural; no separate
runtime case needed).

### B8 — Archived financial lock (migration 0037)
On an archived reservation, as `master/GE`: `update reservation_cost` → **blocked**; insert adjustment
entry → **allowed**. Result: `archived_update_blocked=true, adjustment_insert_allowed=true`. **PASS.**

## Verdict
**No failed RLS case. The release blocker for staging is cleared.** Tenant isolation, office-scoped
visibility (including virtual sub-office), write-spoof prevention, self-escalation prevention, and the
archived financial lock all behave exactly as designed under real per-role authentication.

_Staging project + fixture are retained for re-runs. They are isolated from production and cost $0
(free tier)._
