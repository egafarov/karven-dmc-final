# P1-B2: Multi-Office Scoping & RLS Audit Plan

**Scope:** Map how office/tenant/role scoping is enforced at the APP layer (server components + server actions), per data domain. Understand where RLS protects cross-office visibility; identify gaps where tightened RLS would break existing code paths.

**Status:** Planning only — no code changes.

**Date:** 2026-07-02

---

## Executive Summary

Karven uses **Postgres Row-Level Security (RLS)** as the primary isolation mechanism. Every data row carries `tenant_id` (cross-tenant) and `office_id` (cross-office within a tenant). The app server-side relies on RLS policies to enforce visibility rules instead of repeating filters in every server action / page component.

### Key Findings

1. **Session Context:** All server actions derive `tenantId`, `officeId`, and `role` from the user's profile via `actionContext()`.
2. **Client Type Split:** User-scoped client (`createClient()`) applies RLS; admin client (`createAdminClient()`) bypasses RLS (service-role key, used only in `/users` module for Supabase Auth management).
3. **RLS Strategy:** Policies delegate to SECURITY DEFINER helper functions (`private.auth_can_see_office`, `private.auth_can_manage_office`) to gate visibility. Master/Finance see their office + virtual sub-offices; Admin sees all; Regular/Supervisor see only their office.
4. **Virtual Offices (AM under GE):** Modeled via `office.parent_office_id` UUID. Core rules in migration 0032 (select) and 0033 (write).
5. **APP-Layer Filtering:** Most pages omit explicit `office_id` filtering, trusting RLS. Reports page adds optional office picker; most other list pages do not filter.
6. **Breaking RLS Tightening:** Reports page, dashboard (if cross-office aggregation exists), and any page querying multiple financial tables with `.in()` will break if office scoping becomes mandatory at SELECT.

### Critical Gap

**The AM/GE "virtual office under parent" rule is not yet wired into the finance visibility helpers.** `canSeeAllOfficeFinance()` returns `true` only for `role === 'admin'`; Master users in the parent office (GE) do not automatically see sub-office (AM) P&L. This is correct behavior (sub-office should be its own P&L) but the rule is not documented.

---

## Part 1: Session Context & Role Scoping

### 1.1 Session Context Provider

**File:** `/src/lib/supabase/actionContext.ts`

```typescript
export async function actionContext() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");
  const { data: profile } = await supabase
    .from("profile").select("tenant_id, office_id, role").eq("id", user.id).single();
  if (!profile) throw new Error("No profile for this user.");
  if (!profile.office_id) throw new Error("Your profile has no office assigned — ask an admin to set it.");
  return {
    supabase,
    userId: user.id,
    tenantId: profile.tenant_id as string,
    officeId: profile.office_id as string,
    role: profile.role as string,
  };
}
```

**Key:** Every server action **must** call `actionContext()` (or `createClient()` for read-only). The user's office is fetched from the profile row (not guessed, not from JWT). A profile with no office throws an error.

### 1.2 Client Types

#### User-Scoped Client (applies RLS)
**File:** `/src/lib/supabase/server.ts`

```typescript
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { /* cookie setup */ }
  );
}
```

This is the standard `@supabase/ssr` client. Rows returned are filtered by Postgres policies **before leaving the database**.

#### Admin Client (bypasses RLS)
**File:** `/src/lib/supabase/admin.ts`

```typescript
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY; // ← bypasses RLS
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set.");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set...");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
```

**Usage:** `/src/app/users/actions.ts` only. Marked `import "server-only"`. Used to manage Supabase Auth (email verification, user deactivation) which is outside Postgres RLS.

### 1.3 Role Capability Matrix

**File:** `/src/lib/auth/capabilities.ts`

```typescript
export const CAPABILITIES: Capability[] = [
  { key: "own_office_records", label: "See own-office records (quotes, reservations, documents)", roles: ["admin", "master", "supervisor", "regular", "finance"], note: "office scope enforced by RLS" },
  { key: "all_office_finance", label: "Consolidated cross-office finance view", roles: ["admin"], note: "canSeeAllOfficeFinance" },
  { key: "see_profit", label: "See profit / P&L / margin", roles: ["admin", "master", "finance"], note: "canSeeProfit" },
  { key: "reports_finance", label: "Reports: finance columns + by-office export", roles: ["admin", "master", "finance"], note: "same canSeeProfit gate (P0-3)" },
  // ...
];
```

**All roles** can see their own office. Only **admin** sees all offices' finance. Master/Finance are scoped to their office + virtual sub-offices via RLS.

---

## Part 2: RLS Architecture

### 2.1 Helper Functions (Migrations 0003, 0006, 0032)

**Private schema, SECURITY DEFINER, read from profile table to prevent spoofing:**

```sql
-- Tenant (from 0003)
create or replace function private.auth_tenant_id() returns uuid
  language sql stable security definer set search_path = public
  as $$ select tenant_id from public.profile where id = auth.uid() $$;

-- Role (from 0003)
create or replace function private.auth_role() returns text
  language sql stable security definer set search_path = public
  as $$ select role from public.profile where id = auth.uid() $$;

-- Office (from 0006)
create or replace function private.auth_office_id() returns uuid
  language sql stable security definer set search_path = public
  as $$ select office_id from public.profile where id = auth.uid() $$;

-- Office visibility (from 0032) — the KEY FUNCTION for multi-office scoping
create or replace function private.auth_can_see_office(target uuid)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select
    target = private.auth_office_id()                  -- own office
    or private.auth_role() = 'admin'                   -- or admin (all offices)
    or (private.auth_role() = any (array['master','finance'])
        and exists (select 1 from public.office o
                    where o.id = target and o.parent_office_id = private.auth_office_id())); -- or master/finance seeing sub-office
$$;
```

**Logic:** A user can see office `target` if:
1. It's their own office, **OR**
2. They are admin, **OR**
3. They are master/finance AND `target` is a virtual sub-office of their office.

This is the single source of truth for cross-office visibility.

### 2.2 SELECT Policies (Migration 0032)

Applied to: `reservation`, `quotation`, `reservation_cost`, `payment`, `reservation_commission`, `invoice`, `optional_tour`, `guide_cash`, `reservation_hold`, `traveler`, `itinerary_day`.

```sql
create policy reservation_select on public.reservation for select
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
```

**Effect:** A Regular user in office AZ sees only AZ reservations. A Master in GE sees GE + all virtual sub-offices (AM if it's a sub-office of GE). Admin sees all.

**Pre-0032 behavior:** Master/Finance saw all offices via `private.auth_role() in ('admin','master','finance')`. Tightened in 0032.

### 2.3 WRITE Policies (Migration 0033)

Financial tables (cost, payment, commission, invoice, optional_tour, guide_cash, hold): same `auth_can_see_office` as SELECT.

Operational tables (reservation, quotation, traveler, itinerary_day): use `auth_can_manage_office` (excludes finance from write; finance can see but not edit operational records).

```sql
create or replace function private.auth_can_manage_office(target uuid)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select
    target = private.auth_office_id()
    or private.auth_role() = 'admin'
    or (private.auth_role() = 'master'
        and exists (select 1 from public.office o
                    where o.id = target and o.parent_office_id = private.auth_office_id()));
$$;
```

**Effect:** Finance can view sub-office records but cannot create/edit them.

---

## Part 3: Per-Domain Scoping Analysis

### Domain: Quotations

**Session Context:** `actionContext()` → `tenantId`, `officeId`, `role`.

**List Page:** `/src/app/quotations/page.tsx`
- Query: `.from("quotation").select(...).order("created_at")` — **no office filter**.
- RLS: Policy filters to user's office + accessible sub-offices.
- **Client:** User-scoped.
- **Office Filter Present:** No explicit filter; RLS-gated.
- **Role Gates:** Display uses `canSeeProfit()` to hide P&L for Supervisor/Regular.

**Save Action:** `/src/app/quote/actions.ts::saveQuotation()`
```typescript
const { supabase, userId, tenantId, officeId } = await actionContext();
// Partner must belong to this office
if (input.partnerId) {
  const { data: p } = await supabase.from("partner").select("office_id").eq("id", input.partnerId).single();
  if (p.office_id !== officeId) throw new Error("That partner belongs to another office.");
}
const { data, error } = await supabase.from("quotation").insert({
  tenant_id: tenantId, office_id: officeId,  // ← from actionContext
  partner_id: input.partnerId || null,
  // ...
});
```

**Office Filter:** ✅ Explicit check that partner's office matches user's office; insert sets `office_id` from context.

**Versioning:** `saveQuotationVersion()` **inherits** office from the source quotation (not from the actor), preserving co-work attribution.

**Client Type:** User-scoped.

---

### Domain: Reservations

**Session Context:** `actionContext()` → `tenantId`, `officeId`, `role`.

**List Page:** `/src/app/reservations/page.tsx`
- Query: `.from("reservation").select("id,code,title,partner_name,...").order("created_at", { ascending: false })` — **no office filter**.
- RLS: Policy filters by `auth_can_see_office(office_id)`.
- **Client:** User-scoped.
- **Office Filter Present:** No explicit filter; RLS-gated.
- **Role Gates:** Display uses `canSeeFinance = ["admin", "master", "finance"].includes(role)`.

**Cost Actions:** `/src/app/reservations/costActions.ts`
```typescript
const { supabase, userId, tenantId, officeId } = await actionContext();
const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id, snapshot").eq("id", reservationId).single();
if (!r) throw new Error("Not found or not permitted.");
// Re-selects the reservation; RLS gates it. If user cannot see the office, query returns nothing.
const { error } = await supabase.from("reservation_cost").insert({
  tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId, ...
});
```

**Office Filter:** ✅ Implicit (re-select before write; RLS gate prevents cross-office edits).

**Client Type:** User-scoped (RLS enforces).

---

### Domain: Reservation Documents (Voucher, Invoice, Itinerary)

**Pages:**
- `/src/app/reservations/[id]/voucher/page.tsx` (voucher print)
- `/src/app/invoices/[id]/page.tsx` (invoice view/edit)
- `/src/app/reservations/[id]/final-itinerary/page.tsx` (itinerary print)

**RLS on tables:** `invoice`, `itinerary_day` — filtered by `auth_can_see_office(office_id)`.

**Office Filter:** ✅ Inherited from reservation via RLS; no explicit app-layer filter.

**Client Type:** User-scoped.

---

### Domain: Finance / P&L / AR / AP

**List Page:** `/src/app/reports/page.tsx`

```typescript
const office = sp.office || "";  // optional search param
let officeIds: string[] | null = null;
if (office) {
  if (mode === "parent") officeIds = [office];
  else if (mode === "child") officeIds = childIds.length ? childIds : ["00000000-0000-0000-0000-000000000000"];
  else officeIds = [office, ...childIds];  // combined = parent + children
}

let resQuery = supabase
  .from("reservation").select("...")
  .gte("start_date", from).lte("start_date", to);
if (officeIds) resQuery = resQuery.in("office_id", officeIds);  // ← explicit filter IF office is selected
const { data: reservations } = await resQuery.order("start_date");
```

**Office Filter:** ✅ Explicit `.in("office_id", officeIds)` when an office is selected in the picker. If no office selected, **NO filter** — defaults to all accessible offices via RLS.

**Role Gates:**
- `canSeeProfit()` → `["admin", "master", "finance"].includes(role)`
- `canSeeAllOfficeFinance()` → `role === "admin"` (consolidation view)

**Export Payloads:** Finance fields (cost, profit, margin, AP) **never serialized** if `canSeeProfit()` is false — gated server-side before sending to client (P0-3).

**Client Type:** User-scoped.

**⚠️ Breaking Risk:** If RLS were tightened to require explicit office in every SELECT, this page would need updating to default to the user's office instead of "all accessible offices."

---

### Domain: Supplier Costs / Cost Sheet

**List Page:** None (inline in reservation detail).

**Actions:** `/src/app/reservations/costActions.ts`

```typescript
const { supabase, userId, tenantId, officeId } = await actionContext();
const { data: r } = await supabase.from("reservation").select("tenant_id, office_id, snapshot").eq("id", reservationId).single();
const { error } = await supabase.from("reservation_cost").insert({
  tenant_id: r.tenant_id, office_id: r.office_id, ...  // ← inherited from reservation
});
```

**Office Filter:** ✅ Implicit (re-select; RLS gates).

**Role Gates:**
- `canEditMoney(role, status, startDate, today)` — anyone before tour start; only Master/Admin/Finance after.
- Post-start edits must include a reason (correction mechanism, migration 0037).

**Client Type:** User-scoped.

---

### Domain: Partners / CRM

**List Page:** `/src/app/partners/page.tsx`

```typescript
const { data: rows } = await supabase
  .from("partner")
  .select("id,code,name,country,tier,status,currency,default_commission_pct,active")
  .order("name");
```

**No explicit office filter.** RLS policy:
```sql
create policy partner_select on public.partner for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
```

**Original (pre-0032):** Master/Finance saw all offices' partners.
**Current (0032+):** **⚠️ Partner RLS was NOT updated in 0032** — still uses old `office_id = auth_office_id() OR role IN (admin/master/finance)` rule, not `auth_can_see_office()`.

**This is a gap.** Master in GE should see GE + AM (if AM is a sub-office), but current RLS doesn't model that. Needs update to use `auth_can_see_office(office_id)` for consistency.

**Office Filter Present:** No explicit app-layer filter; RLS gates but with **inconsistent logic**.

**Client Type:** User-scoped (RLS—but needs tightening).

---

### Domain: Hotels / Rates

**List Page:** `/src/app/hotels/page.tsx`

```typescript
const [{ data: hotels }, { data: rates }, ...] = await Promise.all([
  supabase.from("supplier").select("*").eq("category", "hotel").order("name"),
  supabase.from("hotel_rate").select("*"),
  // ...
]);
```

**No explicit office filter.** RLS policy:
```sql
create policy supplier_select on public.supplier for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
```

**Same issue as partners:** Old rule, not using `auth_can_see_office()`.

**Office Filter Present:** No explicit app-layer filter; RLS gates with **old logic**.

**Client Type:** User-scoped.

---

### Domain: Guides

**List Page:** `/src/app/guides/page.tsx`

```typescript
const [{ data: guides }, { data: rates }] = await Promise.all([
  supabase.from("guide").select("*").order("last_name").order("first_name"),
  supabase.from("guide_rate").select("*").order("amount", { ascending: false }),
]);
```

**No office column.** RLS:
```sql
create policy guide_select on public.guide for select using (tenant_id = private.auth_tenant_id());
```

**Tenant-scoped only** (no office isolation). All users in a tenant see all guides.

**Office Filter Present:** ❌ No office scoping.

**Client Type:** User-scoped (tenant-only isolation).

---

### Domain: Restaurants

**List Page:** `/src/app/restaurants/page.tsx`

```typescript
const [{ data: restaurants }, { data: venues }] = await Promise.all([
  supabase.from("restaurant").select("*").order("name"),
  supabase.from("restaurant_venue").select("*"),
]);
```

**No office column.** RLS:
```sql
create policy restaurant_select on public.restaurant for select using (tenant_id = private.auth_tenant_id());
```

**Tenant-scoped only.**

**Office Filter Present:** ❌ No office scoping.

**Client Type:** User-scoped (tenant-only).

---

### Domain: Transport

**List Page:** `/src/app/transport/page.tsx`

```typescript
const [{ data: vehicles }, { data: rates }] = await Promise.all([
  supabase.from("vehicle").select("*").order("name"),
  supabase.from("transport_rate").select("*"),
]);
```

**No office column.** RLS: tenant-scoped only.

**Office Filter Present:** ❌ No office scoping.

**Client Type:** User-scoped (tenant-only).

---

### Domain: Extra Services

**List Page:** `/src/app/extra-services/page.tsx`

Handled as `supplier` with `category = 'extra'`. Same RLS as hotels/suppliers (old rule, not `auth_can_see_office()`).

**Office Filter Present:** No explicit app-layer; RLS uses old logic.

**Client Type:** User-scoped.

---

### Domain: Settings / Brands / Numbering / FX

**Pages:**
- `/src/app/settings/page.tsx` → FxDefaultsManager, NumberingManager, BrandsManager, etc.

**RLS:**
```sql
create policy brand_select on public.brand for select
  using (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master'));
```

**Tenant-scoped, role-gated to admin/master only.** No office scoping.

**Office Filter Present:** ❌ No office scoping; role-only.

**Client Type:** User-scoped.

---

### Domain: Itinerary Constructor / Tour Library

**List Page:** `/src/app/library/page.tsx`

```typescript
const [{ data: templates }, { data: landmarks }] = await Promise.all([
  supabase.from("program_template").select("id, name, countries, snapshot").order("name"),
  supabase.from("landmark").select("*").order("name"),
]);
```

**Landmark RLS:**
```sql
create policy landmark_select on public.landmark for select
  using (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
```

**Office-scoped** (old rule, not using `auth_can_see_office()`).

**Office Filter Present:** No explicit app-layer; RLS gates (old logic).

**Client Type:** User-scoped.

---

### Domain: Reports / Exports

**Covered above.** P0-3 gates finance fields by `canSeeProfit()`.

---

### Domain: Activity / Audit Log

**Read-only table:** `audit_log`

```sql
create policy audit_log_select on public.audit_log for select
  using (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master','finance'));
```

**Tenant-scoped, role-gated to admin/master/finance only.** No office isolation (by design — audit log shows all tenant activity).

**Office Filter Present:** ❌ No office scoping; role-only.

**Client Type:** User-scoped.

---

### Domain: Blackout Calendar

**List Page:** `/src/app/settings/BlackoutManager.tsx`

```typescript
const [{ data: blackouts }, { data: suppliers }] = await Promise.all([
  supabase.from("blackout").select("*").order("start_date"),
  supabase.from("supplier").select("id, name, office_id"),
]);
```

**Blackout RLS:**
```sql
create policy blackout_select on public.blackout for select
  using (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
```

**Office-scoped** (old rule).

**Office Filter Present:** No explicit app-layer; RLS gates (old logic).

**Client Type:** User-scoped.

---

### Domain: Reservation Notes

**Inline in reservation detail.** No separate list page.

**RLS:**
```sql
create policy reservation_note_select on public.reservation_note for select
  using (reservation_id in (select id from public.reservation where tenant_id = private.auth_tenant_id()));
```

**Inherited from reservation.** User can see notes if they can see the reservation (office-scoped).

**Office Filter Present:** ✅ Implicit (reservation's office_id).

**Client Type:** User-scoped.

---

### Domain: Users / Profiles

**List Page:** `/src/app/users/page.tsx`

```typescript
// Calls loadUsers() from lib/users/list.ts
const admin = createAdminClient();
const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
const { data: profiles } = await admin.from("profile").select("id, full_name, role, office_id, tenant_id");
```

**Admin client (service-role, bypasses RLS) used to list all tenant users.** Supabase Auth cannot be queried via RLS; service-role is necessary.

**Guards:** `requireAdmin()` (checks role is admin/master before calling).

**Office Filter Present:** No filter needed; admin bypass + role gate.

**Client Type:** Admin (service-role).

**⚠️ Code Review:** `canCreateUser()`, `setUserActive()` call `createAdminClient()` to update Supabase Auth. This is correct (necessary) but must be guarded by `requireAdmin()`.

---

## Part 4: Virtual Office Mapping (AM under GE)

### 4.1 Office Schema

**Migration 0001:**
```sql
create table if not exists public.office (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  code text not null,
  name text not null,
  kind text not null default 'real' check (kind in ('real','virtual')),
  parent_office_id uuid references public.office(id),  -- ← virtual office parent
  currency text not null default 'USD',
  unique (tenant_id, code)
);
```

**Kind:** 'real' = physical office with staff & logins. 'virtual' = accounting-only sub-office.

### 4.2 Validation

**File:** `/src/app/offices/actions.ts`

```typescript
export async function createOffice(input: OfficeInput): Promise<string> {
  const { supabase, tenantId } = await context();
  // ...
  if (kind === "virtual" && !input.parentOfficeId) throw new Error("A virtual office must have a parent (operating) office.");
  // ...
  const { data, error } = await supabase.from("office").insert({
    tenant_id: tenantId, code, name, kind,
    parent_office_id: kind === "virtual" ? (input.parentOfficeId || null) : null,
    // ...
  });
}

export async function updateOffice(id: string, input: OfficeInput): Promise<void> {
  // ...
  if (input.parentOfficeId === id) throw new Error("An office cannot be its own parent.");
  // ...
}

export async function deleteOffice(id: string): Promise<void> {
  // ...
  const { data: kids } = await supabase.from("office").select("code").eq("parent_office_id", id);
  if (kids?.length) throw new Error(`Cannot delete — it operates virtual office(s): ${kids.map((k) => k.code).join(", ")}...`);
}
```

**Rules:**
- Virtual office requires a parent.
- An office cannot be its own parent.
- Cannot delete an office that operates virtual sub-offices.

### 4.3 The Key RLS Rule (Migration 0032)

```sql
create or replace function private.auth_can_see_office(target uuid)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select
    target = private.auth_office_id()  -- own office
    or private.auth_role() = 'admin'   -- admin sees all
    or (private.auth_role() = any (array['master','finance'])
        and exists (select 1 from public.office o
                    where o.id = target and o.parent_office_id = private.auth_office_id()));  -- master/finance see sub-offices
$$;
```

**In English:**
- A Master in GE with `profile.office_id = GE_UUID` can see a reservation with `office_id = AM_UUID` if:
  - `AM.parent_office_id = GE_UUID`, AND
  - The query calls `auth_can_see_office(AM_UUID)`, which succeeds.

**Applied to:** All financial/operational tables (reservation, quotation, invoice, cost, etc.).

### 4.4 Handling in Reports (Optional Parent/Child View)

**File:** `/src/app/reports/page.tsx`

```typescript
const { data: offices } = await supabase.from("office").select("id, code, parent_office_id").order("code");
const officeCode = Object.fromEntries((offices ?? []).map((o) => [o.id, o.code]));
const childIds = (offices ?? []).filter((o) => o.parent_office_id === office).map((o) => o.id);

let officeIds: string[] | null = null;
if (office) {
  if (mode === "parent") officeIds = [office];
  else if (mode === "child") officeIds = childIds.length ? childIds : ["00000000-0000-0000-0000-000000000000"];
  else officeIds = [office, ...childIds];  // combined (parent + all children)
}

if (officeIds) resQuery = resQuery.in("office_id", officeIds);
```

**Logic:** When an office is selected, the app can show:
1. **Parent only** (this office, excluding sub-offices)
2. **Child only** (just the sub-offices)
3. **Combined** (this office + all sub-offices)

This allows a Master/Finance in GE to view GE and AM together, or separately.

**Caveat:** The child list is fetched **in the app**, not from RLS. If a user does not have access to sub-offices via RLS, they can still try to filter by them (but the query will return empty). This is fine for UX but could be tightened.

---

## Part 5: Admin Client Usage (Service-Role Bypass)

### 5.1 Files Using createAdminClient

**File:** `/src/app/users/actions.ts`

```typescript
import { createAdminClient } from "@/lib/supabase/admin";

export async function canCreateUser(input: CreateUserInput): Promise<void> {
  const ctx = await requireAdmin();  // ← role gate: must be admin/master
  const admin = createAdminClient();
  const { data: off } = await admin.from("office").select("id").eq("id", input.officeId).eq("tenant_id", ctx.tenantId).maybeSingle();
  if (!off) throw new Error("Selected office is not in your tenant.");
  // ...
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
}

export async function setUserActive(userId: string, active: boolean): Promise<void> {
  const ctx = await requireAdmin();  // ← role gate
  const admin = createAdminClient();
  // Uses admin.auth.admin.updateUser() — Supabase Auth API, not Postgres.
}
```

**File:** `/src/lib/users/list.ts`

```typescript
export async function loadUsers(): Promise<UsersResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { isAdmin: false, serviceKey: false, users: [] };
  const { data: me } = await supabase.from("profile").select("role, tenant_id").eq("id", user.id).single();
  const isAdmin = ["admin", "master"].includes(me?.role ?? "");
  if (!isAdmin) return { isAdmin: false, serviceKey: false, users: [] };
  if (!hasServiceKey()) return { isAdmin: true, serviceKey: false, users: [] };

  const admin = createAdminClient();
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const { data: profiles } = await admin.from("profile").select("id, full_name, role, office_id, tenant_id");
  // ...
}
```

### 5.2 Why Service-Role is Needed

1. **Supabase Auth API:** `auth.admin.createUser()`, `auth.admin.updateUser()`, `auth.admin.listUsers()` require service-role key (they're outside Postgres RLS).
2. **Bypassing RLS for User Lookup:** When creating a user, the app needs to verify the office exists in the tenant without RLS filtering.

### 5.3 Security Guards

- **Import:** `import "server-only"` at top of `admin.ts` prevents accidental client-side import.
- **Call Sites:** Only `/src/app/users/actions.ts` and `/src/lib/users/list.ts` call `createAdminClient()`.
- **Role Gate:** Every call to `createAdminClient()` is protected by `requireAdmin()` (checks `role IN ('admin','master')`).

---

## Part 6: Tests Covering Office/Visibility/Scope

### 6.1 Role-Based Tests

**File:** `/src/lib/auth/capabilities.test.ts`

```typescript
it("see_profit + reports_finance ≡ canSeeProfit for every role", () => {
  for (const role of ALL_ROLES) {
    expect(roleHas(cap("see_profit"), role)).toBe(canSeeProfit(role));
    expect(roleHas(cap("reports_finance"), role)).toBe(canSeeProfit(role));
  }
});

it("all_office_finance ≡ canSeeAllOfficeFinance", () => {
  for (const role of ALL_ROLES) expect(roleHas(cap("all_office_finance"), role)).toBe(canSeeAllOfficeFinance(role));
});
```

**Scope:** Asserts that the capability matrix matches the actual helpers.

### 6.2 Finance Visibility Tests

**File:** `/src/lib/finance/visibility.test.ts`

```typescript
it("canSeeProfit: admin/master/finance yes; supervisor/regular no", () => {
  expect(canSeeProfit("admin")).toBe(true);
  expect(canSeeProfit("master")).toBe(true);
  expect(canSeeProfit("finance")).toBe(true);
  expect(canSeeProfit("supervisor")).toBe(false);
  expect(canSeeProfit("regular")).toBe(false);
});

it("canSeeAllOfficeFinance: admin only", () => {
  expect(canSeeAllOfficeFinance("admin")).toBe(true);
  expect(canSeeAllOfficeFinance("master")).toBe(false);
  expect(canSeeAllOfficeFinance("finance")).toBe(false);
});
```

**Scope:** Unit tests, no DB. Verify role rules.

### 6.3 RLS Structural Verification

**File:** `RLS_TEST_PLAN.md` (part A)

Tests that:
- RLS is enabled on all public tables.
- Every business table has SELECT + WRITE policies.
- Column privileges block self-escalation (authenticated can only UPDATE `profile.full_name`).
- Identity helpers use SECURITY DEFINER.
- Service-role is isolated to admin.ts.

**Result (2026-06-30):** All checks pass ✅.

### 6.4 Missing: APP-Layer Office Filtering Tests

**Gap:** No unit tests for actionContext server actions verify that:
1. Cross-office partner attachment is blocked.
2. Cross-office cost edit is blocked by RLS.
3. Reports page correctly builds office filter arrays.

**Recommendation:** Add integration tests in P1-B3 (future).

---

## Part 7: What Would BREAK If RLS Tightened?

### 7.1 Mandatory Office Scoping

If the RLS rule changed from:
```sql
(office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance'))
```
to:
```sql
(office_id = private.auth_office_id()) and (private.auth_role() in ('admin','master','finance') or ...)
```

(i.e., every role scoped to their own office only, with sub-office visibility for master/finance):

### 7.2 Affected Pages / Actions

1. **Reports Page** (`/src/app/reports/page.tsx`)
   - Currently allows "no office filter" → fetches all accessible offices.
   - With mandatory office scope: would need to default to the user's office instead.
   - **Breakage:** Query returns empty if no office is selected.
   - **Fix:** Provide a default office picker or pre-filter to the user's office.

2. **Quotations / Reservations Lists** (if they started filtering at app-layer)
   - Current code relies entirely on RLS.
   - **Breakage:** None (RLS still works), but explicit filtering would be needed for clarity.

3. **Partner / Hotel Lists** (if office isolation was added)
   - Current lists show all tenant suppliers via old RLS rule.
   - **Breakage:** Lists would only show the user's office suppliers.
   - **Fix:** Update partners/hotels to be office-scoped.

4. **Guide / Restaurant / Transport Lists** (if office scoping was added)
   - These are currently tenant-scoped only.
   - **Breakage:** Would need to add `office_id` column to guide, restaurant, vehicle tables if office isolation is desired.

5. **Settings Pages** (brands, numbering, FX)
   - Currently tenant-scoped, role-gated to admin/master only.
   - **Breakage:** None (no cross-office visibility assumed).

### 7.3 Dashboard / Aggregation

**Current:** No dashboard aggregating cross-office metrics in the app.
**Hypothetical:** If a dashboard showed total reservations/revenue across all offices:
- **Breakage:** RLS would block non-admin users from seeing cross-office data.
- **Fix:** Dashboard query would need `.in("office_id", [user.office, ...sub-offices])` plus admin-only view for cross-all.

---

## Part 8: Summary Table

| Domain | Office Filter Present? | Where | Role Gates | Client Type | RLS Consistency |
|--------|------------------------|-------|-----------|-------------|-----------------|
| **Quotations** | No explicit; RLS | SELECT via policy | canSeeProfit | User-scoped | ✅ Uses updated 0032 rule |
| **Reservations** | No explicit; RLS | SELECT via policy | canSeeFinance | User-scoped | ✅ Updated 0032 |
| **Res. Documents** (Voucher/Invoice/Itinerary) | No explicit; RLS | Inherited from res. | canSeeProfit | User-scoped | ✅ Inherited |
| **Finance / P&L / AR / AP** | Yes (optional picker) | Reports page query | canSeeProfit, canSeeAllOfficeFinance | User-scoped | ✅ Updated 0032 |
| **Supplier Costs** | No explicit; RLS | Re-select before insert | canEditMoney | User-scoped | ✅ Implicit (RLS) |
| **Partners / CRM** | No explicit; RLS | SELECT via policy | — | User-scoped | ⚠️ Old rule (0010), not 0032 |
| **Hotels / Rates** | No explicit; RLS | SELECT via policy | canEdit (admin/master/super) | User-scoped | ⚠️ Old rule (0006), not 0032 |
| **Guides** | ❌ No office scoping | Tenant only | canEdit (admin/master/super) | User-scoped | ❌ Tenant-only RLS |
| **Restaurants** | ❌ No office scoping | Tenant only | — | User-scoped | ❌ Tenant-only RLS |
| **Transport** | ❌ No office scoping | Tenant only | — | User-scoped | ❌ Tenant-only RLS |
| **Extra Services** | No explicit; RLS | SELECT via policy (via supplier) | — | User-scoped | ⚠️ Old rule |
| **Settings** (Brands, Numbering, FX) | ❌ No office scoping | Tenant-only, role-gated | admin/master | User-scoped | ❌ Tenant-only, no office isolation |
| **Itinerary Constructor / Tour Library** | No explicit; RLS | SELECT via policy (landmark) | — | User-scoped | ⚠️ Old rule, not 0032 |
| **Blackout Calendar** | No explicit; RLS | SELECT via policy | — | User-scoped | ⚠️ Old rule |
| **Audit Log** | ❌ No office scoping | Tenant-only, role-gated | admin/master/finance | User-scoped | ❌ Tenant-only (by design) |
| **Reservation Notes** | No explicit; RLS | Inherited from res. | — | User-scoped | ✅ Inherited |
| **Users / Profiles** | No filter needed | Admin bypass + role gate | requireAdmin | Admin (service-role) | ✅ Protected by role gate |

---

## Part 9: Gaps & Recommendations

### 9.1 Partner & Supplier RLS Not Updated

**Issue:** Migrations 0006 (suppliers/hotels) and 0010 (partners) use the pre-0032 rule:
```sql
(office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance'))
```

This means Master/Finance see ALL offices' suppliers/partners, not just their office + sub-offices.

**Recommendation (P1-B2.1):** Update migrations 0006, 0010, 0023 to use `private.auth_can_see_office(office_id)` for consistency.

### 9.2 Guides, Restaurants, Transport: No Office Isolation

**Issue:** These tables have no `office_id` column; RLS is tenant-only.

**Recommendation (P1-B2.2, future):** Decide:
1. **Shared across tenant** (keep as-is): guides, restaurants, transport shared across all offices.
2. **Office-scoped** (P2): Add `office_id`, add RLS, update list pages.

Decision depends on business rules (do offices share suppliers or operate independently?).

### 9.3 AM/GE Virtual Office Not Documented

**Issue:** The rule for virtual offices is embedded in the RLS helper (`auth_can_see_office()`) but not documented in code comments or a user-facing guide.

**Recommendation:** Add doc comment to `auth_can_see_office()` explaining the parent-office logic.

### 9.4 Missing E2E Tests for Office Crossing Blocks

**Issue:** No test that verifies a user in AZ cannot edit a reservation in GE, or see a partner owned by GE.

**Recommendation (P1-B3, future):** Add integration tests impersonating users of different roles/offices, asserting RLS boundaries.

### 9.5 Reports Page Default Behavior

**Issue:** If no office is selected, the page queries all accessible offices (via RLS), then aggregates. This is confusing UX if a Master in GE suddenly sees AM numbers without explicitly selecting the "combined" mode.

**Recommendation:** Make office selection mandatory, or pre-select the user's office + show a badge "+ N sub-offices."

---

## Implementation Checklist (P1-B2)

- [ ] **Verify** migration 0032/0033 RLS rules are applied to ALL financial/operational tables (sanity check).
- [ ] **Audit** all server actions to confirm `actionContext()` is called and `office_id` from context is used in INSERTs.
- [ ] **Map** all list pages to confirm they trust RLS or explicitly filter.
- [ ] **Document** the AM/GE virtual office rule in code comments.
- [ ] **Plan** P1-B2.1: Tighten partner/supplier RLS to use `auth_can_see_office()`.
- [ ] **Plan** P1-B2.2: Decide on guide/restaurant/transport office isolation.
- [ ] **Plan** P1-B3: Write E2E tests for office crossing blocks.
- [ ] **Review** Reports page UX: default office selection.

---

## Conclusion

Karven's office/tenant scoping is **primarily RLS-enforced**, with server actions relying on RLS policies and helper functions to gate cross-office visibility. The virtual-office model (AM under GE) is supported via `parent_office_id` and the `auth_can_see_office()` function, which is the single source of truth.

**Strengths:**
- Centralized RLS rules; logic is not duplicated in app code.
- Service-role bypass isolated to user management (necessary).
- Role capability matrix is tested against helpers.

**Gaps:**
- Partner/supplier RLS not updated to use new 0032 rule.
- Guides/restaurants/transport have no office scoping (design decision pending).
- Virtual office logic not documented.
- No E2E tests for office crossing blocks.

**Risk of Tightening RLS:** Reports page and any dashboard aggregation would need explicit office filtering instead of relying on "all accessible offices" default.

