-- 0045: Hotel management (Wave 1 — make the existing /hotels a full CRUD, not just a rate tester).
-- Builds on the EXISTING supplier/hotel_rate/stop_sale schema (migration 0006) + the verified rate
-- resolver — does NOT change the engine. Adds hotel detail columns to supplier and a supplier_contact
-- table. Hotels are office-scoped supplier rows (existing RLS): own office writeable; admin/master
-- cross-office; admin/master/finance read. supplier_contact mirrors those policies.

alter table public.supplier add column if not exists website text;
alter table public.supplier add column if not exists phone text;
alter table public.supplier add column if not exists address text;
alter table public.supplier add column if not exists contract_until date;
alter table public.supplier add column if not exists room_types text[] not null default '{}';
alter table public.supplier add column if not exists occupancy text[] not null default '{}';
alter table public.supplier add column if not exists child_policy text;

create table if not exists public.supplier_contact (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  supplier_id uuid not null references public.supplier(id) on delete cascade,
  first_name text, last_name text, position text, mobile text, email text,
  dob date, birthday_remind boolean not null default false, note text,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists supplier_contact_idx on public.supplier_contact (supplier_id);

alter table public.supplier_contact enable row level security;
create policy supplier_contact_select on public.supplier_contact for select
  using (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() = any (array['admin','master','finance'])));
create policy supplier_contact_write on public.supplier_contact for all
  using (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() = any (array['admin','master'])))
  with check (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() = any (array['admin','master'])));

-- enrich the existing demo hotels so the new screen shows realistic data
update public.supplier set
  room_types = '{STD,Deluxe,Family,Suite}', occupancy = '{SGL,DBL,TWN,DBL+EXB}',
  contract_until = coalesce(contract_until, date '2026-12-31'),
  child_policy = coalesce(child_policy, '0–2 free · 3–11 −10% with extra bed / −20% without · adult 11+')
where category = 'hotel' and tenant_id = '00000000-0000-0000-0000-000000000001';
