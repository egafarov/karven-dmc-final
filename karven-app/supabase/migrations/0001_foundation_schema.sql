-- 0001 foundation: tenants, offices, profiles + Row-Level Security (tenant isolation)
-- Reliable-first: RLS ON from day 1; helper functions are SECURITY DEFINER to avoid policy recursion.

create table if not exists public.tenant (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.office (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  code text not null,
  name text not null,
  kind text not null default 'real' check (kind in ('real','virtual')),
  parent_office_id uuid references public.office(id),
  currency text not null default 'USD',
  created_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create table if not exists public.profile (
  id uuid primary key references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid references public.office(id),
  role text not null default 'regular' check (role in ('admin','master','supervisor','regular','finance')),
  full_name text,
  created_at timestamptz not null default now()
);

-- requesting user's tenant & role (SECURITY DEFINER bypasses RLS to prevent recursion)
create or replace function public.auth_tenant_id()
returns uuid language sql stable security definer set search_path = public
as $$ select tenant_id from public.profile where id = auth.uid() $$;

create or replace function public.auth_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profile where id = auth.uid() $$;

alter table public.tenant  enable row level security;
alter table public.office  enable row level security;
alter table public.profile enable row level security;

-- a user only ever sees their own tenant's rows
create policy tenant_select on public.tenant for select
  using (id = public.auth_tenant_id());

create policy office_select on public.office for select
  using (tenant_id = public.auth_tenant_id());
create policy office_write on public.office for all
  using (tenant_id = public.auth_tenant_id() and public.auth_role() in ('admin','master'))
  with check (tenant_id = public.auth_tenant_id() and public.auth_role() in ('admin','master'));

create policy profile_self on public.profile for select
  using (id = auth.uid() or (tenant_id = public.auth_tenant_id() and public.auth_role() in ('admin','master','finance')));
create policy profile_self_update on public.profile for update
  using (id = auth.uid());
