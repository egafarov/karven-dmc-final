-- S3 pax-tier storage + role-matrix tests (LOCAL DISPOSABLE DB ONLY; LEG-008/009/010;
-- covers migrations 0067 + 0068 — finance tier DB-guard, ALLOWLIST partner audit (0067
-- attaches NO partner audit; it first appears in 0068) and EXECUTE-privilege hardening).
-- Run with: psql -v ON_ERROR_STOP=1 -f s3_pax_tier_matrix.sql   (as postgres, supabase local)
-- NEVER against staging/production. ONE transaction, ROLLBACK at the end — DB left unchanged.
-- Graph mirrors the F1 suite: tenant S1: Root A ─ Child A1 ─ Grandchild A1a; tenant S2: Root C.
-- Partners: P_A1 (office A1), P_A1A (office A1a), P_RC (tenant-2 Root C). Quotes: Q_A1, Q_A1A.
\set ON_ERROR_STOP on
begin;

-- 0. ENVIRONMENT BASELINE GATE (replaces the former transactional self-grant; same
-- contract as the F1 suite - see that file's gate comment and the S1 review package).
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
    raise exception 'S3 0. ENVIRONMENT BASELINE MISMATCH: local stack does not reproduce the deploy-target ACL model (or a chain narrowing regressed)';
  end if;
  raise notice 'S3 0. environment baseline: deploy-target ACL model + chain narrowings verified';
end $$;

create function pg_temp.assert(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'S3 ASSERT FAILED: %', p_msg; end if;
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
    raise exception 'S3 ASSERT FAILED: % — statement unexpectedly SUCCEEDED', p_msg;
  exception when others then
    if sqlstate = 'P0001' then raise; end if;
    if sqlstate <> p_state then
      raise exception 'S3 ASSERT FAILED: % — expected SQLSTATE % got % (%)', p_msg, p_state, sqlstate, sqlerrm;
    end if;
  end;
end $$;

-- ─── fixtures (as postgres; rolled back) ───
insert into public.tenant (id, name) values
  ('51a00000-0000-4000-8000-0000000000f1', 'S3 Tenant One'),
  ('51a00000-0000-4000-8000-0000000000f2', 'S3 Tenant Two');

insert into public.office (id, tenant_id, code, name, kind, currency, parent_office_id) values
  ('510f0000-0000-4000-8000-0000000000aa','51a00000-0000-4000-8000-0000000000f1','S3RA','Root A','real','USD',null),
  ('510f0000-0000-4000-8000-0000000000a1','51a00000-0000-4000-8000-0000000000f1','S3A1','Child A1','real','USD','510f0000-0000-4000-8000-0000000000aa'),
  ('510f0000-0000-4000-8000-00000000a1a0','51a00000-0000-4000-8000-0000000000f1','S3A1A','Grandchild A1a','virtual','USD','510f0000-0000-4000-8000-0000000000a1'),
  ('510f0000-0000-4000-8000-0000000000cc','51a00000-0000-4000-8000-0000000000f2','S3RC','Root C','real','USD',null);

insert into auth.users (id, email) values
  ('51000000-0000-4000-8000-000000000001','s3-admin@test.local'),
  ('51000000-0000-4000-8000-000000000002','s3-master-ra@test.local'),
  ('51000000-0000-4000-8000-000000000003','s3-master-a1@test.local'),
  ('51000000-0000-4000-8000-000000000004','s3-finance-a1@test.local'),
  ('51000000-0000-4000-8000-000000000005','s3-supervisor-a1@test.local'),
  ('51000000-0000-4000-8000-000000000006','s3-regular-a1@test.local'),
  ('51000000-0000-4000-8000-000000000009','s3-master-rc@test.local');

update public.profile set tenant_id='51a00000-0000-4000-8000-0000000000f1', role='admin',      office_id=null                                   where id='51000000-0000-4000-8000-000000000001';
update public.profile set tenant_id='51a00000-0000-4000-8000-0000000000f1', role='master',     office_id='510f0000-0000-4000-8000-0000000000aa' where id='51000000-0000-4000-8000-000000000002';
update public.profile set tenant_id='51a00000-0000-4000-8000-0000000000f1', role='master',     office_id='510f0000-0000-4000-8000-0000000000a1' where id='51000000-0000-4000-8000-000000000003';
update public.profile set tenant_id='51a00000-0000-4000-8000-0000000000f1', role='finance',    office_id='510f0000-0000-4000-8000-0000000000a1' where id='51000000-0000-4000-8000-000000000004';
update public.profile set tenant_id='51a00000-0000-4000-8000-0000000000f1', role='supervisor', office_id='510f0000-0000-4000-8000-0000000000a1' where id='51000000-0000-4000-8000-000000000005';
update public.profile set tenant_id='51a00000-0000-4000-8000-0000000000f1', role='regular',    office_id='510f0000-0000-4000-8000-0000000000a1' where id='51000000-0000-4000-8000-000000000006';
update public.profile set tenant_id='51a00000-0000-4000-8000-0000000000f2', role='master',     office_id='510f0000-0000-4000-8000-0000000000cc' where id='51000000-0000-4000-8000-000000000009';

-- country_code required since 0069 (S1 geography guard)
insert into public.partner (id, tenant_id, office_id, code, name, country_code) values
  ('51aa0000-0000-4000-8000-0000000000a1','51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-0000000000a1','S3PA1','Partner A1','AZ'),
  ('51aa0000-0000-4000-8000-00000000a1a0','51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-00000000a1a0','S3PAA','Partner A1a','AZ'),
  ('51aa0000-0000-4000-8000-0000000000cc','51a00000-0000-4000-8000-0000000000f2','510f0000-0000-4000-8000-0000000000cc','S3PRC','Partner RC','GE');

insert into public.quotation (id, tenant_id, office_id, title, snapshot) values
  ('51cc0000-0000-4000-8000-0000000000a1','51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-0000000000a1','S3 Q A1','{"stays":[],"tiers":[{"pax":10,"veh":"midi","pct":0,"pp":0}]}'),
  ('51cc0000-0000-4000-8000-00000000a1a0','51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-00000000a1a0','S3 Q A1a','{"stays":[],"tiers":[{"pax":10,"veh":"midi","pct":0,"pp":0}]}');

-- ─── 1. storage envelope (CHECK) ───
do $$
begin
  perform pg_temp.expect_error(
    $q$update public.partner set default_pax_tiers = '[]'::jsonb where code = 'S3PA1'$q$,
    '23514', 'empty array rejected (empty custom setup is meaningless — inherit uses NULL)');
  perform pg_temp.expect_error(
    $q$update public.partner set default_pax_tiers = '"junk"'::jsonb where code = 'S3PA1'$q$,
    '23514', 'non-array rejected');
  perform pg_temp.expect_error(
    format($q$update public.partner set default_pax_tiers = %L::jsonb where code = 'S3PA1'$q$,
           (select jsonb_agg(jsonb_build_object('pax',10,'veh','midi','pct',0,'pp',0)) from generate_series(1,11))),
    '23514', 'more than 10 rows rejected');
  raise notice 'S3 storage envelope: 3 rejections passed';
end $$;

-- ─── 2. order + duplicates persist verbatim; full replacement is atomic ───
do $$
declare v jsonb;
begin
  update public.partner set default_pax_tiers =
    '[{"pax":10,"veh":"sprinter","pct":17,"pp":0,"note":"Sprinter"},
      {"pax":40,"veh":"bus","pct":11,"pp":0,"note":"Coach"},
      {"pax":10,"veh":"sprinter","pct":17,"pp":0,"note":"Sprinter"}]'::jsonb
    where code = 'S3PA1';
  select default_pax_tiers into v from public.partner where code = 'S3PA1';
  perform pg_temp.assert(jsonb_array_length(v) = 3, 'three rows stored');
  perform pg_temp.assert(v->0->>'veh' = 'sprinter' and v->1->>'veh' = 'bus' and v->2->>'veh' = 'sprinter',
    'array ORDER preserved verbatim (never re-sorted in SQL)');
  perform pg_temp.assert(v->0 = v->2, 'DUPLICATE rows preserved');
  update public.partner set default_pax_tiers = '[{"pax":25,"veh":"midi","pct":9,"pp":0}]'::jsonb
    where code = 'S3PA1';
  select default_pax_tiers into v from public.partner where code = 'S3PA1';
  perform pg_temp.assert(jsonb_array_length(v) = 1 and v->0->>'pax' = '25',
    'second write FULLY REPLACES the setup (single-column update = atomic)');
  update public.partner set default_pax_tiers = null where code = 'S3PA1';
  perform pg_temp.assert((select default_pax_tiers from public.partner where code='S3PA1') is null,
    'NULL = inherit global default');
  raise notice 'S3 ordering/duplicates/replacement: passed';
end $$;

-- ─── 3. partner-default role matrix (column guard + policies) ───
create function pg_temp.try_set_tiers(p_uid uuid, p_code text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  update public.partner set default_pax_tiers = '[{"pax":20,"veh":"midi","pct":14,"pp":0}]'::jsonb
    where code = p_code;
  get diagnostics n = row_count;
  execute 'reset role';
  return n;
end $$;

create function pg_temp.try_set_notes(p_uid uuid, p_code text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  update public.partner set notes = 'S3 probe' where code = p_code;
  get diagnostics n = row_count;
  execute 'reset role';
  return n;
end $$;

create function pg_temp.guard_blocks(p_uid uuid, p_code text) returns void language plpgsql as $$
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  begin
    update public.partner set default_pax_tiers = '[{"pax":20,"veh":"midi","pct":14,"pp":0}]'::jsonb
      where code = p_code;
    execute 'reset role';
    raise exception 'S3 ASSERT FAILED: guard did NOT block % on %', p_uid, p_code;
  exception when insufficient_privilege then
    execute 'reset role';  -- 42501 = PARTNER_PAX_TIERS_FORBIDDEN — expected
  end;
end $$;

do $$
begin
  perform pg_temp.assert(pg_temp.try_set_tiers('51000000-0000-4000-8000-000000000001','S3PAA') = 1,
    'ADMIN manages partner defaults globally');
  perform pg_temp.assert(pg_temp.try_set_tiers('51000000-0000-4000-8000-000000000002','S3PAA') = 1,
    'MASTER@RootA manages a GRANDCHILD-office partner (full F1 tree)');
  perform pg_temp.assert(pg_temp.try_set_tiers('51000000-0000-4000-8000-000000000003','S3PAA') = 1,
    'MASTER@ChildA1 manages a child-office partner (subtree)');
  perform pg_temp.guard_blocks('51000000-0000-4000-8000-000000000004','S3PA1');   -- finance, OWN office
  perform pg_temp.guard_blocks('51000000-0000-4000-8000-000000000005','S3PA1');   -- supervisor, own office
  perform pg_temp.guard_blocks('51000000-0000-4000-8000-000000000006','S3PA1');   -- regular, own office
  perform pg_temp.assert(pg_temp.try_set_tiers('51000000-0000-4000-8000-000000000009','S3PA1') = 0,
    'tenant-2 master reaches NOTHING cross-tenant (policy filters first)');
  perform pg_temp.assert(pg_temp.try_set_tiers('51000000-0000-4000-8000-000000000003','S3PRC') = 0,
    'tenant-1 master cannot touch a tenant-2 partner');
  perform pg_temp.assert(pg_temp.try_set_notes('51000000-0000-4000-8000-000000000004','S3PA1') = 1,
    'the guard is COLUMN-narrow: finance still edits other own-office partner fields');
  raise notice 'S3 partner-default role matrix: 9 probes passed';
end $$;

-- INSERT arm of the guard: a non-privileged role cannot CREATE a partner WITH a setup,
-- but plain partner creation (no setup) keeps working.
do $$
declare n int;
begin
  perform pg_temp.impersonate('51000000-0000-4000-8000-000000000006'); -- regular@A1
  execute 'set local role authenticated';
  begin
    insert into public.partner (tenant_id, office_id, code, name, country_code, default_pax_tiers) values
      ('51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-0000000000a1','S3PX1','Sneaky','AZ',
       '[{"pax":10,"veh":"midi","pct":0,"pp":0}]'::jsonb);
    execute 'reset role';
    raise exception 'S3 ASSERT FAILED: INSERT-with-setup was not blocked for regular';
  exception when insufficient_privilege then
    execute 'reset role';
  end;
  perform pg_temp.impersonate('51000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  insert into public.partner (tenant_id, office_id, code, name, country_code) values
    ('51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-0000000000a1','S3PX2','Plain partner','AZ');
  get diagnostics n = row_count;
  execute 'reset role';
  perform pg_temp.assert(n = 1, 'plain partner creation (no setup) still works for regular');
  raise notice 'S3 guard INSERT arm: passed';
end $$;

-- ─── 4. quotation-override write matrix (parent quotation policy — F1 can_manage) ───
create function pg_temp.try_update_quote(p_uid uuid, p_title text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  update public.quotation
    set snapshot = jsonb_set(snapshot, '{tiersOrigin}', '"quotation"'::jsonb)
    where title = p_title;
  get diagnostics n = row_count;
  execute 'reset role';
  return n;
end $$;

do $$
begin
  perform pg_temp.assert(pg_temp.try_update_quote('51000000-0000-4000-8000-000000000001','S3 Q A1a') = 1,
    'ADMIN writes any quotation (global)');
  perform pg_temp.assert(pg_temp.try_update_quote('51000000-0000-4000-8000-000000000002','S3 Q A1a') = 1,
    'MASTER@RootA writes a grandchild-office quotation (tree)');
  perform pg_temp.assert(pg_temp.try_update_quote('51000000-0000-4000-8000-000000000003','S3 Q A1a') = 1,
    'MASTER@ChildA1 writes a child-office quotation (tree)');
  perform pg_temp.assert(pg_temp.try_update_quote('51000000-0000-4000-8000-000000000005','S3 Q A1a') = 1,
    'SUPERVISOR@ChildA1 writes within the tree (F1/ROLE-004)');
  perform pg_temp.assert(pg_temp.try_update_quote('51000000-0000-4000-8000-000000000006','S3 Q A1a') = 0,
    'REGULAR@ChildA1 can NOT write a descendant-office quotation (exact office only)');
  perform pg_temp.assert(pg_temp.try_update_quote('51000000-0000-4000-8000-000000000006','S3 Q A1') = 1,
    'REGULAR writes its exact-office quotation');
  perform pg_temp.assert(pg_temp.try_update_quote('51000000-0000-4000-8000-000000000009','S3 Q A1') = 0,
    'tenant-2 master writes NOTHING in tenant 1');
  raise notice 'S3 quotation-override matrix: 7 non-finance probes passed';
end $$;

-- ─── 4b. finance tier DB-guard (migration 0068; owner directive 2026-07-16 — FLIPS the
-- 2026-07-02 Q1 posture pin for TIER storage: finance tier writes are now blocked in the
-- database itself, not only in the server actions and the UI) ───
create function pg_temp.expect_blocked(p_uid uuid, p_sql text, p_msg text) returns void
language plpgsql as $$
begin
  perform pg_temp.impersonate(p_uid);
  execute 'set local role authenticated';
  begin
    execute p_sql;
    execute 'reset role';
    raise exception 'S3 ASSERT FAILED: % — statement unexpectedly SUCCEEDED', p_msg;
  exception when insufficient_privilege then
    execute 'reset role';  -- 42501 — expected
  end;
end $$;

do $$
declare n int;
begin
  perform pg_temp.expect_blocked('51000000-0000-4000-8000-000000000004',
    $q$update public.quotation set snapshot = jsonb_set(snapshot, '{tiersOrigin}', '"partner"'::jsonb) where title = 'S3 Q A1'$q$,
    'FINANCE own-office tiersOrigin write must be DB-blocked (0068)');
  perform pg_temp.expect_blocked('51000000-0000-4000-8000-000000000004',
    $q$update public.quotation set snapshot = jsonb_set(snapshot, '{tiers,0,pct}', '99'::jsonb) where title = 'S3 Q A1'$q$,
    'FINANCE own-office tiers-array write must be DB-blocked (0068)');
  perform pg_temp.expect_blocked('51000000-0000-4000-8000-000000000004',
    $q$insert into public.quotation (tenant_id, office_id, title, snapshot) values ('51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-0000000000a1','S3 Q FIN','{"stays":[],"tiers":[]}'::jsonb)$q$,
    'FINANCE quotation INSERT (authoring) must be DB-blocked (0068)');
  -- narrowness: non-tier finance writes keep the EXISTING RLS posture (no policy rewrites)
  perform pg_temp.impersonate('51000000-0000-4000-8000-000000000004');
  execute 'set local role authenticated';
  update public.quotation set title = title where title = 'S3 Q A1';
  get diagnostics n = row_count;
  execute 'reset role';
  perform pg_temp.assert(n = 1, 'FINANCE non-snapshot own-office write still passes (guard is tier-narrow)');
  perform pg_temp.impersonate('51000000-0000-4000-8000-000000000004');
  execute 'set local role authenticated';
  update public.quotation set snapshot = jsonb_set(snapshot, '{stays}', '[]'::jsonb) where title = 'S3 Q A1';
  get diagnostics n = row_count;
  execute 'reset role';
  perform pg_temp.assert(n = 1, 'FINANCE snapshot write NOT touching tiers/tiersOrigin still passes (tier-narrow)');
  -- control: the guard targets finance only
  perform pg_temp.impersonate('51000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  insert into public.quotation (tenant_id, office_id, title, snapshot) values
    ('51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-0000000000a1','S3 Q REG','{"stays":[],"tiers":[]}'::jsonb);
  get diagnostics n = row_count;
  execute 'reset role';
  perform pg_temp.assert(n = 1, 'REGULAR own-office quotation INSERT unaffected by the finance guard');
  -- trusted server context (auth.uid() NULL) bypasses the guard by design (migrations/seeds)
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  update public.quotation set snapshot = jsonb_set(snapshot, '{tiersOrigin}', '"global"'::jsonb)
    where title = 'S3 Q A1';
  get diagnostics n = row_count;
  perform pg_temp.assert(n = 1, 'trusted server context (uid NULL) still writes tiers (seeds/migrations path)');
  raise notice 'S3 finance tier DB-guard (0068): 7 probes passed';
end $$;

-- ─── 5. audit trail — ALLOWLIST partner capture (migration 0068): EXACT-KEY contract.
-- Payload may contain ONLY tenant_id + office_id + pax_tiers_origin + pax_tiers_rows
-- (+ pax_tiers_changed in UPDATE after_json); actor/action/table/row_id/reason are
-- audit_log's own columns and must NOT be duplicated inside the JSON. ───
create function pg_temp.audit_keys(p jsonb) returns text language sql as $$
  select coalesce(string_agg(k, ',' order by k), '') from jsonb_object_keys(p) as t(k);
$$;

do $$
declare n0 bigint; n1 bigint; r record;
begin
  -- the audit trigger fired for AUTHENTICATED DML in section 3 (no client EXECUTE needed)
  perform pg_temp.assert(exists (select 1 from public.audit_log
      where table_name = 'partner' and actor = '51000000-0000-4000-8000-000000000001'),
    'audit trigger fires for authenticated DML (actor uid recorded from section-3 writes)');
  -- drop the lingering impersonation GUCs → auth.uid() = NULL = trusted server context
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  -- future-column proof: a brand-new partner column can NEVER enter the payload
  alter table public.partner add column zz_future_secret text default 'S3-FUTURE-SECRET';

  select count(*) into n0 from public.audit_log where table_name = 'partner';
  -- inherit → custom
  update public.partner set default_pax_tiers = '[{"pax":15,"veh":"midi","pct":15,"pp":0}]'::jsonb
    where code = 'S3PA1';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'partner tier-setup change lands in audit_log');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.action = 'UPDATE' and r.row_id = '51aa0000-0000-4000-8000-0000000000a1'::uuid,
    'action + partner row id recorded (audit_log columns, not JSON)');
  -- EXACT key sets (deterministic ordered aggregation — the allowlist contract itself)
  perform pg_temp.assert(
    pg_temp.audit_keys(r.before_json) = 'office_id,pax_tiers_origin,pax_tiers_rows,tenant_id',
    format('before_json keys EXACT allowlist (got: %s)', pg_temp.audit_keys(r.before_json)));
  perform pg_temp.assert(
    pg_temp.audit_keys(r.after_json) = 'office_id,pax_tiers_changed,pax_tiers_origin,pax_tiers_rows,tenant_id',
    format('after_json keys EXACT allowlist + changed flag (got: %s)', pg_temp.audit_keys(r.after_json)));
  perform pg_temp.assert(r.after_json ->> 'office_id' = '510f0000-0000-4000-8000-0000000000a1'
                     and r.after_json ->> 'tenant_id' = '51a00000-0000-4000-8000-0000000000f1',
    'office + tenant recorded');
  perform pg_temp.assert(r.before_json ->> 'pax_tiers_origin' = 'inherit'
                     and r.after_json ->> 'pax_tiers_origin' = 'custom'
                     and (r.before_json ->> 'pax_tiers_rows')::int = 0
                     and (r.after_json ->> 'pax_tiers_rows')::int = 1
                     and (r.after_json ->> 'pax_tiers_changed')::boolean = true,
    'origin transition inherit→custom + row count 0→1 + changed flag');
  -- no tier JSON / commercial values / free-text / future-column values in EITHER payload
  perform pg_temp.assert(position('"pct"' in r.after_json::text || r.before_json::text) = 0
                     and position('"pp"' in r.after_json::text || r.before_json::text) = 0
                     and position('S3-FUTURE-SECRET' in r.after_json::text || r.before_json::text) = 0
                     and position('Partner A1' in r.after_json::text || r.before_json::text) = 0,
    'no markup/PP values, no partner name, no future-column value in payloads');

  -- custom → custom with the SAME row count still produces a flagged audit action
  update public.partner set default_pax_tiers = '[{"pax":20,"veh":"midi","pct":14,"pp":0}]'::jsonb
    where code = 'S3PA1';
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.action = 'UPDATE'
                     and (r.after_json ->> 'pax_tiers_rows')::int = 1
                     and (r.after_json ->> 'pax_tiers_changed')::boolean = true
                     and pg_temp.audit_keys(r.after_json) = 'office_id,pax_tiers_changed,pax_tiers_origin,pax_tiers_rows,tenant_id',
    'custom→custom same-count replacement audited + flagged (allowlist hides values, never actions)');

  -- custom → inherit
  update public.partner set default_pax_tiers = null where code = 'S3PA1';
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.after_json ->> 'pax_tiers_origin' = 'inherit'
                     and (r.after_json ->> 'pax_tiers_rows')::int = 0
                     and (r.after_json ->> 'pax_tiers_changed')::boolean = true,
    'custom→inherit transition recorded');

  -- INSERT now yields exactly ONE S1 lifecycle row (0069 supersedes the S3 INSERT row;
  -- tier origin/count keys preserved + audit_event discriminator; name/contacts never stored)
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  insert into public.partner (tenant_id, office_id, code, name, country_code)
    values ('51a00000-0000-4000-8000-0000000000f1','510f0000-0000-4000-8000-0000000000a1','S3PX3','Audit insert probe','AZ');
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'partner INSERT creates exactly ONE lifecycle audit row (0069, no S3 duplicate)');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.action = 'INSERT' and r.before_json is null
                     and pg_temp.audit_keys(r.after_json) = 'audit_event,office_id,pax_tiers_origin,pax_tiers_rows,tenant_id'
                     and r.after_json ->> 'audit_event' = 'partner_created'
                     and position('Audit insert probe' in r.after_json::text) = 0,
    'INSERT lifecycle keys EXACT allowlist + partner_created event');
  raise notice 'S3 audit ALLOWLIST exact-key contract (0068 tiers + 0069 lifecycle): passed';
end $$;

-- ─── 6. EXECUTE-privilege hardening (0067/0068 functions are trigger-/internal-only).
-- Trigger execution needs no client EXECUTE (checked once at CREATE TRIGGER time): sections
-- 3/4b raised the guard errors FROM INSIDE the triggers under `set local role authenticated`,
-- and section 5 proved the audit trigger fires for authenticated DML. This section pins the
-- DIRECT-call denial. ───
do $$
begin
  -- anon+authenticated=false covers PUBLIC too (a PUBLIC grant would surface through members)
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.partner_pax_tiers_guard()', 'execute')
    and not has_function_privilege('authenticated', 'private.partner_pax_tiers_guard()', 'execute'),
    'partner_pax_tiers_guard: trigger-only (no direct EXECUTE)');
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.quotation_tiers_guard()', 'execute')
    and not has_function_privilege('authenticated', 'private.quotation_tiers_guard()', 'execute'),
    'quotation_tiers_guard: trigger-only (no direct EXECUTE)');
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.partner_audit_capture()', 'execute')
    and not has_function_privilege('authenticated', 'private.partner_audit_capture()', 'execute'),
    'partner_audit_capture: trigger-only (no direct EXECUTE)');
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.partner_audit_redact(jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'private.partner_audit_redact(jsonb)', 'execute'),
    'partner_audit_redact: internal-only (no direct EXECUTE)');
  raise notice 'S3 privilege flags: 0067/0068 functions locked';
end $$;

do $$
begin
  perform pg_temp.impersonate('51000000-0000-4000-8000-000000000006');  -- regular@A1
  execute 'set local role authenticated';
  begin
    execute $q$select private.partner_audit_redact('{}'::jsonb)$q$;
    execute 'reset role';
    raise exception 'S3 ASSERT FAILED: direct partner_audit_redact call unexpectedly SUCCEEDED';
  exception when insufficient_privilege then
    execute 'reset role';  -- 42501 — expected
  end;
  raise notice 'S3 direct-execution denial: internal helper not callable by authenticated';
end $$;

rollback;
\echo S3 PAX-TIER MATRIX: ALL ASSERTIONS PASSED (transaction rolled back; database unchanged)
