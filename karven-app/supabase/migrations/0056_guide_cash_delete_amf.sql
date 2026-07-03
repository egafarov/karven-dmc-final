-- 0056: B2.3.4.3a — guide_cash DELETE becomes Admin/Master/Finance only (owner D4/D5,
-- plan P1_B2_3_4_3 §6/§7). AUTHORIZATION ONLY — mirrors the app guard shipped in
-- B2.3.4.2 (deleteGuideCash -> assertMoneyPrivileged). Guide cash is OPERATIONAL
-- money (owner D5): INSERT and UPDATE keep the EXACT previous own-office predicate
-- (old FOR ALL policy split verb-by-verb, byte-identical conditions); only DELETE
-- adds the AMF role gate. SELECT untouched. No schema/data/grant/helper/trigger
-- change; 0036 audit and 0037 archived-lock stay the outer guards; no calculation,
-- amount, total, report or numbering behavior is affected. payment/invoice policies
-- are NOT touched (B2.3.4.3b/c are separate future slices; invoice UPDATE mirror is
-- deferred per owner D1 — syncInvoicePaidStatus derived-update analysis).
--
-- ============================== ROLLBACK BLOCK ==============================
-- Exact pre-migration DDL (verified byte-identical against live pg_policies and
-- the committed policySpec.ts on 2026-07-03, zero drift). To roll back:
--
--   drop policy if exists guide_cash_insert on public.guide_cash;
--   drop policy if exists guide_cash_update on public.guide_cash;
--   drop policy if exists guide_cash_delete on public.guide_cash;
--   create policy guide_cash_write on public.guide_cash for all
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--
-- Rollback verification: pg_policies shows exactly {guide_cash_select,
-- guide_cash_write(ALL)} again (with_check = qual, old md5), and a rolled-back
-- own-office DELETE dry-run by a regular user affects 1 row again.
-- ============================================================================

begin;

drop policy if exists guide_cash_write on public.guide_cash;

create policy guide_cash_insert on public.guide_cash for insert
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));

create policy guide_cash_update on public.guide_cash for update
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));

create policy guide_cash_delete on public.guide_cash for delete
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)
         and private.auth_role() = any (array['admin','master','finance']));

commit;
