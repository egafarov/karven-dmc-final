-- S1 State A matrix — controlled Partner geography (0069; FINAL discovery architecture).
-- Proves on a FRESH full chain through 0071 (adds the 0071 advisor hardening below): reference-seed integrity & deterministic
-- mapping rules, the DB Country transition guard (incl. grandfather escape), tenant-bound
-- City integrity, the RPC-only city-request lifecycle with the full role matrix, the
-- independently safe Partner audit matrix (lifecycle/geography/languages + narrowed S3),
-- and least-privilege ACLs. ONE transaction, plpgsql exception blocks act as savepoints
-- around every expected failure, final ROLLBACK — the database is left untouched.
begin;

-- 0. ENVIRONMENT BASELINE GATE (same contract as the F1 suite gate; see the S1 review
-- package ACL investigation). Without it, this suite's direct-write denial probes could
-- pass for the wrong reason (missing grants instead of RLS/policy design).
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
    raise exception 'S1 0. ENVIRONMENT BASELINE MISMATCH: local stack does not reproduce the deploy-target ACL model (or a chain narrowing regressed)';
  end if;
  raise notice 'S1 0. environment baseline: deploy-target ACL model + chain narrowings verified';
end $$;

create function pg_temp.assert(p bool, msg text) returns void language plpgsql as $$
begin if p is distinct from true then raise exception 'S1 ASSERT FAILED: %', msg; end if; end $$;

create function pg_temp.impersonate(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

create function pg_temp.clear_auth() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- deterministic ordered key list — the allowlist contract itself (s3 matrix pattern)
create function pg_temp.audit_keys(j jsonb) returns text language sql as $$
  select coalesce(string_agg(k, ',' order by k), '') from jsonb_object_keys(coalesce(j, '{}'::jsonb)) as t(k);
$$;

create function pg_temp.expect_err(p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    raise exception 'S1 ASSERT FAILED (no error): %', p_msg;
  exception when others then
    if sqlstate = p_state then return; end if;
    if sqlerrm like 'S1 ASSERT FAILED%' then raise; end if;
    raise exception 'S1 ASSERT FAILED (state % <> %): % [%]', sqlstate, p_state, p_msg, sqlerrm;
  end;
end $$;

-- ─── fixtures: tenant/office tree + all six roles + partners (prefix 61) ───
insert into public.tenant (id, name) values
  ('61a00000-0000-4000-8000-0000000000f1','S1 T1'), ('61a00000-0000-4000-8000-0000000000f2','S1 T2');
insert into public.office (id, tenant_id, code, name, parent_office_id) values
  ('610f0000-0000-4000-8000-0000000000aa','61a00000-0000-4000-8000-0000000000f1','S1AA','Root A',   null),
  ('610f0000-0000-4000-8000-0000000000a1','61a00000-0000-4000-8000-0000000000f1','S1A1','Child A1', '610f0000-0000-4000-8000-0000000000aa'),
  ('610f0000-0000-4000-8000-00000000a1a0','61a00000-0000-4000-8000-0000000000f1','S1AG','Grand A1a','610f0000-0000-4000-8000-0000000000a1'),
  ('610f0000-0000-4000-8000-0000000000cc','61a00000-0000-4000-8000-0000000000f2','S1CC','Root C',   null);
insert into auth.users (id, email) values
  ('61000000-0000-4000-8000-000000000001','s1-admin@test.local'),
  ('61000000-0000-4000-8000-000000000002','s1-master-root@test.local'),
  ('61000000-0000-4000-8000-000000000003','s1-master-a1@test.local'),
  ('61000000-0000-4000-8000-000000000004','s1-finance@test.local'),
  ('61000000-0000-4000-8000-000000000005','s1-supervisor@test.local'),
  ('61000000-0000-4000-8000-000000000006','s1-regular@test.local'),
  ('61000000-0000-4000-8000-000000000009','s1-master-t2@test.local');
update public.profile set tenant_id='61a00000-0000-4000-8000-0000000000f1', role='admin',      office_id=null                                   where id='61000000-0000-4000-8000-000000000001';
update public.profile set tenant_id='61a00000-0000-4000-8000-0000000000f1', role='master',     office_id='610f0000-0000-4000-8000-0000000000aa' where id='61000000-0000-4000-8000-000000000002';
update public.profile set tenant_id='61a00000-0000-4000-8000-0000000000f1', role='master',     office_id='610f0000-0000-4000-8000-0000000000a1' where id='61000000-0000-4000-8000-000000000003';
update public.profile set tenant_id='61a00000-0000-4000-8000-0000000000f1', role='finance',    office_id='610f0000-0000-4000-8000-0000000000a1' where id='61000000-0000-4000-8000-000000000004';
update public.profile set tenant_id='61a00000-0000-4000-8000-0000000000f1', role='supervisor', office_id='610f0000-0000-4000-8000-0000000000a1' where id='61000000-0000-4000-8000-000000000005';
update public.profile set tenant_id='61a00000-0000-4000-8000-0000000000f1', role='regular',    office_id='610f0000-0000-4000-8000-0000000000a1' where id='61000000-0000-4000-8000-000000000006';
update public.profile set tenant_id='61a00000-0000-4000-8000-0000000000f2', role='master',     office_id='610f0000-0000-4000-8000-0000000000cc' where id='61000000-0000-4000-8000-000000000009';

insert into public.partner (id, tenant_id, office_id, code, name, country_code) values
  ('61aa0000-0000-4000-8000-0000000000b1','61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000a1','S1P1','Geo Partner A1','AZ'),
  ('61aa0000-0000-4000-8000-0000000000b2','61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000aa','S1P2','Root Partner','AZ'),
  ('61aa0000-0000-4000-8000-0000000000b3','61a00000-0000-4000-8000-0000000000f2','610f0000-0000-4000-8000-0000000000cc','S1P3','T2 Partner','GE'),
  ('61aa0000-0000-4000-8000-0000000000b4','61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000a1','S1P4','GE Partner A1','GE');

-- grandfathered legacy row: the ONLY legitimate source of country_code=NULL is a pre-0069
-- row surviving the migration backfill; the guard is created AFTER that backfill, so we
-- simulate the identical temporal window by toggling the trigger (rolled back with the tx).
alter table public.partner disable trigger partner_geography_guard;
insert into public.partner (id, tenant_id, office_id, code, name) values
  ('61aa0000-0000-4000-8000-0000000000b0','61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000a1','S1P0','Legacy NoCountry');
alter table public.partner enable trigger partner_geography_guard;

-- ─── 1. reference seeds: counts, uniqueness, deterministic mapping rules ───
do $$
declare v int;
begin
  select count(*) into v from public.country;  perform pg_temp.assert(v = 250, 'country seed = 250 (world-countries@5.1.0 full ISO 3166-1)');
  select count(*) into v from public.language; perform pg_temp.assert(v = 183, 'language seed = 183 (iso-639-1@3.1.6 full ISO 639-1)');
  select count(*) into v from (select a.alias from public.country c cross join lateral unnest(c.aliases) a(alias)
    group by a.alias having count(distinct c.code) > 1) d;
  perform pg_temp.assert(v = 0, 'country aliases globally unique (deterministic backfill guarantee)');
  select count(*) into v from (select a.alias from public.language l cross join lateral unnest(l.aliases) a(alias)
    group by a.alias having count(distinct l.code) > 1) d;
  perform pg_temp.assert(v = 0, 'language aliases globally unique');
  -- the EXACT deterministic mapping expressions the 0069 backfill used (real staging values)
  perform pg_temp.assert((select count(*) from public.country where private.geo_normalize('HONGKONG') = any(aliases)) = 1, 'HONGKONG maps to exactly one country');
  perform pg_temp.assert((select code from public.country where private.geo_normalize('HONGKONG') = any(aliases)) = 'HK', 'HONGKONG -> HK');
  perform pg_temp.assert((select code from public.language where private.geo_normalize('ENGLISH') = any(aliases)) = 'en', 'ENGLISH -> en');
  perform pg_temp.assert((select count(*) from public.country where private.geo_normalize('XYZLANDIA') = any(aliases)) = 0, 'unknown value maps to NOTHING (no fuzzy, no Other)');
  perform pg_temp.assert((select count(*) from public.country where code in ('AZ','GE','HK','TR','RU','CN','TH')) = 7, 'core countries present');
  perform pg_temp.assert((select count(*) from public.language where code in ('en','ru','tr','az','zh','th')) = 6, 'core languages present');
  raise notice 'S1 1. reference seeds: passed';
end $$;

-- ─── 2. source market & legacy text columns are GONE; evidence table in place ───
do $$
begin
  perform pg_temp.assert((select count(*) from information_schema.columns
    where table_schema='public' and table_name='partner'
      and column_name in ('source_markets','country','languages')) = 0,
    'partner.source_markets/country/languages columns dropped (0069)');
  perform pg_temp.assert((select count(*) from information_schema.columns
    where table_schema='public' and table_name='partner' and column_name in ('country_code','city_id')) = 2,
    'partner.country_code + city_id present');
  perform pg_temp.assert(to_regclass('public.partner_migration_review') is not null, 'evidence table exists');
  perform pg_temp.assert((select count(*) from information_schema.columns
    where table_schema='public' and table_name='partner' and column_name like '%region%') = 0,
    'no Region replacement column (LEG-001)');
  raise notice 'S1 2. legacy column removal/evidence: passed';
end $$;

-- ─── 3. DB Country transition guard — full FINAL §2 matrix (owner/trusted context:
-- the guard has NO uid escape, so these rejections hold for trusted writers too) ───
do $$
begin
  -- new row: Country null (city null) → rejected, even in trusted/owner context
  perform pg_temp.expect_err(
    $q$insert into public.partner (tenant_id, office_id, code, name)
       values ('61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000a1','S1PX1','No Country')$q$,
    '23514', 'trusted INSERT without Country rejected (PARTNER_COUNTRY_REQUIRED)');
  -- new row: Country null + City set → rejected
  perform pg_temp.expect_err(
    $q$insert into public.partner (tenant_id, office_id, code, name, city_id)
       values ('61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000a1','S1PX2','City NoCountry','61aa0000-0000-4000-8000-00000000c0de')$q$,
    '23514', 'INSERT City without Country rejected');
  -- grandfather: unrelated update allowed (geo tuple untouched)
  update public.partner set notes = 'legacy touch ok' where code = 'S1P0';
  perform pg_temp.assert((select notes from public.partner where code='S1P0') = 'legacy touch ok',
    'grandfathered null-Country row: unrelated update allowed');
  -- grandfather: byte-equivalent echo in SET list allowed
  update public.partner set country_code = null, city_id = null, notes = 'echo ok' where code = 'S1P0';
  perform pg_temp.assert((select notes from public.partner where code='S1P0') = 'echo ok',
    'grandfathered row: byte-equivalent geography echo allowed');
  -- grandfather: geography touch must become canonical (city w/o country rejected)
  perform pg_temp.expect_err(
    $q$update public.partner set city_id = '61aa0000-0000-4000-8000-00000000c0de' where code = 'S1P0'$q$,
    '23514', 'legacy row: set City while Country stays null rejected');
  -- grandfather → canonical: set valid Country allowed; then clearing is rejected forever
  update public.partner set country_code = 'AZ' where code = 'S1P0';
  perform pg_temp.assert((select country_code from public.partner where code='S1P0') = 'AZ',
    'legacy row: set valid Country -> canonical');
  perform pg_temp.expect_err(
    $q$update public.partner set country_code = null where code = 'S1P0'$q$,
    '23514', 'canonical row: clearing Country rejected (no path back to NULL)');
  raise notice 'S1 3. geography guard transitions: passed';
end $$;

-- ─── 4. RPC-only city lifecycle: direct writes denied; request/approve/reject matrix ───
do $$
declare r jsonb; v_req uuid; v_req2 uuid; v_city uuid; v_cnt int; v_p1_city uuid;
begin
  -- 4a. direct table writes under authenticated: INSERT erred (no policy), UPDATE/DELETE 0 rows
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  begin
    insert into public.city_request (tenant_id, office_id, country_code, requested_name, requested_by)
    values ('61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000a1','AZ','Spoofed','61000000-0000-4000-8000-000000000006');
    execute 'reset role';
    raise exception 'S1 ASSERT FAILED: direct city_request INSERT was not denied';
  exception when insufficient_privilege then execute 'reset role';
  end;
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  begin
    insert into public.city (tenant_id, country_code, name)
    values ('61a00000-0000-4000-8000-0000000000f1','AZ','Spoofed City');
    execute 'reset role';
    raise exception 'S1 ASSERT FAILED: direct city INSERT was not denied';
  exception when insufficient_privilege then execute 'reset role';
  end;

  -- 4b. request_city happy path (regular @ own-office partner S1P1/AZ)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Sheki') into r;
  execute 'reset role';
  perform pg_temp.assert(r->>'kind' = 'requested', 'request_city -> requested');
  v_req := (r->>'request_id')::uuid;
  perform pg_temp.assert((select status from public.city_request where id = v_req) = 'pending', 'request row pending');
  perform pg_temp.assert((select office_id from public.city_request where id = v_req) = '610f0000-0000-4000-8000-0000000000a1',
    'office anchored from the PARTNER row (not client input)');

  -- duplicate pending → already_pending (no second row)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ',' sheki ') into r;
  execute 'reset role';
  perform pg_temp.assert(r->>'kind' = 'already_pending' and (r->>'request_id')::uuid = v_req,
    'normalized duplicate pending -> already_pending, same row');
  select count(*) into v_cnt from public.city_request where requested_name_normalized = 'SHEKI';
  perform pg_temp.assert(v_cnt = 1, 'no duplicate pending rows');

  -- 4c. strict Country rules
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  perform pg_temp.expect_err(
    $q$select public.request_city('61aa0000-0000-4000-8000-0000000000b1','GE','Tbilisi')$q$,
    '23514', 'country mismatch rejected (CITY_REQUEST_COUNTRY_MISMATCH)');
  perform pg_temp.expect_err(
    $q$select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','   !!!   ')$q$,
    '23514', 'blank/unnormalizable name rejected');
  execute 'reset role';
  raise notice 'S1 4a-4c. RPC-only lifecycle basics: passed';
end $$;

do $$
declare r jsonb; v_req uuid; v_reqp2 uuid; v_reqrej uuid; v_city_az uuid; v_city_ge uuid; v_city_t2 uuid;
begin
  -- 4d. access rules: inaccessible partner / cross-tenant / NULL uid / null-Country partner
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006'); -- regular@A1
  execute 'set local role authenticated';
  perform pg_temp.expect_err(
    $q$select public.request_city('61aa0000-0000-4000-8000-0000000000b2','AZ','Baku')$q$,
    '42501', 'regular cannot anchor a request on an out-of-office partner');
  perform pg_temp.expect_err(
    $q$select public.request_city('61aa0000-0000-4000-8000-0000000000b3','GE','Batumi')$q$,
    'P0002', 'cross-tenant partner reads as NOT_FOUND');
  execute 'reset role';
  perform pg_temp.clear_auth();
  perform pg_temp.expect_err(
    $q$select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Ganja')$q$,
    '42501', 'NULL uid (no actor) cannot request');
  -- null-Country partner: temporarily grandfather S1P4 back? NO — use a fresh legacy-style row
  alter table public.partner disable trigger partner_geography_guard;
  update public.partner set country_code = null where code = 'S1P4';
  alter table public.partner enable trigger partner_geography_guard;
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  perform pg_temp.expect_err(
    $q$select public.request_city('61aa0000-0000-4000-8000-0000000000b4','GE','Tbilisi')$q$,
    '23514', 'null Partner Country rejected (PARTNER_COUNTRY_REQUIRED) — RPC never establishes Country');
  execute 'reset role';
  update public.partner set country_code = 'GE' where code = 'S1P4';  -- restore canonical

  -- 4e. approval role matrix on the pending 'Sheki' request (office = Child A1)
  select id into v_req from public.city_request where requested_name_normalized = 'SHEKI' and status = 'pending';
  -- finance / supervisor / regular / out-of-tree master(GrandA1a has no masters; use T2) blocked
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000004');
  execute 'set local role authenticated';
  perform pg_temp.expect_err(format($q$select public.approve_city_request('%s')$q$, v_req), '42501', 'finance cannot approve');
  execute 'reset role';
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000005');
  execute 'set local role authenticated';
  perform pg_temp.expect_err(format($q$select public.approve_city_request('%s')$q$, v_req), '42501', 'supervisor cannot approve');
  execute 'reset role';
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  perform pg_temp.expect_err(format($q$select public.approve_city_request('%s')$q$, v_req), '42501', 'regular cannot approve');
  execute 'reset role';
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000009'); -- T2 master
  execute 'set local role authenticated';
  perform pg_temp.expect_err(format($q$select public.approve_city_request('%s')$q$, v_req), 'P0002', 'cross-tenant approval reads as NOT_FOUND');
  execute 'reset role';

  -- Master out-of-tree: request anchored at ROOT office partner (S1P2) cannot be approved
  -- by master@ChildA1 (parent is NOT inside the child's subtree)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001'); -- admin requests for S1P2
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b2','AZ','Baku') into r;
  execute 'reset role';
  v_reqp2 := (r->>'request_id')::uuid;
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000003'); -- master@ChildA1
  execute 'set local role authenticated';
  perform pg_temp.expect_err(format($q$select public.approve_city_request('%s')$q$, v_reqp2), '42501', 'master OUT of tree cannot approve');
  -- master in-tree approves the Child A1 request
  select public.approve_city_request(v_req) into v_city_az;
  execute 'reset role';
  perform pg_temp.assert((select status from public.city_request where id = v_req) = 'approved', 'master in-tree approval works');
  perform pg_temp.assert((select country_code from public.city where id = v_city_az) = 'AZ', 'approved city under the REQUEST country');
  perform pg_temp.assert((select city_id from public.partner where code = 'S1P1') is null, 'approval does NOT silently assign partner.city_id');
  -- admin approves tenant-globally (root-office request)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  select public.approve_city_request(v_reqp2) into v_city_t2;  -- reuse var for Baku id
  perform pg_temp.expect_err(format($q$select public.approve_city_request('%s')$q$, v_req), '23514', 're-approving a reviewed request rejected (NOT_PENDING)');
  execute 'reset role';

  -- 4f. rejection REQUIRES a meaningful trimmed 1..300 reason (owner contract; no
  -- silent truncation). Every invalid attempt must leave the request COMPLETELY
  -- untouched (status/reviewer/reviewed_at) and add ZERO rejection audit rows.
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Lankaran') into r;
  execute 'reset role';
  v_reqrej := (r->>'request_id')::uuid;
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  perform pg_temp.expect_err(format($q$select public.reject_city_request('%s', null)$q$, v_reqrej),
    '23514', 'NULL reason rejected (CITY_REJECTION_REASON_REQUIRED)');
  perform pg_temp.expect_err(format($q$select public.reject_city_request('%s', '')$q$, v_reqrej),
    '23514', 'empty reason rejected');
  perform pg_temp.expect_err(format($q$select public.reject_city_request('%s', '   ')$q$, v_reqrej),
    '23514', 'whitespace-only reason rejected');
  perform pg_temp.expect_err(format($q$select public.reject_city_request('%s', repeat('x', 301))$q$, v_reqrej),
    '23514', '301-char reason rejected (CITY_REJECTION_REASON_TOO_LONG), never truncated');
  execute 'reset role';
  perform pg_temp.assert((select status from public.city_request where id = v_reqrej) = 'pending'
                     and (select reviewed_by from public.city_request where id = v_reqrej) is null
                     and (select reviewed_at from public.city_request where id = v_reqrej) is null,
    'failed rejections leave status/reviewer/reviewed_at untouched');
  perform pg_temp.assert((select count(*) from public.audit_log
                           where table_name = 'city_request' and row_id = v_reqrej
                             and after_json->>'audit_event' = 'city_request_rejected') = 0,
    'failed rejections produce ZERO rejection audit rows');
  -- boundary acceptance: exactly 300 chars is legal; reason is stored TRIMMED
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  perform public.reject_city_request(v_reqrej, '  ' || repeat('x', 298) || 'y ');
  execute 'reset role';
  perform pg_temp.assert((select status from public.city_request where id = v_reqrej) = 'rejected', 'rejection sets status');
  perform pg_temp.assert((select rejection_reason from public.city_request where id = v_reqrej) = repeat('x', 298) || 'y'
                     and length((select rejection_reason from public.city_request where id = v_reqrej)) = 299,
    'reason stored trimmed at its exact submitted length');
  -- 1-char reason accepted on a fresh request; 300-char boundary accepted
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Astara') into r;
  execute 'reset role';
  v_reqrej := (r->>'request_id')::uuid;
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  perform public.reject_city_request(v_reqrej, 'n');
  execute 'reset role';
  perform pg_temp.assert((select rejection_reason from public.city_request where id = v_reqrej) = 'n',
    '1-char reason accepted');
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Gabala') into r;
  execute 'reset role';
  v_reqrej := (r->>'request_id')::uuid;
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  perform public.reject_city_request(v_reqrej, repeat('y', 300));
  execute 'reset role';
  perform pg_temp.assert(length((select rejection_reason from public.city_request where id = v_reqrej)) = 300,
    '300-char reason accepted verbatim');
  -- durable shape CHECKs protect INTERNAL writers too (as postgres, no RPC):
  perform pg_temp.expect_err(format($q$update public.city_request set rejection_reason=null where id='%s'$q$, v_reqrej),
    '23514', 'internal rejected row cannot drop its reason (CHECK)');
  perform pg_temp.expect_err(format($q$update public.city_request set rejection_reason='  padded  ' where id='%s'$q$, v_reqrej),
    '23514', 'untrimmed stored reason rejected by CHECK');
  -- pending/approved rows can NEVER carry a rejection reason (internal writes included)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Zaqatala') into r;
  execute 'reset role';
  perform pg_temp.expect_err(format($q$update public.city_request set rejection_reason='x' where id='%s'$q$, (r->>'request_id')::uuid),
    '23514', 'pending row cannot carry a rejection reason (CHECK)');
  perform pg_temp.expect_err(format($q$update public.city_request set rejection_reason='x' where id='%s'$q$, v_req),
    '23514', 'approved row cannot carry a rejection reason (CHECK)');

  -- 4g. exists-kind: requesting an already-approved canonical city
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','SHEKI!') into r;
  execute 'reset role';
  perform pg_temp.assert(r->>'kind' = 'exists' and (r->>'city_id')::uuid = v_city_az, 'canonical city -> exists kind');

  raise notice 'S1 4d-4g. request/approval matrix: passed';
end $$;

-- ─── 4h. composite City integrity + confirmed Country change on the partner row ───
do $$
declare v_city_az uuid; v_city_ge uuid; v_city_t2 uuid; r jsonb;
begin
  select id into v_city_az from public.city where name_normalized = 'SHEKI';
  -- build a GE city (S1P4) and a T2 city (S1P3) through the governed flow
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b4','GE','Tbilisi') into r;
  execute 'reset role';
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  select public.approve_city_request((r->>'request_id')::uuid) into v_city_ge;
  execute 'reset role';
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000009'); -- T2 master, own partner
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b3','GE','Batumi') into r;
  select public.approve_city_request((r->>'request_id')::uuid) into v_city_t2;
  execute 'reset role';

  -- valid same-country assignment works
  update public.partner set city_id = v_city_az where code = 'S1P1';
  perform pg_temp.assert((select city_id from public.partner where code='S1P1') = v_city_az, 'AZ partner takes AZ city');
  -- cross-country city rejected by the tenant-bound composite FK
  perform pg_temp.expect_err(
    format($q$update public.partner set city_id = '%s' where code = 'S1P1'$q$, v_city_ge),
    '23503', 'city of another COUNTRY rejected (composite FK)');
  -- cross-tenant city rejected (same GE country, other tenant)
  perform pg_temp.expect_err(
    format($q$update public.partner set city_id = '%s' where code = 'S1P4'$q$, v_city_t2),
    '23503', 'city of another TENANT rejected (tenant-bound composite FK)');
  -- Country change keeping the stale City rejected; confirmed change + clear allowed
  perform pg_temp.expect_err(
    $q$update public.partner set country_code = 'GE' where code = 'S1P1'$q$,
    '23503', 'Country change with stale City rejected (FK pair)');
  update public.partner set country_code = 'GE', city_id = null where code = 'S1P1';
  perform pg_temp.assert((select country_code from public.partner where code='S1P1') = 'GE', 'confirmed change + explicit City clear allowed');
  update public.partner set country_code = 'AZ', city_id = v_city_az where code = 'S1P1';  -- restore for later sections
  raise notice 'S1 4h. composite integrity + confirmed change: passed';
end $$;

-- ─── 4i. THE shared normalization algorithm: SQL == committed TypeScript vectors ───
-- These literals mirror src/lib/geo/normalize.test.ts EXACTLY (cross-vector contract:
-- explicit transliteration map + NFKD + strip combining marks + upper + [A-Z0-9]).
do $$
declare v_fail int;
begin
  select count(*) filter (where private.geo_normalize(v.i) is distinct from v.e) into v_fail
  from (values
    ('São Paulo','SAOPAULO'), ('Sao Paulo','SAOPAULO'),
    ('München','MUNCHEN'),    ('Munchen','MUNCHEN'),
    ('İzmir','IZMIR'),        ('Izmir','IZMIR'),
    ('Réunion','REUNION'),    ('Reunion','REUNION'),
    ('Bakı','BAKI'),          ('Baki','BAKI'),
    ('Azərbaycan','AZERBAYCAN'),
    ('Tbilisi','TBILISI'),
    ('Hong Kong','HONGKONG'), ('HONGKONG','HONGKONG'),
    ('O''Hare','OHARE'),      ('Saint-Denis','SAINTDENIS'),
    ('  double   space  ','DOUBLESPACE'),
    ('Åland','ALAND'),        ('Curaçao','CURACAO'),
    ('Þórshöfn','THORSHOFN'), ('Łódź','LODZ'),
    ('ﬁne','FINE'),
    ('Баку',''), ('',''), (null,'')
  ) as v(i, e);
  perform pg_temp.assert(v_fail = 0, format('normalization cross-vectors: %s mismatches vs TS expectations', v_fail));
  -- idempotence on the SQL side
  perform pg_temp.assert(private.geo_normalize(private.geo_normalize('São Paulo')) = 'SAOPAULO', 'SQL normalization is idempotent');
  raise notice 'S1 4i. SQL/TS normalization cross-vectors: passed';
end $$;

-- ─── 4j. diacritic spellings can NEVER create duplicate canonical Cities ───
do $$
declare r jsonb; v_req uuid; v_sp uuid; n0 bigint;
begin
  -- approve 'São Paulo' through the governed flow (S1P1 partner is under AZ after 4h)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','São Paulo') into r;
  execute 'reset role';
  v_req := (r->>'request_id')::uuid;
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  select public.approve_city_request(v_req) into v_sp;
  execute 'reset role';
  perform pg_temp.assert((select name_normalized from public.city where id = v_sp) = 'SAOPAULO',
    'canonical São Paulo stored with NFKD-folded normalized name');
  -- requesting the ASCII spelling of an approved diacritic city -> EXISTS (no second canonical row)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Sao Paulo') into r;
  perform pg_temp.assert(r->>'kind' = 'exists' and (r->>'city_id')::uuid = v_sp,
    'ASCII spelling of an approved diacritic City -> exists, never a duplicate');
  -- reverse order: a PENDING diacritic request folds against the ASCII variant too
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Sumqayit') into r;
  perform pg_temp.assert(r->>'kind' = 'requested', 'fresh ASCII request pending');
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Sumqayıt') into r;
  perform pg_temp.assert(r->>'kind' = 'already_pending', 'diacritic spelling of a pending request -> already_pending');
  execute 'reset role';
  -- uniqueness holds even for INTERNAL writers (unique (tenant, country, normalized))
  perform pg_temp.expect_err(format($q$insert into public.city (tenant_id, country_code, name)
      values ('%s', 'AZ', 'SÃO PAULO')$q$, (select tenant_id from public.city where id = v_sp)),
    '23505', 'internal duplicate normalized City rejected by the unique index');
  -- the SAME normalized name in a DIFFERENT Country of the same tenant stays allowed
  insert into public.city (tenant_id, country_code, name)
  values ((select tenant_id from public.city where id = v_sp), 'GE', 'Sao Paulo');
  -- and in a DIFFERENT tenant under the same Country as well
  select count(*) into n0 from public.tenant where id <> (select tenant_id from public.city where id = v_sp);
  if n0 > 0 then
    insert into public.city (tenant_id, country_code, name)
    values ((select id from public.tenant where id <> (select tenant_id from public.city where id = v_sp) limit 1), 'AZ', 'São Paulo');
  end if;
  raise notice 'S1 4j. diacritic duplicate-City prevention: passed';
end $$;

-- ─── 5. set_partner_languages — controlled set, posture mirror, exactly one audit event ───
do $$
declare r record; n0 bigint; n1 bigint;
begin
  -- direct junction writes are impossible for clients (no write policies)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  begin
    insert into public.partner_language (tenant_id, partner_id, language_code)
    values ('61a00000-0000-4000-8000-0000000000f1','61aa0000-0000-4000-8000-0000000000b1','en');
    execute 'reset role';
    raise exception 'S1 ASSERT FAILED: direct partner_language INSERT was not denied';
  exception when insufficient_privilege then execute 'reset role';
  end;

  -- regular replaces languages on an OWN-OFFICE partner (0010 posture mirror), duplicates deduped
  select count(*) into n0 from public.audit_log where table_name = 'partner_language';
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  perform public.set_partner_languages('61aa0000-0000-4000-8000-0000000000b1', array['ru','en','EN '::text,'en']);
  execute 'reset role';
  perform pg_temp.assert((select array_agg(language_code order by language_code) from public.partner_language
    where partner_id = '61aa0000-0000-4000-8000-0000000000b1') = array['en','ru'],
    'languages replaced as a deduped controlled set');
  select count(*) into n1 from public.audit_log where table_name = 'partner_language';
  perform pg_temp.assert(n1 = n0 + 1, 'exactly ONE languages audit event');
  select * into r from public.audit_log where table_name = 'partner_language' order by id desc limit 1;
  perform pg_temp.assert(r.before_json is null
    and pg_temp.audit_keys(r.after_json) = 'audit_event,new_language_codes,office_id,old_language_codes,tenant_id'
    and r.after_json ->> 'audit_event' = 'partner_languages_changed'
    and r.after_json -> 'new_language_codes' = '["en","ru"]'::jsonb
    and r.after_json -> 'old_language_codes' = '[]'::jsonb,
    'languages payload EXACT allowlist with sorted old/new arrays');

  -- no-op replacement writes nothing
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  perform public.set_partner_languages('61aa0000-0000-4000-8000-0000000000b1', array['en','ru']);
  execute 'reset role';
  select count(*) into n0 from public.audit_log where table_name = 'partner_language';
  perform pg_temp.assert(n0 = n1, 'no-op language replacement: no writes, no audit noise');

  -- unknown code rejected loudly; out-of-office regular blocked; NULL uid blocked
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  perform pg_temp.expect_err(
    $q$select public.set_partner_languages('61aa0000-0000-4000-8000-0000000000b1', array['en','xx'])$q$,
    '23514', 'unknown language code rejected (UNKNOWN_LANGUAGE_CODE)');
  perform pg_temp.expect_err(
    $q$select public.set_partner_languages('61aa0000-0000-4000-8000-0000000000b2', array['en'])$q$,
    '42501', 'regular cannot edit an out-of-office partner''s languages');
  execute 'reset role';
  perform pg_temp.clear_auth();
  perform pg_temp.expect_err(
    $q$select public.set_partner_languages('61aa0000-0000-4000-8000-0000000000b1', array['en'])$q$,
    '42501', 'NULL uid cannot replace languages');
  raise notice 'S1 5. languages RPC: passed';
end $$;

-- ─── 6. independently safe Partner audit matrix (FINAL §3 — State A form) ───
do $$
declare n0 bigint; n1 bigint; r record; v_city uuid;
begin
  select id into v_city from public.city where name_normalized = 'SHEKI';
  -- future-column probe: a brand-new column can never leak into any S1/S3 payload
  alter table public.partner add column zz_s1_secret text default 'S1-FUTURE-SECRET';

  -- INSERT → exactly 1 lifecycle row
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  insert into public.partner (id, tenant_id, office_id, code, name, country_code) values
    ('61aa0000-0000-4000-8000-0000000000b5','61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000a1','S1P5','Audit Probe','AZ');
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'INSERT -> exactly one lifecycle row');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.action = 'INSERT' and r.before_json is null
    and pg_temp.audit_keys(r.after_json) = 'audit_event,office_id,pax_tiers_origin,pax_tiers_rows,tenant_id'
    and r.after_json ->> 'audit_event' = 'partner_created'
    and r.after_json ->> 'pax_tiers_origin' = 'inherit'
    and position('S1-FUTURE-SECRET' in r.after_json::text) = 0
    and position('Audit Probe' in r.after_json::text) = 0,
    'partner_created payload EXACT allowlist (tier origin/rows preserved, no leakage)');

  -- geography-only UPDATE → exactly 1 S1 row, NO S3 row
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner set country_code = 'GE', city_id = null where code = 'S1P5';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'geography-only update -> exactly one row (no misleading S3 row)');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.action = 'UPDATE' and r.before_json is null
    and pg_temp.audit_keys(r.after_json) = 'audit_event,new_city_id,new_country_code,office_id,old_city_id,old_country_code,tenant_id'
    and r.after_json ->> 'audit_event' = 'partner_geography_changed'
    and r.after_json ->> 'old_country_code' = 'AZ' and r.after_json ->> 'new_country_code' = 'GE'
    and position('S1-FUTURE-SECRET' in r.after_json::text) = 0,
    'partner_geography_changed payload EXACT allowlist with old/new keys');

  -- tier-only UPDATE → exactly 1 S3 row with the UNCHANGED 0068 exact key sets
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner set default_pax_tiers = '[{"pax":15,"veh":"midi","pct":15,"pp":0}]'::jsonb where code = 'S1P5';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'tier-only update -> exactly one S3 row');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(
    pg_temp.audit_keys(r.before_json) = 'office_id,pax_tiers_origin,pax_tiers_rows,tenant_id'
    and pg_temp.audit_keys(r.after_json) = 'office_id,pax_tiers_changed,pax_tiers_origin,pax_tiers_rows,tenant_id'
    and (r.after_json ->> 'pax_tiers_changed')::boolean = true
    and position('"pct"' in r.after_json::text || r.before_json::text) = 0,
    'S3 tier allowlist BYTE-EXACT (0068 contract preserved, no audit_event key)');

  -- unchanged tiers echoed in SET → 0 S3 rows; unrelated update → 0 rows
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner set default_pax_tiers = default_pax_tiers, notes = 'echo probe' where code = 'S1P5';
  update public.partner set name = 'Audit Probe 2', segment_focus = 'MICE' where code = 'S1P5';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0, 'unchanged-tier echo + unrelated updates -> ZERO audit rows');

  -- tier + geography mixed UPDATE → exactly 2 deterministic rows (1 S3 + 1 S1)
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner
     set default_pax_tiers = '[{"pax":20,"veh":"midi","pct":14,"pp":0}]'::jsonb,
         country_code = 'AZ', city_id = null
   where code = 'S1P5';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 2, 'tier+geography mixed update -> EXACTLY two rows');
  perform pg_temp.assert(
    (select count(*) from (select * from public.audit_log where table_name='partner' order by id desc limit 2) t
      where t.after_json ->> 'audit_event' = 'partner_geography_changed') = 1
    and (select count(*) from (select * from public.audit_log where table_name='partner' order by id desc limit 2) t
      where pg_temp.audit_keys(t.after_json) = 'office_id,pax_tiers_changed,pax_tiers_origin,pax_tiers_rows,tenant_id') = 1,
    'mixed update rows: one S1 geography event + one S3 tier row');

  -- DELETE → exactly 1 lifecycle row (payload in before_json)
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  delete from public.partner where code = 'S1P5';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'DELETE -> exactly one lifecycle row');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.action = 'DELETE' and r.after_json is null
    and pg_temp.audit_keys(r.before_json) = 'audit_event,office_id,pax_tiers_origin,pax_tiers_rows,tenant_id'
    and r.before_json ->> 'audit_event' = 'partner_deleted'
    and (r.before_json ->> 'pax_tiers_rows')::int = 1,
    'partner_deleted payload EXACT allowlist (tier state preserved)');

  alter table public.partner drop column zz_s1_secret;
  raise notice 'S1 6. safe Partner audit matrix: passed';
end $$;

-- ─── 7. city/city-request audit exact keys ───
do $$
declare r record;
begin
  select * into r from public.audit_log where table_name = 'city_request'
   and after_json ->> 'audit_event' = 'city_request_created' order by id desc limit 1;
  perform pg_temp.assert(r.before_json is null
    and pg_temp.audit_keys(r.after_json) = 'approved_city_id,audit_event,country_code,office_id,rejection_reason,requested_name_normalized,status,tenant_id',
    'city_request_created payload EXACT allowlist');
  select * into r from public.audit_log where table_name = 'city_request'
   and after_json ->> 'audit_event' = 'city_request_approved' order by id desc limit 1;
  perform pg_temp.assert(r.after_json ->> 'status' = 'approved' and (r.after_json ->> 'approved_city_id') is not null
    and pg_temp.audit_keys(r.before_json) = pg_temp.audit_keys(r.after_json),
    'city_request_approved payload symmetric exact keys');
  select * into r from public.audit_log where table_name = 'city_request'
   and after_json ->> 'audit_event' = 'city_request_rejected' order by id desc limit 1;
  perform pg_temp.assert(r.after_json ->> 'status' = 'rejected', 'city_request_rejected recorded');
  select * into r from public.audit_log where table_name = 'city' order by id desc limit 1;
  perform pg_temp.assert(pg_temp.audit_keys(r.after_json) = 'audit_event,country_code,name_normalized,source_request_id,tenant_id'
    and r.after_json ->> 'audit_event' = 'city_created',
    'city_created payload EXACT allowlist');
  raise notice 'S1 7. city workflow audit keys: passed';
end $$;

-- ─── 8. least-privilege ACLs (FINAL §9) + live denial probe ───
do $$
begin
  perform pg_temp.assert(
    not has_function_privilege('anon', 'private.geo_normalize(text)', 'execute')
    and not has_function_privilege('authenticated', 'private.geo_normalize(text)', 'execute'),
    'geo_normalize internal-only (authenticated revoked — FINAL Blocker E)');
  perform pg_temp.assert(
    not has_function_privilege('authenticated', 'private.partner_geography_guard()', 'execute')
    and not has_function_privilege('authenticated', 'private.city_request_guard()', 'execute')
    and not has_function_privilege('authenticated', 'private.partner_s1_audit_capture()', 'execute')
    and not has_function_privilege('authenticated', 'private.city_request_audit_capture()', 'execute')
    and not has_function_privilege('authenticated', 'private.city_request_audit_redact(jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'private.city_audit_capture()', 'execute'),
    'all S1 guards/captures are trigger-/internal-only');
  perform pg_temp.assert(
    has_function_privilege('authenticated', 'public.request_city(uuid,text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.approve_city_request(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.reject_city_request(uuid,text)', 'execute')
    and has_function_privilege('authenticated', 'public.set_partner_languages(uuid,text[])', 'execute')
    and not has_function_privilege('anon', 'public.request_city(uuid,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.approve_city_request(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.reject_city_request(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.set_partner_languages(uuid,text[])', 'execute'),
    'exactly the four intentional RPCs are authenticated-only entry points');
  -- F1 helpers keep working for policy evaluation after all revokes
  perform pg_temp.assert(
    has_function_privilege('authenticated', 'private.auth_can_see_office(uuid)', 'execute')
    and has_function_privilege('authenticated', 'private.auth_can_manage_office(uuid)', 'execute'),
    'F1 policy helpers keep authenticated EXECUTE (0066 ACLs untouched)');
end $$;

do $$
begin
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  begin
    execute $q$select private.geo_normalize('probe')$q$;
    execute 'reset role';
    raise exception 'S1 ASSERT FAILED: direct geo_normalize call unexpectedly SUCCEEDED';
  exception when insufficient_privilege then
    execute 'reset role';  -- 42501 — expected
  end;
  raise notice 'S1 8. ACL matrix + live denial: passed';
end $$;

-- 9. 0071 advisor hardening — exact scope proof + behavior-preserving RLS rewrite.
-- Two covering FK indexes (city_request_partner_id_idx, city_request_requested_by_idx) plus the
-- initplan-safe city_request_select rewrite (requested_by = auth.uid() -> = (select auth.uid())).
do $$
declare
  v_amname text; v_uniq bool; v_natts int; v_nkey int; v_lead text; v_nopred bool; v_noexpr bool; v_tbl text; v_sch text;
begin
  -- 9.1a city_request_partner_id_idx: btree, non-unique, single leading/only column partner_id, no predicate/expr
  select am.amname, ix.indisunique, ix.indnatts, ix.indnkeyatts,
         (select attname from pg_attribute where attrelid = ix.indrelid and attnum = ix.indkey[0]),
         (ix.indpred is null), (ix.indexprs is null), t.relname, n.nspname
    into v_amname, v_uniq, v_natts, v_nkey, v_lead, v_nopred, v_noexpr, v_tbl, v_sch
  from pg_index ix
  join pg_class i on i.oid = ix.indexrelid
  join pg_class t on t.oid = ix.indrelid
  join pg_namespace n on n.oid = t.relnamespace
  join pg_am am on am.oid = i.relam
  where i.relname = 'city_request_partner_id_idx';
  perform pg_temp.assert(v_amname is not null, '0071: city_request_partner_id_idx exists');
  perform pg_temp.assert(v_sch = 'public' and v_tbl = 'city_request', '0071: partner_id idx is on public.city_request');
  perform pg_temp.assert(v_amname = 'btree', '0071: partner_id idx is btree');
  perform pg_temp.assert(v_uniq is false, '0071: partner_id idx is non-unique');
  perform pg_temp.assert(v_natts = 1 and v_nkey = 1, '0071: partner_id idx is single-column');
  perform pg_temp.assert(v_lead = 'partner_id', '0071: partner_id idx leading/only column = partner_id');
  perform pg_temp.assert(v_nopred and v_noexpr, '0071: partner_id idx has no predicate/expression');

  -- 9.1b city_request_requested_by_idx: btree, non-unique, single leading/only column requested_by, no predicate/expr
  select am.amname, ix.indisunique, ix.indnatts, ix.indnkeyatts,
         (select attname from pg_attribute where attrelid = ix.indrelid and attnum = ix.indkey[0]),
         (ix.indpred is null), (ix.indexprs is null), t.relname, n.nspname
    into v_amname, v_uniq, v_natts, v_nkey, v_lead, v_nopred, v_noexpr, v_tbl, v_sch
  from pg_index ix
  join pg_class i on i.oid = ix.indexrelid
  join pg_class t on t.oid = ix.indrelid
  join pg_namespace n on n.oid = t.relnamespace
  join pg_am am on am.oid = i.relam
  where i.relname = 'city_request_requested_by_idx';
  perform pg_temp.assert(v_amname is not null, '0071: city_request_requested_by_idx exists');
  perform pg_temp.assert(v_sch = 'public' and v_tbl = 'city_request', '0071: requested_by idx is on public.city_request');
  perform pg_temp.assert(v_amname = 'btree', '0071: requested_by idx is btree');
  perform pg_temp.assert(v_uniq is false, '0071: requested_by idx is non-unique');
  perform pg_temp.assert(v_natts = 1 and v_nkey = 1, '0071: requested_by idx is single-column');
  perform pg_temp.assert(v_lead = 'requested_by', '0071: requested_by idx leading/only column = requested_by');
  perform pg_temp.assert(v_nopred and v_noexpr, '0071: requested_by idx has no predicate/expression');

  -- 9.1c kept indexes untouched; no deferred-FK index added (exact pre+2 count)
  perform pg_temp.assert(
    (select indexdef from pg_indexes where schemaname='public' and indexname='city_request_office_idx')
      = 'CREATE INDEX city_request_office_idx ON public.city_request USING btree (tenant_id, office_id, status)',
    '0071: city_request_office_idx unchanged');
  perform pg_temp.assert(
    (select indexdef from pg_indexes where schemaname='public' and indexname='partner_country_idx')
      = 'CREATE INDEX partner_country_idx ON public.partner USING btree (tenant_id, country_code)',
    '0071: partner_country_idx unchanged');
  perform pg_temp.assert(
    (select count(*) from pg_indexes where schemaname='public' and tablename='city_request') = 5,
    '0071: city_request has exactly 5 indexes (3 pre-existing + 2 new; no extra/deferred index)');
  raise notice 'S1 9.1. 0071 indexes (exact shape; kept indexes intact; no deferred index): passed';
end $$;

do $$
declare v_qual text; v_cmd text; v_roles text; v_wc text; v_npol int; v_nwrite int;
begin
  -- 9.2 exact city_request_select after ALTER POLICY (metadata/roles/predicates preserved; initplan-safe own-request)
  select qual, cmd, roles::text, coalesce(with_check,'<null>')
    into v_qual, v_cmd, v_roles, v_wc
  from pg_policies where schemaname='public' and tablename='city_request' and policyname='city_request_select';
  perform pg_temp.assert(v_qual is not null, '0071: city_request_select still exists (ALTER POLICY, not drop/recreate)');
  perform pg_temp.assert(v_cmd = 'SELECT', '0071: policy command remains SELECT');
  perform pg_temp.assert(v_roles = '{public}', '0071: policy roles preserved exactly ({public})');
  perform pg_temp.assert(v_wc = '<null>', '0071: SELECT policy has no WITH CHECK (unchanged)');
  perform pg_temp.assert(v_qual ~ 'tenant_id = private\.auth_tenant_id\(\)', '0071: tenant predicate preserved');
  perform pg_temp.assert(v_qual ~* 'requested_by\s*=\s*\(\s*select\s+auth\.uid\(\)', '0071: own-request predicate is initplan-safe (select auth.uid())');
  perform pg_temp.assert(v_qual ~ 'private\.auth_can_see_office\(office_id\)', '0071: F1 office-tree predicate preserved');
  perform pg_temp.assert(v_qual !~* 'requested_by\s*=\s*auth\.uid\(\)', '0071: direct per-row requested_by = auth.uid() no longer present');

  -- 9.2b no write policy introduced (city_request write surface stays RPC-only)
  select count(*) into v_npol   from pg_policies where schemaname='public' and tablename='city_request';
  select count(*) into v_nwrite from pg_policies where schemaname='public' and tablename='city_request' and cmd <> 'SELECT';
  perform pg_temp.assert(v_npol = 1, '0071: city_request still has exactly one RLS policy');
  perform pg_temp.assert(v_nwrite = 0, '0071: no INSERT/UPDATE/DELETE/ALL policy introduced');
  raise notice 'S1 9.2. 0071 policy initplan-safe rewrite (metadata/roles/predicates preserved): passed';
end $$;

do $$
declare r jsonb; v_own uuid; v_iso uuid; v_o int; v_i int;
begin
  -- 9.3 visibility parity across the full role matrix — the rewrite is behavior-preserving.
  -- R_own: RPC by regular@A1 on own-office partner S1P1 -> office A1, requested_by = regular.
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006'); execute 'set local role authenticated';
  select public.request_city('61aa0000-0000-4000-8000-0000000000b1','AZ','Zparityown') into r;
  execute 'reset role';
  v_own := (r->>'request_id')::uuid;
  perform pg_temp.assert((select status from public.city_request where id = v_own) = 'pending', '0071 parity: R_own pending');
  perform pg_temp.assert((select office_id from public.city_request where id = v_own) = '610f0000-0000-4000-8000-0000000000a1', '0071 parity: R_own anchored at office A1');

  -- R_iso: direct insert (as postgres, RLS bypassed) at ROOT-A office but requested_by = regular@A1.
  -- regular@A1 cannot see office Root A (regular = own office only), so any R_iso visibility for
  -- regular comes SOLELY from the requested_by = (select auth.uid()) branch that 0071 rewrote.
  insert into public.city_request (tenant_id, office_id, country_code, requested_name, requested_by)
    values ('61a00000-0000-4000-8000-0000000000f1','610f0000-0000-4000-8000-0000000000aa','AZ','Zparityiso','61000000-0000-4000-8000-000000000006')
    returning id into v_iso;

  -- admin: tenant-wide -> sees both
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000001'); execute 'set local role authenticated';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 1 and v_i = 1, '0071 parity: admin sees R_own and R_iso');

  -- master@RootA: R_own via subtree, R_iso via own office
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000002'); execute 'set local role authenticated';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 1 and v_i = 1, '0071 parity: master@RootA sees R_own (subtree) and R_iso (own office)');

  -- master@A1: R_own via own office; NOT R_iso (RootA outside A1 subtree, not requester)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000003'); execute 'set local role authenticated';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 1 and v_i = 0, '0071 parity: master@A1 sees R_own only (office branch denies R_iso)');

  -- finance@A1: same shape as master@A1
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000004'); execute 'set local role authenticated';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 1 and v_i = 0, '0071 parity: finance@A1 sees R_own only');

  -- supervisor@A1: same shape
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000005'); execute 'set local role authenticated';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 1 and v_i = 0, '0071 parity: supervisor@A1 sees R_own only');

  -- regular@A1 (requester of both): R_own (office+requester) AND R_iso (requester branch ONLY)
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000006'); execute 'set local role authenticated';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 1 and v_i = 1, '0071 parity: regular requester sees R_own AND R_iso via initplan-safe requested_by branch');

  -- tenant-B master: tenant isolation -> neither
  perform pg_temp.impersonate('61000000-0000-4000-8000-000000000009'); execute 'set local role authenticated';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 0 and v_i = 0, '0071 parity: tenant-B user sees neither (tenant isolation preserved)');

  -- anon: sees none
  perform pg_temp.clear_auth(); execute 'set local role anon';
  select count(*) into v_o from public.city_request where id = v_own;
  select count(*) into v_i from public.city_request where id = v_iso;
  execute 'reset role';
  perform pg_temp.assert(v_o = 0 and v_i = 0, '0071 parity: anon sees none');

  raise notice 'S1 9.3. 0071 visibility parity across full role matrix (requester branch isolated): passed';
end $$;

rollback;
\echo S1 GEO MATRIX (State A): ALL ASSERTIONS PASSED (transaction rolled back; database unchanged)
