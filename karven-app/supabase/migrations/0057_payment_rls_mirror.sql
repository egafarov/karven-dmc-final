-- 0057: B2.3.4.3b — payment RLS mirror of the app guards (owner decisions, plan
-- P1_B2_3_4_3 §6). AUTHORIZATION ONLY:
--   INSERT (D1): pre-start anyone in their office; post-start admin/master/finance —
--     via private.auth_can_edit_money(resolved reservation). The reservation is
--     resolved NULL-SAFELY: payment.reservation_id first, otherwise through
--     payment.invoice_id -> invoice.reservation_id (client payments recorded from
--     the invoice page). A new payment MUST resolve to a reservation one way or
--     the other — unresolvable inserts are denied (matches both app write paths).
--   UPDATE incl. void (D4): admin/master/finance only, all phases (no phase helper
--     needed — owner decided AMF-always).
--   DELETE: stays DENIED by absence of a policy (0054) — not recreated here.
--   SELECT: untouched.
-- invoice / guide_cash / cost / commission policies are NOT touched; invoice UPDATE
-- mirror remains DEFERRED (owner D1 — syncInvoicePaidStatus derived-update analysis).
-- No schema/data/grant/helper/trigger change; no calculation, amount, total,
-- paid/balance, numbering (0038) or report behavior is affected.
--
-- ============================== ROLLBACK BLOCK ==============================
-- Exact pre-migration DDL (verified byte-identical against live pg_policies and
-- the committed policySpec.ts on 2026-07-03, zero drift). To roll back:
--
--   drop policy if exists payment_insert on public.payment;
--   create policy payment_insert on public.payment for insert
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--   drop policy if exists payment_update on public.payment;
--   create policy payment_update on public.payment for update
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--   -- (no DELETE policy existed before either — nothing to restore there)
--
-- Rollback verification: pg_policies shows the two plain can_see predicates again
-- (old md5s), DELETE still absent, and a rolled-back post-start regular INSERT
-- dry-run succeeds again.
-- ============================================================================

begin;

drop policy if exists payment_insert on public.payment;
create policy payment_insert on public.payment for insert
  with check (
    tenant_id = private.auth_tenant_id()
    and private.auth_can_see_office(office_id)
    and coalesce(reservation_id, (select i.reservation_id from public.invoice i where i.id = invoice_id)) is not null
    and private.auth_can_edit_money(coalesce(reservation_id, (select i.reservation_id from public.invoice i where i.id = invoice_id)))
  );

drop policy if exists payment_update on public.payment;
create policy payment_update on public.payment for update
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)
         and private.auth_role() = any (array['admin','master','finance']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)
         and private.auth_role() = any (array['admin','master','finance']));

commit;
