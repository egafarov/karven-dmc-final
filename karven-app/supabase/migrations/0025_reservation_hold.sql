-- 0025: per-hotel room holds for a reservation. The reservation's option-release deadline is
-- DERIVED = the earliest release_date among CONFIRMED holds (waiting holds are not binding yet).
-- Room counts also feed the group-threshold (~10 rooms) warning.
create table if not exists public.reservation_hold (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  supplier_id uuid references public.supplier(id),
  hotel_name text not null,
  rooms integer not null default 0,
  release_date date,
  confirmed boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists reservation_hold_idx on public.reservation_hold (reservation_id);

alter table public.reservation_hold enable row level security;

create policy reservation_hold_select on public.reservation_hold for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy reservation_hold_write on public.reservation_hold for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
