-- 0003 harden: move SECURITY DEFINER helpers into a private (non-API-exposed) schema.
-- Removes the security-advisor warning while keeping the helpers usable inside RLS policies.
create schema if not exists private;

create or replace function private.auth_tenant_id() returns uuid
  language sql stable security definer set search_path = public
  as $$ select tenant_id from public.profile where id = auth.uid() $$;
create or replace function private.auth_role() returns text
  language sql stable security definer set search_path = public
  as $$ select role from public.profile where id = auth.uid() $$;

-- repoint policies to private.*
drop policy if exists tenant_select on public.tenant;
create policy tenant_select on public.tenant for select using (id = private.auth_tenant_id());

drop policy if exists office_select on public.office;
create policy office_select on public.office for select using (tenant_id = private.auth_tenant_id());
drop policy if exists office_write on public.office;
create policy office_write on public.office for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master'))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master'));

drop policy if exists profile_self on public.profile;
create policy profile_self on public.profile for select
  using (id = auth.uid() or (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master','finance')));

-- drop the API-exposed public helpers
drop function if exists public.auth_tenant_id();
drop function if exists public.auth_role();

-- RLS needs execute, but private schema is NOT exposed via the REST API
grant usage on schema private to authenticated, anon;
grant execute on function private.auth_tenant_id() to authenticated, anon;
grant execute on function private.auth_role() to authenticated, anon;
