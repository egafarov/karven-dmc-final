-- 0053: B2.2 — G1 harmonization: pre-0032 families → subtree office model.
-- Owner decisions: D3 (master/finance = own office + virtual children, never other
-- root offices; admin = only tenant-wide role) and Q1–Q7 (2 July 2026):
--   Q1 finance keeps own-office writes (own-office clause is role-independent, as before);
--   Q2 supervisor/regular unchanged (own office only);
--   Q3 program_template stays office-scoped; Q4 allotment/stop_sale keep own office_id;
--   Q5 one migration for exactly the 10 pinned G1 tables; Q6 visible narrowing for
--   master/finance accepted; Q7 staging-only, production deferred.
-- Scope: drops/recreates exactly 20 policies (10 select + 10 write). No schema, table,
-- data, grant or helper-function changes. Policy names preserved.
--
-- ============================== ROLLBACK BLOCK ==============================
-- Exact pre-migration DDL (verified byte-identical against live pg_policies and the
-- committed policySpec.ts on 2026-07-02, zero drift). To roll back, run this loop:
--
-- do $$
-- declare t record;
-- begin
--   for t in
--     select * from (values
--       ('allotment','allotment_select','allotment_write'),
--       ('allotment_movement','allotment_movement_select','allotment_movement_write'),
--       ('hotel_rate','hotel_rate_select','hotel_rate_write'),
--       ('partner','partner_select','partner_write'),
--       ('partner_contact','partner_contact_select','partner_contact_write'),
--       ('program_template','program_template_select','program_template_write'),
--       ('program_template_version','ptv_select','ptv_write'),
--       ('stop_sale','stop_sale_select','stop_sale_write'),
--       ('supplier','supplier_select','supplier_write'),
--       ('supplier_contact','supplier_contact_select','supplier_contact_write')
--     ) as v(tbl, sel_pol, wr_pol)
--   loop
--     execute format('drop policy if exists %I on public.%I', t.sel_pol, t.tbl);
--     execute format(
--       'create policy %I on public.%I for select using (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() = any (array[''admin'',''master'',''finance''])))',
--       t.sel_pol, t.tbl);
--     execute format('drop policy if exists %I on public.%I', t.wr_pol, t.tbl);
--     execute format(
--       'create policy %I on public.%I for all using (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() = any (array[''admin'',''master'']))) with check (tenant_id = private.auth_tenant_id() and (office_id = private.auth_office_id() or private.auth_role() = any (array[''admin'',''master''])))',
--       t.wr_pol, t.tbl);
--   end loop;
-- end $$;
--
-- Rollback verification: the 10 SELECT quals share md5 4fb91abe61623a6841655f4deb130f93
-- and the 10 write quals share md5 9cf2bd8c614afdfca2f100c9055fc35a again, and the
-- pre-migration impersonation matrix (master/finance GE see AZ) is restored.
-- ============================================================================

begin;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('allotment','allotment_select','allotment_write'),
      ('allotment_movement','allotment_movement_select','allotment_movement_write'),
      ('hotel_rate','hotel_rate_select','hotel_rate_write'),
      ('partner','partner_select','partner_write'),
      ('partner_contact','partner_contact_select','partner_contact_write'),
      ('program_template','program_template_select','program_template_write'),
      ('program_template_version','ptv_select','ptv_write'),
      ('stop_sale','stop_sale_select','stop_sale_write'),
      ('supplier','supplier_select','supplier_write'),
      ('supplier_contact','supplier_contact_select','supplier_contact_write')
    ) as v(tbl, sel_pol, wr_pol)
  loop
    execute format('drop policy if exists %I on public.%I', t.sel_pol, t.tbl);
    execute format(
      'create policy %I on public.%I for select using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))',
      t.sel_pol, t.tbl);
    execute format('drop policy if exists %I on public.%I', t.wr_pol, t.tbl);
    execute format(
      'create policy %I on public.%I for all using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id)) with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id))',
      t.wr_pol, t.tbl);
  end loop;
end $$;

commit;
