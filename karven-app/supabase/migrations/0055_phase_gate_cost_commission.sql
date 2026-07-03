-- 0055: B2.3.3 — phase-aware money-write gate for reservation_cost / reservation_commission
-- (owner D1–D6, plan P1_B2_3_3). AUTHORIZATION ONLY: the helper answers true/false
-- "may this role write money on this reservation now"; it computes no amounts and no
-- calculation/pricing/report logic changes. Mirrors app phase.ts EXACTLY:
--   tourStarted = status in ('in_operation','completed','archived') OR start_date <= today
--   canEditMoney = NOT tourStarted (anyone) OR role in ('admin','master','finance')
-- App "today" is the UTC calendar date (toISOString().slice(0,10)); staging DB runs
-- TimeZone=UTC, so current_date is equivalent by construction (verified 2026-07-03).
-- SELECT policies untouched. 0036 audit / 0037 archived-lock / 0038 numbering /
-- 0039 correction RPCs untouched (SECURITY INVOKER RPCs inherit these policies).
-- payment/invoice (B2.3.2), guide_cash, optional_tour, reservation_hold and
-- reservation_segment are NOT touched (segment excluded per plan §5a — mixed
-- money + operational columns; separate STOP-and-ask required).
--
-- ============================== ROLLBACK BLOCK ==============================
-- Exact pre-migration DDL (verified byte-identical against live pg_policies and
-- the committed policySpec.ts on 2026-07-03, zero drift). To roll back:
--
--   drop policy if exists reservation_cost_insert on public.reservation_cost;
--   drop policy if exists reservation_cost_update on public.reservation_cost;
--   drop policy if exists reservation_cost_delete on public.reservation_cost;
--   create policy reservation_cost_write on public.reservation_cost for all
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--
--   drop policy if exists reservation_commission_insert on public.reservation_commission;
--   drop policy if exists reservation_commission_update on public.reservation_commission;
--   drop policy if exists reservation_commission_delete on public.reservation_commission;
--   create policy reservation_commission_write on public.reservation_commission for all
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--
--   drop function if exists private.auth_can_edit_money(uuid);
--
-- Rollback verification: pg_policies shows exactly {select, write(ALL)} per table
-- again (with_check = qual, md5 of the old predicate), helper gone, and the
-- pre-0055 impersonation matrix (regular writes PASS post-start) reproduces.
-- ============================================================================

begin;

-- Phase-authorization helper. SECURITY DEFINER only so it may read the reservation
-- row regardless of the caller's row visibility (same pattern as auth_can_see_office).
-- Returns AUTHORIZATION true/false only — computes no money.
create or replace function private.auth_can_edit_money(p_reservation_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select private.auth_role() = any (array['admin','master','finance'])
      or not exists (
           select 1 from public.reservation r
            where r.id = p_reservation_id
              and (r.status in ('in_operation','completed','archived')
                   or coalesce(r.start_date <= current_date, false)));
$$;

-- reservation_cost: split FOR ALL into verb policies gated by office + money-phase
drop policy if exists reservation_cost_write on public.reservation_cost;
create policy reservation_cost_insert on public.reservation_cost for insert
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id));
create policy reservation_cost_update on public.reservation_cost for update
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id))
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id));
create policy reservation_cost_delete on public.reservation_cost for delete
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id));

-- reservation_commission: same design
drop policy if exists reservation_commission_write on public.reservation_commission;
create policy reservation_commission_insert on public.reservation_commission for insert
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id));
create policy reservation_commission_update on public.reservation_commission for update
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id))
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id));
create policy reservation_commission_delete on public.reservation_commission for delete
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id) and private.auth_can_edit_money(reservation_id));

commit;
