-- 0071: S1 - advisor hardening for city_request (LEG-001..004; advisor follow-up to 0069/0070).
-- Owner-approved, evidence-refined closure of the three targeted S1 advisor findings. Adds ONLY:
--   * index city_request_partner_id_idx on public.city_request (partner_id): resolves the
--     unindexed-foreign-key advisor finding for city_request_partner_id_fkey;
--   * index city_request_requested_by_idx on public.city_request (requested_by): resolves the
--     unindexed-foreign-key advisor finding for city_request_requested_by_fkey;
--   * initplan-safe rewrite of policy city_request_select via ALTER POLICY: the direct per-row
--     requested_by = auth.uid() becomes requested_by = (select auth.uid()); the tenant and F1
--     office-tree predicates, the SELECT command, and the roles are preserved unchanged;
--     resolves the auth_rls_initplan advisor finding. No other schema/data/grant/function change.
begin;

create index city_request_partner_id_idx
  on public.city_request (partner_id);

create index city_request_requested_by_idx
  on public.city_request (requested_by);

alter policy city_request_select
on public.city_request
using (
  tenant_id = private.auth_tenant_id()
  and (
    requested_by = (select auth.uid())
    or private.auth_can_see_office(office_id) is true
  )
);

commit;
