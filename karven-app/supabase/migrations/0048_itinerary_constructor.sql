-- 0048: Itinerary Constructor (Wave 2 port of DMC_Itinerary_Constructor — the drag-and-drop day-by-day
-- planner). A plan has dates → day columns; activities are dragged from the catalogue library
-- (landmarks + restaurants) onto each day's hour timeline. Items snapshot enough (title/type/start/
-- duration/fee/closed_days) so conflict checks work without re-joining. Office-scoped work product
-- (like quotations): read via auth_can_see_office, write via auth_can_manage_office.

create table if not exists public.itinerary_plan (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  name text not null default 'Untitled plan',
  start_date date, end_date date, notes text,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id), updated_at timestamptz not null default now()
);
create index if not exists itinerary_plan_idx on public.itinerary_plan (tenant_id, office_id);

create table if not exists public.itinerary_plan_item (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  plan_id uuid not null references public.itinerary_plan(id) on delete cascade,
  day_no int not null default 1,
  source_kind text not null default 'custom' check (source_kind in ('landmark','restaurant','custom')),
  source_id uuid,
  title text not null,
  type text not null default 'activity' check (type in ('museum','activity','meal','transfer')),
  start_min int not null default 540,                       -- minutes from midnight (09:00 = 540)
  duration_min int not null default 60,
  fee numeric(12,2) not null default 0,
  currency text not null default 'USD',
  city text,
  closed_days smallint[] not null default '{}',
  note text,
  created_at timestamptz not null default now()
);
create index if not exists itinerary_plan_item_idx on public.itinerary_plan_item (plan_id, day_no);

alter table public.itinerary_plan enable row level security;
alter table public.itinerary_plan_item enable row level security;
create policy itinerary_plan_select on public.itinerary_plan for select
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
create policy itinerary_plan_write on public.itinerary_plan for all
  using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id))
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id));
create policy itinerary_plan_item_select on public.itinerary_plan_item for select
  using (exists (select 1 from public.itinerary_plan p where p.id = plan_id and p.tenant_id = private.auth_tenant_id() and private.auth_can_see_office(p.office_id)));
create policy itinerary_plan_item_write on public.itinerary_plan_item for all
  using (exists (select 1 from public.itinerary_plan p where p.id = plan_id and p.tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(p.office_id)))
  with check (exists (select 1 from public.itinerary_plan p where p.id = plan_id and p.tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(p.office_id)));
