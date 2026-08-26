-- 0083: HOTEL-RLS-01 - the hotel catalogue's WRITE role, enforced by the DATABASE.
--
-- WHY. PR #190 (HOTEL-ROLES-01) narrowed hotel catalogue editing to Admin, Master and Supervisor
-- in the application: the page stopped rendering the controls and all ten server actions began
-- refusing. The database was left exactly as it was, and the database is the real door. All four
-- hotel catalogue tables resolve their write policy to
--
--     tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id)
--
-- and `private.auth_can_manage_office` (0066 body) reads, verbatim:
--
--     private.auth_role() = 'admin'
--     or (private.auth_role() = any (array['master','finance','supervisor','regular'])
--         and target = private.auth_office_id())
--     or (private.auth_role() = any (array['master','supervisor'])
--         and target in (select * from private.office_subtree_ids(private.auth_office_id())));
--
-- There is NO role term in it beyond office reach. So Finance and Regular could still INSERT,
-- UPDATE and DELETE hotel rows, rates, stop-sales and contacts anywhere in their own office - by
-- PostgREST, by a script, by anything that is not the screen PR #190 changed. This migration adds
-- the missing role term, and only that.
--
-- WHAT IS DELIBERATELY NOT TOUCHED.
--   * READS. All four `_select` policies are untouched: every authenticated role still reads the
--     whole hotel catalogue in its office scope, which is the decision PR #190 recorded.
--   * OFFICE SCOPE. Every policy below keeps calling the SAME 0066 helper with the SAME argument,
--     so Admin stays tenant-wide, Master/Supervisor stay inside their subtree, and Finance/Regular
--     stay in their own office. This file only ADDS a term; it widens nothing, anywhere.
--   * TENANT ISOLATION. The `tenant_id = private.auth_tenant_id()` term is byte-identical to the
--     0053 form, and the two sub-selects re-assert it on the parent row as well.
--   * NON-HOTEL SUPPLIERS. `public.supplier` is shared: its CHECK constraint admits
--     'hotel','transport','restaurant','guide','entrance','other', and the payable-supplier screen
--     manages the non-hotel categories. Narrowing supplier_write outright would have silently
--     restricted flows this slice was never asked to touch, so the role term is CATEGORY-AWARE and
--     fires only on hotel rows. The same reasoning applies to supplier_contact, which the payable
--     supplier screen also uses.
--
-- THE SHAPE, AND WHY IT IS DENY-BY-DEFAULT. For `supplier` the category is on the row itself, so
-- the term reads "not a hotel, or you hold the role". For the three child tables the category
-- lives on the parent, and the term is written the other way round on purpose:
--
--     private.auth_role() in ('admin','master','supervisor')
--     or exists (select 1 from public.supplier s
--                 where s.id = supplier_id and s.tenant_id = private.auth_tenant_id()
--                   and s.category <> 'hotel')
--
-- A Finance or Regular writer must PROVE the parent is a non-hotel supplier. If the parent is a
-- hotel the EXISTS is false and the write is denied; if the parent cannot be seen at all, or does
-- not exist, or belongs to another tenant, the EXISTS is also false and the write is denied. The
-- negative form (`not exists ... category = 'hotel'`) would have done the opposite - an unreadable
-- parent would have opened the door - which is why it is not used here.
--
-- The three roles are the same list the application holds in src/lib/hotel/editAccess.ts
-- (HOTEL_CATALOGUE_EDIT_ROLES). Two layers, one rule.
--
-- PRECEDENT. The inline `private.auth_role() in (...)` term and the `exists (select 1 from
-- <parent> ...)` sub-select are both taken from 0079 (PCL-01), which locked the partner catalogue
-- to Admin/Master the same way. Policy NAMES are preserved, so this is a predicate change and not
-- a rename, exactly as 0079 did.
--
-- FORWARD-ONLY. Policy replacement only. No schema, table, column, index, grant, helper function,
-- trigger or row is created, altered, moved or deleted. No data is written.
--
-- ============================== ROLLBACK BLOCK ==============================
-- Restore the four write policies to their 0053 (B2.2) form, which is what production runs today
-- and what policySpec.ts pins as `all(<table>, Q_MANAGE)`:
--
-- do $$
-- declare t record;
-- begin
--   for t in
--     select * from (values
--       ('hotel_rate','hotel_rate_write'),
--       ('stop_sale','stop_sale_write'),
--       ('supplier','supplier_write'),
--       ('supplier_contact','supplier_contact_write')
--     ) as v(tbl, wr_pol)
--   loop
--     execute format('drop policy if exists %I on public.%I', t.wr_pol, t.tbl);
--     execute format(
--       'create policy %I on public.%I for all using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id)) with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id))',
--       t.wr_pol, t.tbl);
--   end loop;
-- end $$;
--
-- Nothing else in this file creates or alters an object, so the loop above is a complete rollback.
-- ============================================================================

begin;

-- --------------- 1. supplier: the hotel row itself, category-aware ---------------
-- USING sees the OLD row and WITH CHECK the NEW one, so a Finance user can neither edit an
-- existing hotel nor turn a guide row into one.
drop policy if exists supplier_write on public.supplier;
create policy supplier_write on public.supplier for all
  using (
    tenant_id = private.auth_tenant_id()
    and private.auth_can_manage_office(office_id)
    and (category <> 'hotel' or private.auth_role() in ('admin','master','supervisor'))
  )
  with check (
    tenant_id = private.auth_tenant_id()
    and private.auth_can_manage_office(office_id)
    and (category <> 'hotel' or private.auth_role() in ('admin','master','supervisor'))
  );

-- --------------- 2. the three child tables, parent-aware and deny-by-default ---------------
-- hotel_rate and stop_sale are hotel catalogue tables by construction (0006/0045) and hold no
-- non-hotel rows today; supplier_contact genuinely is shared. All three are written the same way
-- so that the rule reads identically wherever a reader lands, and so that a row whose parent is
-- not a hotel keeps behaving exactly as it did before this migration.
do $$
declare t record;
begin
  for t in
    select * from (values
      ('hotel_rate',       'hotel_rate_write'),
      ('stop_sale',        'stop_sale_write'),
      ('supplier_contact', 'supplier_contact_write')
    ) as v(tbl, wr_pol)
  loop
    execute format('drop policy if exists %I on public.%I', t.wr_pol, t.tbl);
    execute format(
      'create policy %I on public.%I for all using ('
      || 'tenant_id = private.auth_tenant_id() '
      || 'and private.auth_can_manage_office(office_id) '
      || 'and (private.auth_role() in (''admin'',''master'',''supervisor'') '
      || 'or exists (select 1 from public.supplier s where s.id = supplier_id '
      || 'and s.tenant_id = private.auth_tenant_id() and s.category <> ''hotel''))'
      || ') with check ('
      || 'tenant_id = private.auth_tenant_id() '
      || 'and private.auth_can_manage_office(office_id) '
      || 'and (private.auth_role() in (''admin'',''master'',''supervisor'') '
      || 'or exists (select 1 from public.supplier s where s.id = supplier_id '
      || 'and s.tenant_id = private.auth_tenant_id() and s.category <> ''hotel''))'
      || ')',
      t.wr_pol, t.tbl);
  end loop;
end $$;

commit;
