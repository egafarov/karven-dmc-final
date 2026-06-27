-- 0009 M6: quotations + reservations with frozen snapshots.
-- A quotation is NOT a reservation. Converting sets quotation.status='won' and
-- creates a reservation in 'option'. Cancelled reservations are kept (never deleted).
-- snapshot jsonb freezes the full calc (itinerary + inputs + computed results).

create table if not exists public.quotation (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  partner_name text,                       -- free text now; real mini-CRM partner link later
  title text not null default 'Untitled quotation',
  market text not null default 'group' check (market in ('group','individual')),
  start_date date,
  end_date date,
  status text not null default 'draft'
    check (status in ('draft','sent','follow_up','revised','won','lost','expired')),
  version int not null default 1,
  parent_quotation_id uuid references public.quotation(id),  -- recalculation version chain
  base_currency text not null default 'USD',
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists quotation_office_idx on public.quotation (tenant_id, office_id, status);

create table if not exists public.reservation (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  code text not null,
  quotation_id uuid references public.quotation(id),  -- origin quotation
  partner_name text,
  title text not null default 'Untitled reservation',
  market text not null default 'group' check (market in ('group','individual')),
  start_date date,
  end_date date,
  status text not null default 'option'
    check (status in ('option','confirmed','in_operation','completed','cancelled','archived')),
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (tenant_id, code)
);
create index if not exists reservation_office_idx on public.reservation (tenant_id, office_id, status);

alter table public.quotation   enable row level security;
alter table public.reservation enable row level security;

create policy quotation_select on public.quotation for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy quotation_write on public.quotation for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));

create policy reservation_select on public.reservation for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy reservation_write on public.reservation for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
