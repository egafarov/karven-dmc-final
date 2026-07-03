-- 0054: B2.3.2 — deny DELETE on payment and invoice (owner Q3, plan P1_B2_3 §6).
-- The app NEVER deletes these rows: payments are VOIDED (update voided=true) and
-- invoices are CANCELLED via the reason RPC (0038) — both are UPDATEs. Denying
-- DELETE at the DB closes the G2 tamper window and protects invoice-numbering
-- continuity. AUTHORIZATION ONLY: no calculation, totals, numbering (0038),
-- void/cancel flow, trigger, grant, schema or data change. INSERT/UPDATE keep the
-- EXACT previous predicate (the old FOR ALL policy is split into FOR INSERT +
-- FOR UPDATE with byte-identical conditions); SELECT policies are untouched.
-- DELETE is denied for ALL client roles by ABSENCE of a DELETE policy
-- (service_role bypasses RLS by definition and is not used for money paths).
--
-- ============================== ROLLBACK BLOCK ==============================
-- Exact pre-migration DDL (verified byte-identical against live pg_policies and
-- the committed policySpec.ts on 2026-07-02, zero drift). To roll back:
--
--   drop policy if exists payment_insert on public.payment;
--   drop policy if exists payment_update on public.payment;
--   create policy payment_write on public.payment for all
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--
--   drop policy if exists invoice_insert on public.invoice;
--   drop policy if exists invoice_update on public.invoice;
--   create policy invoice_write on public.invoice for all
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--
-- Rollback verification: pg_policies shows exactly {payment_select, payment_write}
-- and {invoice_select, invoice_write} again (write cmd = ALL, with_check = qual),
-- and a rolled-back DELETE dry-run succeeds for an own-office admin as before.
-- ============================================================================

begin;

-- payment: split FOR ALL into INSERT + UPDATE (same predicate), no DELETE policy
drop policy if exists payment_write on public.payment;
create policy payment_insert on public.payment for insert
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
create policy payment_update on public.payment for update
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));

-- invoice: same split, no DELETE policy
drop policy if exists invoice_write on public.invoice;
create policy invoice_insert on public.invoice for insert
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
create policy invoice_update on public.invoice for update
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));

commit;
