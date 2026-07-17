-- F1 office-tree role-matrix + hierarchy-integrity tests (LOCAL DISPOSABLE DB ONLY).
-- Run with: psql -v ON_ERROR_STOP=1 -f f1_office_tree_matrix.sql   (as postgres, e.g. supabase local)
-- NEVER run against staging/production: it inserts auth.users fixtures (then rolls back).
-- Everything happens in ONE transaction that ends with ROLLBACK — the database is left unchanged.
-- Graph (per the F1 prompt) — tenant T1F1: Root A ├─ Child A1 ─ Grandchild A1a ├─ Child A2;
-- Root B ─ Child B1. Tenant T2F1: Root C ─ Child C1. Users assigned to Root A / Child A1.
-- The TS mirror of this matrix lives in src/lib/auth/officeScopeFixtures.ts (kept in sync by
-- officeScope.test.ts "SQL parity" pins). Update BOTH together.
\set ON_ERROR_STOP on
begin;

-- 0. ENVIRONMENT BASELINE GATE (replaces the former transactional self-grant, which
-- masked harness ACL drift). The local stack must ALREADY provide the verified
-- staging/production default-privilege model: creation-time table DML for
-- anon/authenticated/service_role (bootstrap: f1-localdb supabase/roles.sql; evidence:
-- S1 staging migration review package, ACL investigation). If this gate fails, fix the
-- stack bootstrap - do NOT weaken the gate, do NOT grant here, do NOT touch migrations.
do $$
begin
  if not (has_table_privilege('authenticated','public.partner','select')
      and has_table_privilege('authenticated','public.partner','update')
      and has_table_privilege('authenticated','public.quotation','update')
      and has_table_privilege('authenticated','public.reservation','update')
      and has_table_privilege('anon','public.partner','select')
      and has_table_privilege('service_role','public.partner','delete')
      and not has_table_privilege('authenticated','public.profile','update')                        -- 0011 narrowing intact
      and not has_table_privilege('authenticated','public.reservation_supplier_assignment','delete') -- 0065 narrowing intact
  ) then
    raise exception 'F1 0. ENVIRONMENT BASELINE MISMATCH: local stack does not reproduce the deploy-target ACL model (or a chain narrowing regressed)';
  end if;
  raise notice 'F1 0. environment baseline: deploy-target ACL model + chain narrowings verified';
end $$;

-- ─── helpers ───
create function pg_temp.assert(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'F1 ASSERT FAILED: %', p_msg; end if;
end $$;

create function pg_temp.impersonate(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claims',
                     json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

create function pg_temp.expect_error(p_sql text, p_state text, p_msg text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
    raise exception 'F1 ASSERT FAILED: % — statement unexpectedly SUCCEEDED', p_msg;
  exception when others then
    if sqlstate = 'P0001' then raise; end if;  -- re-raise our own assert failures
    if sqlstate <> p_state then
      raise exception 'F1 ASSERT FAILED: % — expected SQLSTATE % got % (%)', p_msg, p_state, sqlstate, sqlerrm;
    end if;
  end;
end $$;

-- ─── fixtures (as postgres — RLS bypassed on purpose; rolled back at the end) ───
insert into public.tenant (id, name) values
  ('f1a00000-0000-4000-8000-0000000000f1', 'F1 Tenant One'),
  ('f1a00000-0000-4000-8000-0000000000f2', 'F1 Tenant Two');

insert into public.office (id, tenant_id, code, name, kind, currency, parent_office_id) values
  ('f10f0000-0000-4000-8000-0000000000aa','f1a00000-0000-4000-8000-0000000000f1','F1RA','Root A','real','USD',null),
  ('f10f0000-0000-4000-8000-0000000000a1','f1a00000-0000-4000-8000-0000000000f1','F1A1','Child A1','real','USD','f10f0000-0000-4000-8000-0000000000aa'),
  ('f10f0000-0000-4000-8000-00000000a1a0','f1a00000-0000-4000-8000-0000000000f1','F1A1A','Grandchild A1a','virtual','USD','f10f0000-0000-4000-8000-0000000000a1'),
  ('f10f0000-0000-4000-8000-0000000000a2','f1a00000-0000-4000-8000-0000000000f1','F1A2','Child A2','real','USD','f10f0000-0000-4000-8000-0000000000aa'),
  ('f10f0000-0000-4000-8000-0000000000bb','f1a00000-0000-4000-8000-0000000000f1','F1RB','Root B','real','USD',null),
  ('f10f0000-0000-4000-8000-0000000000b1','f1a00000-0000-4000-8000-0000000000f1','F1B1','Child B1','real','USD','f10f0000-0000-4000-8000-0000000000bb'),
  ('f10f0000-0000-4000-8000-0000000000cc','f1a00000-0000-4000-8000-0000000000f2','F1RC','Root C','real','USD',null),
  ('f10f0000-0000-4000-8000-0000000000c1','f1a00000-0000-4000-8000-0000000000f2','F1C1','Child C1','real','USD','f10f0000-0000-4000-8000-0000000000cc');

-- auth.users → 0004 trigger auto-creates profiles; we then set tenant/office/role explicitly.
insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001','f1-admin@test.local'),
  ('f1000000-0000-4000-8000-000000000002','f1-master-ra@test.local'),
  ('f1000000-0000-4000-8000-000000000003','f1-master-a1@test.local'),
  ('f1000000-0000-4000-8000-000000000004','f1-finance-a1@test.local'),
  ('f1000000-0000-4000-8000-000000000005','f1-supervisor-a1@test.local'),
  ('f1000000-0000-4000-8000-000000000006','f1-regular-a1@test.local'),
  ('f1000000-0000-4000-8000-000000000007','f1-master-null@test.local'),
  ('f1000000-0000-4000-8000-000000000008','f1-regular-null@test.local'),
  ('f1000000-0000-4000-8000-000000000009','f1-master-rc@test.local');

update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='admin',      office_id=null                                          where id='f1000000-0000-4000-8000-000000000001';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='master',     office_id='f10f0000-0000-4000-8000-0000000000aa'        where id='f1000000-0000-4000-8000-000000000002';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='master',     office_id='f10f0000-0000-4000-8000-0000000000a1'        where id='f1000000-0000-4000-8000-000000000003';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='finance',    office_id='f10f0000-0000-4000-8000-0000000000a1'        where id='f1000000-0000-4000-8000-000000000004';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='supervisor', office_id='f10f0000-0000-4000-8000-0000000000a1'        where id='f1000000-0000-4000-8000-000000000005';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='regular',    office_id='f10f0000-0000-4000-8000-0000000000a1'        where id='f1000000-0000-4000-8000-000000000006';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='master',     office_id=null                                          where id='f1000000-0000-4000-8000-000000000007';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f1', role='regular',    office_id=null                                          where id='f1000000-0000-4000-8000-000000000008';
update public.profile set tenant_id='f1a00000-0000-4000-8000-0000000000f2', role='master',     office_id='f10f0000-0000-4000-8000-0000000000cc'        where id='f1000000-0000-4000-8000-000000000009';

-- one reservation per office (row-level probes)
insert into public.reservation (tenant_id, office_id, code, snapshot) values
  ('f1a00000-0000-4000-8000-0000000000f1','f10f0000-0000-4000-8000-0000000000aa','F1-R-RA','{}'),
  ('f1a00000-0000-4000-8000-0000000000f1','f10f0000-0000-4000-8000-0000000000a1','F1-R-A1','{}'),
  ('f1a00000-0000-4000-8000-0000000000f1','f10f0000-0000-4000-8000-00000000a1a0','F1-R-A1A','{}'),
  ('f1a00000-0000-4000-8000-0000000000f1','f10f0000-0000-4000-8000-0000000000a2','F1-R-A2','{}'),
  ('f1a00000-0000-4000-8000-0000000000f1','f10f0000-0000-4000-8000-0000000000bb','F1-R-RB','{}'),
  ('f1a00000-0000-4000-8000-0000000000f1','f10f0000-0000-4000-8000-0000000000b1','F1-R-B1','{}'),
  ('f1a00000-0000-4000-8000-0000000000f2','f10f0000-0000-4000-8000-0000000000cc','F1-R-RC','{}'),
  ('f1a00000-0000-4000-8000-0000000000f2','f10f0000-0000-4000-8000-0000000000c1','F1-R-C1','{}');

-- ─── 1. helper-level role matrix (can_see / can_manage per user × office) ───
-- Admin rows for the T2 offices pin the DOCUMENTED helper behavior (true): the tenant
-- boundary is anchored in every policy's `tenant_id = private.auth_tenant_id()` AND —
-- the row-level probes below prove admin still gets ZERO cross-tenant rows.
do $$
declare rec record; v_see boolean; v_mng boolean;
begin
  for rec in
    select m.usr, m.tgt, m.exp_see, m.exp_mng, u.uid, o.id as tgt_id
    from (values
      ('admin','F1RA',true,true),('admin','F1A1',true,true),('admin','F1A1A',true,true),('admin','F1A2',true,true),
      ('admin','F1RB',true,true),('admin','F1B1',true,true),('admin','F1RC',true,true),('admin','F1C1',true,true),
      ('master_ra','F1RA',true,true),('master_ra','F1A1',true,true),('master_ra','F1A1A',true,true),('master_ra','F1A2',true,true),
      ('master_ra','F1RB',false,false),('master_ra','F1B1',false,false),('master_ra','F1RC',false,false),('master_ra','F1C1',false,false),
      ('master_a1','F1RA',false,false),('master_a1','F1A1',true,true),('master_a1','F1A1A',true,true),('master_a1','F1A2',false,false),
      ('master_a1','F1RB',false,false),('master_a1','F1B1',false,false),('master_a1','F1RC',false,false),('master_a1','F1C1',false,false),
      ('finance_a1','F1RA',false,false),('finance_a1','F1A1',true,true),('finance_a1','F1A1A',true,false),('finance_a1','F1A2',false,false),
      ('finance_a1','F1RB',false,false),('finance_a1','F1B1',false,false),('finance_a1','F1RC',false,false),('finance_a1','F1C1',false,false),
      ('supervisor_a1','F1RA',false,false),('supervisor_a1','F1A1',true,true),('supervisor_a1','F1A1A',true,true),('supervisor_a1','F1A2',false,false),
      ('supervisor_a1','F1RB',false,false),('supervisor_a1','F1B1',false,false),('supervisor_a1','F1RC',false,false),('supervisor_a1','F1C1',false,false),
      ('regular_a1','F1RA',false,false),('regular_a1','F1A1',true,true),('regular_a1','F1A1A',false,false),('regular_a1','F1A2',false,false),
      ('regular_a1','F1RB',false,false),('regular_a1','F1B1',false,false),('regular_a1','F1RC',false,false),('regular_a1','F1C1',false,false),
      ('master_null','F1RA',false,false),('master_null','F1A1',false,false),('master_null','F1A1A',false,false),('master_null','F1A2',false,false),
      ('master_null','F1RB',false,false),('master_null','F1B1',false,false),('master_null','F1RC',false,false),('master_null','F1C1',false,false),
      ('regular_null','F1RA',false,false),('regular_null','F1A1',false,false),('regular_null','F1A1A',false,false),('regular_null','F1A2',false,false),
      ('regular_null','F1RB',false,false),('regular_null','F1B1',false,false),('regular_null','F1RC',false,false),('regular_null','F1C1',false,false),
      ('master_rc','F1RA',false,false),('master_rc','F1A1',false,false),('master_rc','F1A1A',false,false),('master_rc','F1A2',false,false),
      ('master_rc','F1RB',false,false),('master_rc','F1B1',false,false),('master_rc','F1RC',true,true),('master_rc','F1C1',true,true)
    ) as m(usr, tgt, exp_see, exp_mng)
    join (values
      ('admin','f1000000-0000-4000-8000-000000000001'::uuid),
      ('master_ra','f1000000-0000-4000-8000-000000000002'::uuid),
      ('master_a1','f1000000-0000-4000-8000-000000000003'::uuid),
      ('finance_a1','f1000000-0000-4000-8000-000000000004'::uuid),
      ('supervisor_a1','f1000000-0000-4000-8000-000000000005'::uuid),
      ('regular_a1','f1000000-0000-4000-8000-000000000006'::uuid),
      ('master_null','f1000000-0000-4000-8000-000000000007'::uuid),
      ('regular_null','f1000000-0000-4000-8000-000000000008'::uuid),
      ('master_rc','f1000000-0000-4000-8000-000000000009'::uuid)
    ) as u(usr, uid) on u.usr = m.usr
    join public.office o on o.code = m.tgt
  loop
    perform pg_temp.impersonate(rec.uid);
    v_see := private.auth_can_see_office(rec.tgt_id);
    v_mng := private.auth_can_manage_office(rec.tgt_id);
    perform pg_temp.assert(coalesce(v_see, false) = rec.exp_see,
      rec.usr || ' can_see ' || rec.tgt || ': expected ' || rec.exp_see || ' got ' || coalesce(v_see::text, 'null'));
    perform pg_temp.assert(coalesce(v_mng, false) = rec.exp_mng,
      rec.usr || ' can_manage ' || rec.tgt || ': expected ' || rec.exp_mng || ' got ' || coalesce(v_mng::text, 'null'));
  end loop;
  raise notice 'F1 helper matrix: 72 user x office expectations passed';
end $$;

-- ─── 2. accessible-office-id sets per user (sorted office codes) ───
create function pg_temp.accessible_codes(p_uid uuid) returns text[] language plpgsql as $$
declare v text[];
begin
  perform pg_temp.impersonate(p_uid);
  select coalesce(array_agg(o.code order by o.code), '{}'::text[]) into v
  from private.auth_accessible_office_ids() as a(id)
  join public.office o on o.id = a.id;
  return v;
end $$;

do $$
begin
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000001')
    = array['F1A1','F1A1A','F1A2','F1B1','F1RA','F1RB'], 'admin (NULL office) accessible = ALL tenant-1 offices, no fake office needed');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000002')
    = array['F1A1','F1A1A','F1A2','F1RA'], 'master@RootA accessible = root + ALL descendants');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000003')
    = array['F1A1','F1A1A'], 'master@ChildA1 accessible = A1 subtree only (no parent/sibling)');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000004')
    = array['F1A1','F1A1A'], 'finance@ChildA1 accessible = A1 subtree only');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000005')
    = array['F1A1','F1A1A'], 'supervisor@ChildA1 accessible = A1 subtree (ROLE-004 tree)');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000006')
    = array['F1A1'], 'regular@ChildA1 accessible = EXACT office only (no descendants)');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000007')
    = '{}'::text[], 'master with NULL office accessible = empty');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000008')
    = '{}'::text[], 'regular with NULL office accessible = empty');
  perform pg_temp.assert(pg_temp.accessible_codes('f1000000-0000-4000-8000-000000000009')
    = array['F1C1','F1RC'], 'tenant-2 master accessible = tenant-2 tree only');
  raise notice 'F1 accessible-set matrix: 9 users passed';
end $$;

-- ─── 3. ROW-level RLS probes (real `authenticated` role — policies enforced) ───
create function pg_temp.visible_reservations(p_uid uuid) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  select count(*) into n from public.reservation where code like 'F1-R-%';
  execute 'reset role';
  return n;
end $$;

create function pg_temp.try_update_reservation(p_uid uuid, p_code text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  update public.reservation set title = 'F1 write probe' where code = p_code;
  get diagnostics n = row_count;
  execute 'reset role';
  return n;
end $$;

do $$
begin
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000001') = 6,
    'admin sees ALL 6 tenant-1 reservations and ZERO tenant-2 rows (tenant boundary holds)');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000002') = 4,
    'master@RootA sees exactly the 4 subtree reservations (RA,A1,A1a,A2)');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000003') = 2,
    'master@ChildA1 sees A1+A1a only — parent/sibling/unrelated invisible');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000004') = 2,
    'finance@ChildA1 sees A1+A1a only');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000005') = 2,
    'supervisor@ChildA1 sees A1+A1a (ROLE-004 tree visibility)');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000006') = 1,
    'regular@ChildA1 sees EXACTLY its office — grandchild A1a stays invisible');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000007') = 0,
    'master with NULL office sees nothing');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000008') = 0,
    'regular with NULL office sees nothing');
  perform pg_temp.assert(pg_temp.visible_reservations('f1000000-0000-4000-8000-000000000009') = 2,
    'tenant-2 master sees only tenant-2 reservations (RC,C1)');
  raise notice 'F1 row-level SELECT matrix: 9 users passed';
end $$;

do $$
begin
  -- write scope: full-tree writes for master/supervisor; finance = own office only; regular exact
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000003','F1-R-A1A') = 1,
    'master@ChildA1 WRITES the grandchild reservation (full tree — impossible pre-0066)');
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000003','F1-R-RA') = 0,
    'master@ChildA1 cannot write the PARENT office reservation');
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000004','F1-R-A1') = 1,
    'finance@ChildA1 keeps OWN-office operational write (Q1 preserved)');
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000004','F1-R-A1A') = 0,
    'finance@ChildA1 gets NO tree write on operational tables (manage excludes finance)');
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000005','F1-R-A1A') = 1,
    'supervisor@ChildA1 writes within the tree (ROLE-004 canonical)');
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000006','F1-R-A1') = 1,
    'regular@ChildA1 writes its exact office');
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000006','F1-R-A1A') = 0,
    'regular@ChildA1 cannot write the descendant office (no inheritance)');
  perform pg_temp.assert(pg_temp.try_update_reservation('f1000000-0000-4000-8000-000000000009','F1-R-RA') = 0,
    'tenant-2 master cannot write tenant-1 rows (recursion never escapes the tenant)');
  raise notice 'F1 row-level WRITE matrix: 8 probes passed';
end $$;

-- ─── 4. profile visibility (foundational policy rewrite) ───
create function pg_temp.visible_profiles(p_uid uuid) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  select count(*) into n from public.profile where id::text like 'f1000000-%';
  execute 'reset role';
  return n;
end $$;

do $$
begin
  perform pg_temp.assert(pg_temp.visible_profiles('f1000000-0000-4000-8000-000000000001') = 8,
    'admin sees all 8 tenant-1 fixture profiles (not the tenant-2 one)');
  perform pg_temp.assert(pg_temp.visible_profiles('f1000000-0000-4000-8000-000000000002') = 5,
    'master@RootA sees self + the 4 subtree profiles; NULL-office profiles stay hidden');
  perform pg_temp.assert(pg_temp.visible_profiles('f1000000-0000-4000-8000-000000000003') = 4,
    'master@ChildA1 sees only A1-subtree profiles (was: EVERY tenant profile pre-0066)');
  perform pg_temp.assert(pg_temp.visible_profiles('f1000000-0000-4000-8000-000000000004') = 4,
    'finance@ChildA1 sees only A1-subtree profiles');
  perform pg_temp.assert(pg_temp.visible_profiles('f1000000-0000-4000-8000-000000000005') = 1,
    'supervisor sees only self (profile policy not widened)');
  perform pg_temp.assert(pg_temp.visible_profiles('f1000000-0000-4000-8000-000000000006') = 1,
    'regular sees only self');
  perform pg_temp.assert(pg_temp.visible_profiles('f1000000-0000-4000-8000-000000000009') = 1,
    'tenant-2 master sees only self (tenant boundary)');
  raise notice 'F1 profile-visibility matrix: 7 users passed';
end $$;

-- ─── 5. office structural writes are Admin-only (INF-003) ───
create function pg_temp.try_update_office(p_uid uuid, p_code text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  update public.office set name = name || ' *' where code = p_code;
  get diagnostics n = row_count;
  execute 'reset role';
  return n;
end $$;

do $$
begin
  perform pg_temp.assert(pg_temp.try_update_office('f1000000-0000-4000-8000-000000000002','F1RA') = 0,
    'master can NO LONGER mutate the office table (org structure is Admin-only, INF-003)');
  perform pg_temp.assert(pg_temp.try_update_office('f1000000-0000-4000-8000-000000000005','F1A1') = 0,
    'supervisor cannot mutate offices');
  perform pg_temp.assert(pg_temp.try_update_office('f1000000-0000-4000-8000-000000000001','F1RA') = 1,
    'admin mutates offices (org-wide hierarchy mutation remains Admin-only)');
  raise notice 'F1 office-write matrix: 3 probes passed';
end $$;

-- ─── 6. hierarchy integrity (as postgres) ───
do $$
begin
  perform pg_temp.assert(exists (select 1 from pg_indexes
    where schemaname='public' and indexname='office_parent_office_id_idx'),
    'parent_office_id partial index exists');
  perform pg_temp.assert((select confdeltype from pg_constraint
    where conname='office_parent_office_id_fkey') = 'r',
    'parent FK is explicitly ON DELETE RESTRICT');
  perform pg_temp.expect_error(
    $q$update public.office set parent_office_id = id where code = 'F1A2'$q$,
    '23514', 'self-parent rejected');
  perform pg_temp.expect_error(
    $q$update public.office set parent_office_id = (select id from public.office where code='F1A1') where code = 'F1RA'$q$,
    '23514', 'direct cycle (RA→A1→RA) rejected');
  perform pg_temp.expect_error(
    $q$update public.office set parent_office_id = (select id from public.office where code='F1A1A') where code = 'F1RA'$q$,
    '23514', 'multi-level cycle (RA→A1a→A1→RA) rejected');
  perform pg_temp.expect_error(
    $q$update public.office set parent_office_id = (select id from public.office where code='F1RA') where code = 'F1C1'$q$,
    '23514', 'cross-tenant parenting rejected');
  perform pg_temp.expect_error(
    $q$update public.office set tenant_id = 'f1a00000-0000-4000-8000-0000000000f2' where code = 'F1A1'$q$,
    '23514', 'moving an office with children to another tenant rejected');
  perform pg_temp.expect_error(
    $q$update public.profile set role = 'ghost' where id = 'f1000000-0000-4000-8000-000000000008'$q$,
    '23514', 'unknown role cannot exist at the DB level (CHECK constraint)');
  raise notice 'F1 hierarchy guards: 8 assertions passed';
end $$;

-- deletion: RESTRICT blocks a parent with children; a data-free leaf deletes cleanly
do $$
declare v_l uuid; v_ll uuid;
begin
  insert into public.office (tenant_id, code, name, kind, currency, parent_office_id)
    values ('f1a00000-0000-4000-8000-0000000000f1','F1L','Leaf L','real','USD',
            (select id from public.office where code='F1RB')) returning id into v_l;
  insert into public.office (tenant_id, code, name, kind, currency, parent_office_id)
    values ('f1a00000-0000-4000-8000-0000000000f1','F1LL','Leaf LL','real','USD', v_l) returning id into v_ll;
  perform pg_temp.expect_error(
    format($q$delete from public.office where id = %L$q$, v_l),
    '23503', 'deleting a parent with children is RESTRICTed (no silent orphaning)');
  delete from public.office where id = v_ll;
  delete from public.office where id = v_l;
  perform pg_temp.assert(not exists (select 1 from public.office where code in ('F1L','F1LL')),
    'child-first deletion succeeds (explicit, non-destructive order)');
end $$;

-- malformed legacy data: traversal terminates even on a manufactured cycle
do $$
declare v_m1 uuid; v_m2 uuid; n int;
begin
  alter table public.office disable trigger office_parent_guard;
  insert into public.office (tenant_id, code, name, kind, currency)
    values ('f1a00000-0000-4000-8000-0000000000f1','F1M1','Malformed 1','real','USD') returning id into v_m1;
  insert into public.office (tenant_id, code, name, kind, currency, parent_office_id)
    values ('f1a00000-0000-4000-8000-0000000000f1','F1M2','Malformed 2','real','USD', v_m1) returning id into v_m2;
  update public.office set parent_office_id = v_m2 where id = v_m1;  -- M1 ⇄ M2 cycle
  alter table public.office enable trigger office_parent_guard;
  select count(*) into n from private.office_subtree_ids(v_m1);
  perform pg_temp.assert(n = 2, 'subtree traversal TERMINATES on a malformed cycle (finite set, no hang)');
  select count(*) into n from private.office_subtree_ids((select id from public.office where code='F1RA'));
  perform pg_temp.assert(n = 4, 'RootA subtree unaffected by unrelated malformed data');
  raise notice 'F1 deletion + malformed-data guards passed';
end $$;

-- ─── EXECUTE-privilege hardening matrix (0066 + S3 security-hardening follow-up) ───
-- The NEW 0066 functions are internal-only; the PRE-EXISTING policy helpers keep their ACLs
-- because RLS policy expressions run as the CALLING role (the row-level probes above already
-- prove the full definer chain works for authenticated). Trigger execution needs no client
-- EXECUTE (checked once at CREATE TRIGGER time) — every guard probe above fired the trigger.
do $$
begin
  -- a PUBLIC grant would surface through any member role, so anon+authenticated=false covers PUBLIC
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.office_subtree_ids(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'private.office_subtree_ids(uuid)', 'execute'),
    'office_subtree_ids: no direct EXECUTE for public/anon/authenticated');
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.auth_accessible_office_ids()', 'execute')
    and not has_function_privilege('authenticated', 'private.auth_accessible_office_ids()', 'execute'),
    'auth_accessible_office_ids: no direct EXECUTE (no application consumer exists)');
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.office_parent_guard()', 'execute')
    and not has_function_privilege('authenticated', 'private.office_parent_guard()', 'execute'),
    'office_parent_guard: trigger-only');
  perform pg_temp.assert(
    has_function_privilege('authenticated', 'private.auth_can_see_office(uuid)', 'execute')
    and has_function_privilege('authenticated', 'private.auth_can_manage_office(uuid)', 'execute'),
    'pre-existing policy helpers REMAIN executable by authenticated (RLS evaluates as calling role)');
  raise notice 'F1 privilege flags: internal-only functions locked, policy helpers preserved';
end $$;

-- direct execution attempts as authenticated fail with 42501 for EVERY root (own tree /
-- same-tenant other tree / cross-tenant): the ACL check precedes execution, so direct helper
-- calls can never disclose office metadata of any tenant.
do $$
declare r text;
begin
  perform pg_temp.impersonate('f1000000-0000-4000-8000-000000000003');  -- master@ChildA1
  execute 'set local role authenticated';
  foreach r in array array[
    'f10f0000-0000-4000-8000-0000000000a1',  -- own subtree root
    'f10f0000-0000-4000-8000-0000000000bb',  -- same-tenant OTHER root
    'f10f0000-0000-4000-8000-0000000000cc'   -- CROSS-TENANT root
  ] loop
    begin
      execute format('select count(*) from private.office_subtree_ids(%L)', r);
      execute 'reset role';
      raise exception 'F1 ASSERT FAILED: direct office_subtree_ids(%) unexpectedly SUCCEEDED', r;
    exception when insufficient_privilege then null;  -- 42501 — expected
    end;
  end loop;
  begin
    execute 'select count(*) from private.auth_accessible_office_ids()';
    execute 'reset role';
    raise exception 'F1 ASSERT FAILED: direct auth_accessible_office_ids unexpectedly SUCCEEDED';
  exception when insufficient_privilege then null;  -- 42501 — expected
  end;
  execute 'reset role';
  raise notice 'F1 direct-execution denial: 4 probes passed (3 roots + accessible-set fn)';
end $$;

rollback;
\echo F1 OFFICE-TREE MATRIX: ALL ASSERTIONS PASSED (transaction rolled back; database unchanged)
