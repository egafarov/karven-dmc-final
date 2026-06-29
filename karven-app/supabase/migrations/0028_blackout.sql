-- 0028: Blackout calendar — one-off country/city periods (public holidays, big events, closures).
-- kind 'hard' = avoid / high risk; 'warning' = heads-up. Surfaced wherever a tour's dates overlap
-- a blackout (reservation card, Final Itinerary, Sales Itinerary remarks).
create table if not exists public.blackout (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  country text not null,
  city text,
  name text not null,
  kind text not null default 'warning' check (kind in ('hard','warning')),
  from_date date not null,
  to_date date not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists blackout_tenant_idx on public.blackout (tenant_id, from_date);

alter table public.blackout enable row level security;
create policy blackout_select on public.blackout for select
  using (tenant_id = private.auth_tenant_id());
create policy blackout_write on public.blackout for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master','supervisor'))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master','supervisor'));
