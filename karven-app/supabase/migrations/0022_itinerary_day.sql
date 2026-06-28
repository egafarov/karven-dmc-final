-- 0022: day-by-day operational plan -> Final Itinerary (confirmed operational document).
create table if not exists public.itinerary_day (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  day_no int not null default 1,
  day_date date,
  title text,
  summary text,
  hotel text,
  guide text,
  transport text,
  meals text,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists itinerary_day_idx on public.itinerary_day (reservation_id, day_no);

alter table public.itinerary_day enable row level security;

create policy itinerary_day_select on public.itinerary_day for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy itinerary_day_write on public.itinerary_day for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
