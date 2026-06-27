-- 0006 M4: suppliers, hotel rates, stop-sale, allotments (+movement history).
-- Reliable-first: RLS on every table from creation. Office-private costs:
--   SELECT = own office OR admin/master/finance ; WRITE = own office OR admin/master.
-- Hotel-rate selection rule (confirmed): match params -> NEWEST created_at wins.
-- DBL and TWIN share ONE room rate (dbl_twin) per the owner's contract reality.

-- office helper for office-private visibility (same private, non-API schema)
create or replace function private.auth_office_id() returns uuid
  language sql stable security definer set search_path = public
  as $$ select office_id from public.profile where id = auth.uid() $$;
grant execute on function private.auth_office_id() to authenticated, anon;

-- ───────────────────────── suppliers ─────────────────────────
create table if not exists public.supplier (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  category text not null check (category in ('hotel','transport','restaurant','guide','entrance','other')),
  name text not null,
  city text,
  country text,
  stars int check (stars between 1 and 5),         -- hotels only (nullable)
  currency text not null default 'USD',
  contact text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists supplier_office_idx on public.supplier (tenant_id, office_id, category);

-- ───────────────────────── hotel rates ─────────────────────────
-- Room rates are PER NIGHT in the rate currency, as real hotel contracts arrive.
-- Engine mapping (done in the resolver, not here):
--   single = sgl ; suppl = dbl_twin - sgl ; exb = exb ; DBL pp = dbl_twin/2.
create table if not exists public.hotel_rate (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  supplier_id uuid not null references public.supplier(id) on delete cascade,
  market text not null default 'group' check (market in ('group','individual')),
  board text not null default 'BB' check (board in ('RO','BB','HB','FB')),
  currency text not null default 'USD',
  sgl numeric(12,2) not null default 0,            -- single room / night
  dbl_twin numeric(12,2) not null default 0,       -- double = twin room / night
  trpl numeric(12,2),                              -- optional explicit triple (engine derives DBL+EXB)
  exb numeric(12,2) not null default 0,            -- extra bed / night
  chd_no_bed numeric(12,2),                        -- optional child rates (not used by engine yet)
  chd_bed numeric(12,2),
  valid_from date not null,
  valid_to date not null,
  contract_ref text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),   -- newest-wins tiebreaker
  created_by uuid references auth.users(id),
  check (valid_to >= valid_from)
);
create index if not exists hotel_rate_lookup_idx
  on public.hotel_rate (supplier_id, market, valid_from, valid_to);
create index if not exists hotel_rate_newest_idx
  on public.hotel_rate (supplier_id, created_at desc);

-- ───────────────────────── stop-sale ─────────────────────────
-- room_type / market NULL = applies to ALL room types / markets.
create table if not exists public.stop_sale (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  supplier_id uuid not null references public.supplier(id) on delete cascade,
  room_type text check (room_type in ('sgl','dbl_twin','trpl','exb')),
  market text check (market in ('group','individual')),
  date_from date not null,
  date_to date not null,
  reason text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  check (date_to >= date_from)
);
create index if not exists stop_sale_lookup_idx
  on public.stop_sale (supplier_id, date_from, date_to);

-- ───────────────────────── allotments ─────────────────────────
-- qty rooms/night held for a stay window; auto-release release_offset_days before each night.
create table if not exists public.allotment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  supplier_id uuid not null references public.supplier(id) on delete cascade,
  room_type text not null check (room_type in ('sgl','dbl_twin','trpl','exb')),
  market text check (market in ('group','individual')),
  valid_from date not null,
  valid_to date not null,
  qty int not null check (qty >= 0),
  release_offset_days int not null default 0 check (release_offset_days >= 0),
  status text not null default 'active' check (status in ('active','released','cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  check (valid_to >= valid_from)
);
create index if not exists allotment_lookup_idx
  on public.allotment (supplier_id, room_type, valid_from, valid_to);

-- movement ledger = history. delta>0 = consume (pickup), delta<0 = give back (release/cancel).
-- available(night) = qty - sum(delta for that night), then 0 if auto-released or stopped.
create table if not exists public.allotment_movement (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  allotment_id uuid not null references public.allotment(id) on delete cascade,
  stay_date date not null,
  delta int not null,
  reason text not null check (reason in ('pickup','release','cancel','adjust')),
  reservation_id uuid,                             -- future link to reservation
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists allotment_movement_idx
  on public.allotment_movement (allotment_id, stay_date);

-- ───────────────────────── RLS ─────────────────────────
alter table public.supplier            enable row level security;
alter table public.hotel_rate          enable row level security;
alter table public.stop_sale           enable row level security;
alter table public.allotment           enable row level security;
alter table public.allotment_movement  enable row level security;

-- helper expression repeated per table (office-private):
--   read  = own office OR admin/master/finance
--   write = own office OR admin/master
create policy supplier_select on public.supplier for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy supplier_write on public.supplier for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));

create policy hotel_rate_select on public.hotel_rate for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy hotel_rate_write on public.hotel_rate for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));

create policy stop_sale_select on public.stop_sale for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy stop_sale_write on public.stop_sale for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));

create policy allotment_select on public.allotment for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy allotment_write on public.allotment for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));

create policy allotment_movement_select on public.allotment_movement for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy allotment_movement_write on public.allotment_movement for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
