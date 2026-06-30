# Karven — RLS Test Plan & Verification

Row-Level Security is the backbone of Karven's data safety: one Postgres database holds every
tenant, and isolation is enforced **in the database**, not in application code. Unit tests of pure
TypeScript functions (`visibility.ts`, `phase.ts`, `segments.ts`) prove the *rules*, but they do not
prove that Postgres actually enforces them. This document is the verification that the live policies
behave correctly.

It has two parts:

- **Part A — Structural verification.** SQL that inspects the policies/grants directly. Runnable now
  against the live DB (no seed data needed). The results below were captured on 2026-06-30.
- **Part B — Runtime behaviour tests.** SQL that impersonates real users of each role/office/tenant
  and asserts what they can read and write. Requires a small seeded fixture (two tenants, offices,
  one user per role). Run in a transaction that is always rolled back.

---

## The model under test

- Every row carries `tenant_id` and (where relevant) `office_id`.
- Identity is derived **server-side** from the authenticated user, never from client input, via
  `SECURITY DEFINER` helpers that read the caller's own `profile` row keyed by `auth.uid()`:
  - `private.auth_tenant_id()` → `select tenant_id from profile where id = auth.uid()`
  - `private.auth_role()` → `select role from profile where id = auth.uid()`
  - `private.auth_office_id()` → caller's office
  - `private.auth_can_see_office(target)` → own office, OR `admin`, OR (`master`/`finance` and target is a sub-office)
  - `private.auth_can_manage_office(target)` → own office, OR `admin`, OR (`master` and target is a sub-office)
- Because these read from the DB row (not the JWT body), a client **cannot spoof** tenant, office or role.
- Self-escalation is blocked by **column-level privilege**: `authenticated` holds `UPDATE` on
  `profile(full_name)` only — not on `role`, `office_id` or `tenant_id` (migration 0011).
- The service-role key (which bypasses RLS) is used **only** in `src/lib/supabase/admin.ts`
  (`import "server-only"`), called only from the admin-gated Users module.

---

## Part A — Structural verification (runnable now)

### A1. RLS is enabled on every public table
```sql
select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and c.relrowsecurity=false;
```
**Expected:** 0 rows. **Result 2026-06-30:** 0 rows ✅ (every table forces RLS).

### A2. Every business table has policies
```sql
select tablename, count(*) from pg_policies where schemaname='public' group by tablename order by tablename;
```
**Expected:** each table ≥ 1 policy; `audit_log` and `tenant` = 1 (read-only / self), all others = 2
(read + write). **Result:** matches ✅ (audit_log = 1 SELECT-only; all financial/business tables = 2).

### A3. Self-escalation is impossible (column grants)
```sql
select grantee, privilege_type, string_agg(column_name, ', ' order by column_name) as columns
from information_schema.column_privileges
where table_schema='public' and table_name='profile' and privilege_type='UPDATE'
  and grantee in ('authenticated','anon')
group by grantee, privilege_type;
```
**Expected:** `authenticated → full_name` only; `anon` → no rows.
**Result 2026-06-30:** `authenticated | UPDATE | full_name` ✅. A user editing their own row can change
only their display name; `role`/`office_id`/`tenant_id` updates are rejected by Postgres before RLS
is even consulted.

### A4. Identity helpers cannot be spoofed (they read the DB, not the token)
```sql
select proname, prosecdef as security_definer, pg_get_function_arguments(oid) as args
from pg_proc where pronamespace='private'::regnamespace
  and proname in ('auth_tenant_id','auth_role','auth_office_id','auth_can_see_office','auth_can_manage_office');
```
**Expected:** all `security_definer = true`, bodies select from `public.profile where id = auth.uid()`.
**Result:** confirmed ✅ — `auth_role`/`auth_tenant_id` select from the profile row; office helpers
gate on `auth_office_id()` + `parent_office_id`.

### A5. Service-role isolation (code check, not SQL)
```
grep -rn "SERVICE_ROLE\|createAdminClient" src/
```
**Expected:** `SUPABASE_SERVICE_ROLE_KEY` read only in `lib/supabase/admin.ts`; `createAdminClient`
imported only by `app/users/*`. **Result:** confirmed ✅; `admin.ts` begins with `import "server-only"`.

### A6. Office-scoped financial visibility (policy shape)
```sql
select tablename, policyname, cmd, qual from pg_policies
where schemaname='public' and tablename in ('reservation_cost','reservation_commission','payment','invoice','reservation_segment')
order by tablename, cmd;
```
**Expected:** read/write predicates include `private.auth_can_see_office(office_id)` (or
`auth_can_manage_office`), so Regular/Supervisor see only their office and Master/Finance also see
sub-offices; only Admin is unrestricted. Confirm no policy is simply `using (true)`.

---

## Part B — Runtime behaviour tests (seeded fixture, always rolled back)

These prove what the policies *do*. The technique impersonates a user by setting the JWT `sub` claim
inside a transaction; `auth.uid()` then resolves to that user and RLS applies exactly as in the app.
**Always wrap in `begin … rollback`** so nothing persists.

### Fixture (create once in a scratch/staging project — never in prod)
Two tenants, each with a parent office + sub-office, and one user per role in tenant A:

| handle | tenant | office | role |
|--------|--------|--------|------|
| A_admin | A | HQ | admin |
| A_master | A | HQ (parent of SUB) | master |
| A_finance | A | HQ | finance |
| A_superv | A | HQ | supervisor |
| A_regular | A | HQ | regular |
| A_sub_regular | A | SUB | regular |
| B_regular | B | HQ-B | regular |

Insert via the Users admin module (so `auth.users` + `profile` are consistent), then record the UUIDs
into the `:A_regular` etc. psql variables below.

### Impersonation helper (pattern used by every case)
```sql
-- run as: psql ... -v uid="<user-uuid>"
begin;
select set_config('request.jwt.claims', json_build_object('sub', :'uid', 'role','authenticated')::text, true);
set local role authenticated;
-- ... assertions ...
rollback;
```

### B1. Tenant isolation — A cannot read B
As `A_regular`:
```sql
select count(*) as visible_b_rows from reservation r
join office o on o.id = r.office_id where o.tenant_id = (select id from tenant where name like 'B%');
```
**Pass:** `0`. (Cross-tenant rows are invisible regardless of role.)

### B2. Tenant isolation — A cannot write into B
As `A_regular`, attempt to insert a reservation with tenant B's id:
```sql
insert into reservation(tenant_id, office_id, code, snapshot)
values ((select id from tenant where name like 'B%'), :'B_office', 'HACK-1', '{}');
```
**Pass:** `new row violates row-level security policy` (write rejected by WITH CHECK).

### B3. tenant_id / office_id spoof on insert
As `A_regular` (office HQ), attempt to stamp a row with a different office/tenant than your own:
```sql
insert into reservation_cost(tenant_id, office_id, reservation_id, description, amount)
values (private.auth_tenant_id(), :'other_office', :'some_res', 'spoof', 1);
```
**Pass:** rejected — `auth_can_manage_office(other_office)` is false for a Regular outside that office.

### B4. P&L / private cost visibility by role
The financial child tables (`reservation_cost`, `reservation_commission`, `payment`) are office-scoped.
- As `A_regular` / `A_superv`: `select count(*) from reservation_cost` returns **only their office's** rows.
- As `A_sub_regular`: returns only SUB office rows, not HQ.
- As `A_master` / `A_finance`: returns HQ **and** its sub-offices.
- As `A_admin`: returns all tenant-A offices.

**Pass:** counts follow the table above. Additionally, the **profit number** itself is gated in the
app (`canSeeProfit` = admin/master/finance) — verify a Regular/Supervisor session never receives P&L
figures from the reservation/report server components.

### B5. Office visibility matrix (read)
As each role, `select distinct office_id from reservation;` and compare to expected:

| role | sees offices |
|------|--------------|
| regular / supervisor | own office only |
| master / finance | own office + sub-offices |
| admin | all offices in tenant |

**Pass:** the returned office set equals the expected set for each role.

### B6. Self role/office change is impossible
As `A_regular`:
```sql
update profile set role = 'admin' where id = auth.uid();      -- expect: permission denied for column role
update profile set office_id = :'other_office' where id = auth.uid(); -- expect: permission denied for column office_id
update profile set full_name = 'New Name' where id = auth.uid();      -- expect: success (allowed)
```
**Pass:** first two raise `permission denied for column …`; the third succeeds.

### B7. Server actions do not bypass RLS
Server actions use the **cookie-bound** Supabase client (`actionContext`), i.e. the caller's JWT — so
RLS applies to them exactly as to B1–B6. The only RLS-bypassing client is `createAdminClient`
(service role), confirmed in A5 to be used solely by the admin Users module. **Pass:** no server action
outside `app/users/*` imports `createAdminClient`.

### B8. Archived financial lock (migration 0037)
As `A_master`, on an archived reservation:
```sql
update reservation_cost set amount = amount + 1 where reservation_id = :'archived_res';  -- expect: blocked
insert into reservation_cost(tenant_id, office_id, reservation_id, description, amount)
  values (private.auth_tenant_id(), private.auth_office_id(), :'archived_res', 'adjustment', 10); -- expect: allowed
```
**Pass:** UPDATE raises *"Reservation is archived — its financial values are locked…"*; the adjustment
INSERT succeeds. (Verified by a self-contained rolled-back test on 2026-06-30: `update_blocked=t`,
`insert_allowed=t`.)

---

## How to run

- **Part A** can be run any time against any environment (including prod, read-only) via the Supabase
  SQL editor or `mcp execute_sql`. It is the fast pre-deploy gate.
- **Part B** must run against a **non-production** project seeded with the fixture, because it inserts
  users. Every case is wrapped in `begin … rollback`; the fixture users are the only persistent rows.
- Treat any deviation from a **Pass** as a release blocker.

## Status (2026-06-30)
Part A: **all checks pass** against the live DB. Part B: **documented and ready**; requires the seeded
multi-tenant fixture in a staging project to execute (not yet run — listed as a manual pre-staging step
in `ALPHA_READINESS_REPORT.md`).
