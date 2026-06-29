-- 0032: scope Master/Finance financial visibility to their OWN office (+ sub-offices).
-- Previously Master/Finance saw every office's reservations & money (role IN admin/master/finance).
-- Decision: only ADMIN sees all offices; Master/Finance see their own office and its sub-offices
-- (virtual offices); Supervisor/Regular see only their own office. Tightens SELECT on the
-- reservation/quotation financial & operational tables. (Write policies unchanged — server
-- actions re-select the row, so a tighter SELECT also prevents cross-office edits in practice.)
create or replace function private.auth_can_see_office(target uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select
    target = private.auth_office_id()
    or private.auth_role() = 'admin'
    or (private.auth_role() = any (array['master','finance'])
        and exists (select 1 from public.office o
                    where o.id = target and o.parent_office_id = private.auth_office_id()));
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'reservation','quotation','reservation_cost','payment','reservation_commission',
    'invoice','optional_tour','guide_cash','reservation_hold','traveler','itinerary_day'
  ] loop
    execute format('drop policy if exists %I on public.%I', t||'_select', t);
    execute format(
      'create policy %I on public.%I for select using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))',
      t||'_select', t);
  end loop;
end $$;

-- reservation_segment keeps its lead-office visibility, with the role branch now office-scoped.
drop policy if exists reservation_segment_select on public.reservation_segment;
create policy reservation_segment_select on public.reservation_segment for select
  using (tenant_id = private.auth_tenant_id() and (
    private.auth_can_see_office(office_id)
    or reservation_id in (select id from public.reservation where office_id = private.auth_office_id())
  ));
