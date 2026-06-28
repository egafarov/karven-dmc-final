-- 0018: travelers per reservation. Passenger data is OPTIONAL (no-name placeholders allowed).
create table if not exists public.traveler (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  full_name text,
  kind text not null default 'adult' check (kind in ('adult','child')),
  room_no text,
  room_type text check (room_type in ('sgl','dbl','twin','trpl','exb')),
  passport text,
  dob date,
  nationality text,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists traveler_reservation_idx on public.traveler (reservation_id);

alter table public.traveler enable row level security;

create policy traveler_select on public.traveler for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
-- ops staff write their OWN office travelers; admin/master cross-office.
create policy traveler_write on public.traveler for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
