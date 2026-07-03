-- 0058: B2.3.4.3c — invoice INSERT becomes Admin/Master/Finance only (owner D2,
-- plan P1_B2_3_4_3 §6). AUTHORIZATION ONLY — mirrors the app guard shipped in
-- B2.3.4.2 (createInvoiceForReservation -> assertMoneyPrivileged on the CREATE path).
-- The invoice is a client-facing finance document; issuing one is an AMF operation.
--
-- DELIBERATELY UNTOUCHED (owner D1 — syncInvoicePaidStatus analysis):
--   * invoice UPDATE stays broad (tenant + can_see_office) — the derived
--     paid/sent status update runs under the RLS of the payer (incl. a regular
--     user recording a legitimate pre-start client payment); an AMF-only UPDATE
--     rule would break that flow. The residual gap is documented and pinned in
--     policySpec/moneyWriteSpec tests; any future full mirror needs a separate
--     owner-approved derived-status design.
--   * invoice DELETE stays DENIED by absence of a policy (0054) — not recreated.
--   * invoice SELECT untouched. 0038 numbering trigger/function/counter untouched.
--   * payment (0057), guide_cash (0056), cost/commission (0055) untouched.
-- No schema/data/grant/helper/trigger change; no calculation, totals, paid/balance,
-- numbering or report behavior is affected.
--
-- ============================== ROLLBACK BLOCK ==============================
-- Exact pre-migration DDL (verified byte-identical against live pg_policies and
-- the committed policySpec.ts on 2026-07-03, zero drift). To roll back:
--
--   drop policy if exists invoice_insert on public.invoice;
--   create policy invoice_insert on public.invoice for insert
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));
--
-- Rollback verification: pg_policies shows the plain can_see INSERT predicate
-- again (old md5), UPDATE/SELECT/absent-DELETE unchanged throughout, and a
-- rolled-back own-office regular INSERT dry-run succeeds again.
-- ============================================================================

begin;

drop policy if exists invoice_insert on public.invoice;
create policy invoice_insert on public.invoice for insert
  with check (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)
              and private.auth_role() = any (array['admin','master','finance']));

commit;
