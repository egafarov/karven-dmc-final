-- 0033: bring WRITE policies to the same office scope as SELECT (0032). Master/Finance may only
-- write within their own office (+ sub-offices); Admin writes anywhere. Mirrors auth_can_see_office
-- for the financial tables (finance may write), and a manage-variant (no finance) for the
-- reservation/quotation/operational tables whose write was admin/master only.
create or replace function private.auth_can_manage_office(target uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select
    target = private.auth_office_id()
    or private.auth_role() = 'admin'
    or (private.auth_role() = 'master'
        and exists (select 1 from public.office o
                    where o.id = target and o.parent_office_id = private.auth_office_id()));
$$;

-- financial tables: write allowed for admin/master/finance → office-scoped via auth_can_see_office
do $$
declare t text;
begin
  foreach t in array array[
    'reservation_cost','payment','reservation_commission','invoice','optional_tour','guide_cash','reservation_hold'
  ] loop
    execute format('drop policy if exists %I on public.%I', t||'_write', t);
    execute format(
      'create policy %I on public.%I for all using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)) with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))',
      t||'_write', t);
  end loop;
end $$;

-- reservation/quotation/operational: write was admin/master → office-scoped via auth_can_manage_office
do $$
declare t text;
begin
  foreach t in array array['reservation','quotation','traveler','itinerary_day'] loop
    execute format('drop policy if exists %I on public.%I', t||'_write', t);
    execute format(
      'create policy %I on public.%I for all using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id)) with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id))',
      t||'_write', t);
  end loop;
end $$;

-- reservation_segment: keep lead-office visibility, office-scope the role branch
drop policy if exists reservation_segment_write on public.reservation_segment;
create policy reservation_segment_write on public.reservation_segment for all
  using (tenant_id = private.auth_tenant_id() and (
    private.auth_can_see_office(office_id)
    or reservation_id in (select id from public.reservation where office_id = private.auth_office_id())
  ))
  with check (tenant_id = private.auth_tenant_id() and (
    private.auth_can_see_office(office_id)
    or reservation_id in (select id from public.reservation where office_id = private.auth_office_id())
  ));
