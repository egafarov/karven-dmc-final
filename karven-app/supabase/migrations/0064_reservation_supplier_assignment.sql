-- 0064: CORE-3A B0 — Supplier Assignment & Readiness schema enablement (AQA-030).
-- OPERATIONAL supplier assignment/confirmation per reservation. This is SEPARATE from the FINANCIAL
-- cost-line ledger (public.reservation_cost): no money, no cost_line link (AQA-031 linkage is Beta).
-- Two tables:
--   reservation_supplier_category   — one state row per (reservation, category): N/A + Complete + audit
--   reservation_supplier_assignment — many catalogue assignments per category: confirmed flag + note
--
-- Alpha is PER-RESERVATION. Per-segment, per-day and per-service scope (any geographic split) is
-- deferred to Beta and will be added by a future additive migration — none of those columns exist here.
-- Absence of a category row = not_started: NO backfill / NO mass insert; the B2 server-action creates
-- the state row transactionally on first use. Additive, deterministic, staging-first, text + CHECK
-- (no native enums). Categories participating in supplier readiness are exactly: hotel, transport,
-- guide, restaurant. entrance/other/optional/landmark are NOT part of the mandatory readiness set.
--
-- Catalogue targets use real per-category FKs (exactly one populated per category):
--   hotel      -> public.supplier             (a supplier row with category='hotel'; validated by trigger)
--   restaurant -> public.restaurant           (+ optional restaurant_menu belonging to that restaurant)
--   guide      -> public.guide
--   transport  -> public.transport_company
-- Same-tenant catalogue, hotel-is-a-hotel and menu-belongs-to-restaurant cannot be expressed by a plain
-- FK, so they are enforced by a SECURITY DEFINER trigger. tenant_id/office_id are DERIVED from the
-- referenced reservation inside that trigger and are never trusted from the client.
--
-- ============================== ROLLBACK BLOCK ==============================
-- To fully reverse this migration on staging, run:
--   drop table if exists public.reservation_supplier_assignment cascade;
--   drop table if exists public.reservation_supplier_category cascade;
--   drop function if exists private.core3a_assignment_biu() cascade;
--   drop function if exists private.core3a_category_biu() cascade;
-- NOTE: private.block_archived_edit() is REUSED here and MUST NOT be dropped (other tables depend on
-- it). Dropping the two tables above already removes the archived-lock triggers attached to them.
-- ============================================================================

-- ─────────────── 1. category-state table (one row per reservation × category) ───────────────
create table if not exists public.reservation_supplier_category (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  category text not null check (category in ('hotel','transport','guide','restaurant')),
  status text not null default 'not_started'
    check (status in ('not_started','in_progress','complete','na')),
  note text,
  completed_by uuid references auth.users(id),
  completed_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  constraint rsc_unique_reservation_category unique (reservation_id, category),
  constraint rsc_completed_audit check (
    (status in ('complete','na') and completed_at is not null and completed_by is not null)
    or (status in ('not_started','in_progress') and completed_at is null and completed_by is null)
  )
);
create index if not exists rsc_reservation_idx
  on public.reservation_supplier_category (reservation_id, category);

-- ─────────────── 2. assignment table (many catalogue assignments per category) ───────────────
create table if not exists public.reservation_supplier_assignment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  category text not null check (category in ('hotel','transport','guide','restaurant')),
  hotel_supplier_id uuid references public.supplier(id) on delete restrict,
  restaurant_id uuid references public.restaurant(id) on delete restrict,
  restaurant_menu_id uuid references public.restaurant_menu(id) on delete restrict,
  guide_id uuid references public.guide(id) on delete restrict,
  transport_company_id uuid references public.transport_company(id) on delete restrict,
  status text not null default 'assigned'
    check (status in ('assigned','confirmed','cancelled')),
  note text,
  confirmed_by uuid references auth.users(id),
  confirmed_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  constraint rsa_one_target check (
    (category = 'hotel' and hotel_supplier_id is not null
      and restaurant_id is null and restaurant_menu_id is null and guide_id is null and transport_company_id is null)
    or (category = 'restaurant' and restaurant_id is not null
      and hotel_supplier_id is null and guide_id is null and transport_company_id is null)
    or (category = 'guide' and guide_id is not null
      and hotel_supplier_id is null and restaurant_id is null and restaurant_menu_id is null and transport_company_id is null)
    or (category = 'transport' and transport_company_id is not null
      and hotel_supplier_id is null and restaurant_id is null and restaurant_menu_id is null and guide_id is null)
  ),
  constraint rsa_menu_only_restaurant check (restaurant_menu_id is null or category = 'restaurant'),
  constraint rsa_confirmed_audit check (
    (status = 'confirmed' and confirmed_at is not null and confirmed_by is not null)
    or (status <> 'confirmed' and confirmed_at is null and confirmed_by is null)
  )
);
create index if not exists rsa_reservation_idx
  on public.reservation_supplier_assignment (reservation_id, category);

-- active-duplicate prevention: the same catalogue entity may not be assigned twice as an active
-- (non-cancelled) assignment to the same reservation; cancelled history never blocks a later reassign.
create unique index if not exists rsa_active_hotel_uix on public.reservation_supplier_assignment
  (reservation_id, hotel_supplier_id) where status <> 'cancelled' and hotel_supplier_id is not null;
create unique index if not exists rsa_active_restaurant_uix on public.reservation_supplier_assignment
  (reservation_id, restaurant_id) where status <> 'cancelled' and restaurant_id is not null;
create unique index if not exists rsa_active_guide_uix on public.reservation_supplier_assignment
  (reservation_id, guide_id) where status <> 'cancelled' and guide_id is not null;
create unique index if not exists rsa_active_transport_uix on public.reservation_supplier_assignment
  (reservation_id, transport_company_id) where status <> 'cancelled' and transport_company_id is not null;

-- ─────────────── 3. scope-derivation + integrity triggers (private schema, search_path pinned) ───────────────
create or replace function private.core3a_category_biu()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  select tenant_id, office_id into r from public.reservation where id = new.reservation_id;
  if not found then
    raise exception 'CORE3A: reservation % not found', new.reservation_id using errcode = 'foreign_key_violation';
  end if;
  new.tenant_id := r.tenant_id;      -- derived from the reservation, never trusted from the client
  new.office_id := r.office_id;
  new.updated_at := now();
  if new.created_by is null then new.created_by := auth.uid(); end if;
  -- N/A direction 1: cannot mark a category N/A while an active assignment exists for it
  if new.status = 'na' and exists (
      select 1 from public.reservation_supplier_assignment a
       where a.reservation_id = new.reservation_id and a.category = new.category and a.status <> 'cancelled') then
    raise exception 'CORE3A: cannot set category % to N/A while active assignments exist', new.category
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

create or replace function private.core3a_assignment_biu()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  select tenant_id, office_id into r from public.reservation where id = new.reservation_id;
  if not found then
    raise exception 'CORE3A: reservation % not found', new.reservation_id using errcode = 'foreign_key_violation';
  end if;
  new.tenant_id := r.tenant_id;      -- derived from the reservation, never trusted from the client
  new.office_id := r.office_id;
  new.updated_at := now();
  if new.created_by is null then new.created_by := auth.uid(); end if;
  -- an active assignment requires the category-state row to exist first
  if not exists (select 1 from public.reservation_supplier_category c
                  where c.reservation_id = new.reservation_id and c.category = new.category) then
    raise exception 'CORE3A: no category-state row for reservation % category %', new.reservation_id, new.category
      using errcode = 'foreign_key_violation';
  end if;
  -- N/A direction 2: cannot create/keep an active assignment while the category is N/A
  if new.status <> 'cancelled' and exists (
      select 1 from public.reservation_supplier_category c
       where c.reservation_id = new.reservation_id and c.category = new.category and c.status = 'na') then
    raise exception 'CORE3A: category % is N/A — cannot add an active assignment', new.category
      using errcode = 'check_violation';
  end if;
  -- same-tenant catalogue + hotel-is-a-hotel + menu-belongs-to-restaurant
  if new.category = 'hotel' then
    if not exists (select 1 from public.supplier s
                    where s.id = new.hotel_supplier_id and s.tenant_id = new.tenant_id and s.category = 'hotel') then
      raise exception 'CORE3A: hotel_supplier_id must be a same-tenant supplier with category=hotel'
        using errcode = 'check_violation';
    end if;
  elsif new.category = 'restaurant' then
    if not exists (select 1 from public.restaurant t where t.id = new.restaurant_id and t.tenant_id = new.tenant_id) then
      raise exception 'CORE3A: restaurant_id must belong to the reservation tenant' using errcode = 'check_violation';
    end if;
    if new.restaurant_menu_id is not null and not exists (
        select 1 from public.restaurant_menu m
         where m.id = new.restaurant_menu_id and m.restaurant_id = new.restaurant_id and m.tenant_id = new.tenant_id) then
      raise exception 'CORE3A: restaurant_menu_id must belong to restaurant_id and the same tenant'
        using errcode = 'check_violation';
    end if;
  elsif new.category = 'guide' then
    if not exists (select 1 from public.guide g where g.id = new.guide_id and g.tenant_id = new.tenant_id) then
      raise exception 'CORE3A: guide_id must belong to the reservation tenant' using errcode = 'check_violation';
    end if;
  elsif new.category = 'transport' then
    if not exists (select 1 from public.transport_company tc
                    where tc.id = new.transport_company_id and tc.tenant_id = new.tenant_id) then
      raise exception 'CORE3A: transport_company_id must belong to the reservation tenant' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

create trigger core3a_category_biu before insert or update on public.reservation_supplier_category
  for each row execute function private.core3a_category_biu();
create trigger core3a_assignment_biu before insert or update on public.reservation_supplier_assignment
  for each row execute function private.core3a_assignment_biu();

-- archived-reservation lock: reuse the repo-native private.block_archived_edit(). The existing helper
-- is wired for UPDATE/DELETE on financial tables only, so we additionally cover INSERT for these two
-- new operational tables (no writes of any kind against an archived reservation).
create trigger block_archived_rsc before insert or update or delete on public.reservation_supplier_category
  for each row execute function private.block_archived_edit();
create trigger block_archived_rsa before insert or update or delete on public.reservation_supplier_assignment
  for each row execute function private.block_archived_edit();

-- ─────────────── 4. RLS: office-scoped visibility/write; Finance read-only ───────────────
-- Office isolation lives in RLS (same helpers as reservation/supplier). The finer capability split
-- (Regular/Supervisor assign vs Master/Admin confirm/N-A/Complete) is enforced later in server actions;
-- RLS here does NOT attempt to encode the full transition matrix — it only scopes office + blocks Finance writes.
alter table public.reservation_supplier_category enable row level security;
alter table public.reservation_supplier_assignment enable row level security;

create policy rsc_select on public.reservation_supplier_category for select
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
create policy rsc_write on public.reservation_supplier_category for all
  using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id) and private.auth_role() <> 'finance')
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id) and private.auth_role() <> 'finance');

create policy rsa_select on public.reservation_supplier_assignment for select
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
create policy rsa_write on public.reservation_supplier_assignment for all
  using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id) and private.auth_role() <> 'finance')
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id) and private.auth_role() <> 'finance');
