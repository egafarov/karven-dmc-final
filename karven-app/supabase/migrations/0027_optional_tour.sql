-- 0027: optional tours / extra services sold on top of a reservation.
-- Channel: 'on_site' = guide collects cash, OFF the partner invoice; 'operator_sold' = ON the invoice.
-- DMC net profit per optional = sell − cost − guide commission − TL commission (sell counts only
-- when uptake reaches min_pax). Net profit feeds the reservation operational P&L either way.
create table if not exists public.optional_tour (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  name text not null,
  channel text not null default 'on_site' check (channel in ('on_site','operator_sold')),
  price_pp numeric(14,2) not null default 0,
  cost_pp numeric(14,2) not null default 0,
  currency text not null default 'USD',
  min_pax integer not null default 0,
  pax integer not null default 0,
  guide_pct numeric(6,2) not null default 0,
  tl_pct numeric(6,2) not null default 0,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists optional_tour_idx on public.optional_tour (reservation_id);

alter table public.optional_tour enable row level security;
create policy optional_tour_select on public.optional_tour for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy optional_tour_write on public.optional_tour for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
