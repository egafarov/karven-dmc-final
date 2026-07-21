-- S1 State B matrix — payment terms & return-home schedules (0070; FINAL architecture).
-- Proves on a FRESH full chain through 0070: payment CHECK/transition matrix incl. the
-- grandfathered legacy row, Cash default/preservation, reservation policy snapshot
-- isolation, nullable independent return_home_date, the EXACT three-key return-home audit,
-- the SNAPSHOT-INCLUSIVE mixed-update guard, the State-B partner audit extension
-- (payment/profile events; tier+S1 combinations) and function ACLs. One transaction,
-- plpgsql exception blocks as savepoints, final ROLLBACK. State-A matrix, F1 and S3
-- matrices are re-run separately on the same reset and must stay green.
begin;

-- 0. ENVIRONMENT BASELINE GATE (same contract as the F1 suite gate; see the S1 review
-- package ACL investigation). This suite's section 3 exercises POSITIVE direct
-- authenticated DML - the deploy-target creation-time table grants must be present.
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
    raise exception 'S1B 0. ENVIRONMENT BASELINE MISMATCH: local stack does not reproduce the deploy-target ACL model (or a chain narrowing regressed)';
  end if;
  raise notice 'S1B 0. environment baseline: deploy-target ACL model + chain narrowings verified';
end $$;

create function pg_temp.assert(p bool, msg text) returns void language plpgsql as $$
begin if p is distinct from true then raise exception 'S1B ASSERT FAILED: %', msg; end if; end $$;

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

create function pg_temp.audit_keys(j jsonb) returns text language sql as $$
  select coalesce(string_agg(k, ',' order by k), '') from jsonb_object_keys(coalesce(j, '{}'::jsonb)) as t(k);
$$;

create function pg_temp.expect_err(p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    raise exception 'S1B ASSERT FAILED (no error): %', p_msg;
  exception when others then
    if sqlstate = p_state then return; end if;
    if sqlerrm like 'S1B ASSERT FAILED%' then raise; end if;
    raise exception 'S1B ASSERT FAILED (state % <> %): % [%]', sqlstate, p_state, p_msg, sqlerrm;
  end;
end $$;

-- ─── fixtures (prefix 62): tenant, offices, two roles, partners, reservation ───
insert into public.tenant (id, name) values ('62a00000-0000-4000-8000-0000000000f1','S1B T1');
insert into public.office (id, tenant_id, code, name, parent_office_id) values
  ('620f0000-0000-4000-8000-0000000000a1','62a00000-0000-4000-8000-0000000000f1','S1BA','Office A1', null),
  ('620f0000-0000-4000-8000-0000000000a2','62a00000-0000-4000-8000-0000000000f1','S1BB','Office A2', null);
insert into auth.users (id, email) values
  ('62000000-0000-4000-8000-000000000001','s1b-admin@test.local'),
  ('62000000-0000-4000-8000-000000000006','s1b-regular@test.local');
update public.profile set tenant_id='62a00000-0000-4000-8000-0000000000f1', role='admin',   office_id=null                                   where id='62000000-0000-4000-8000-000000000001';
update public.profile set tenant_id='62a00000-0000-4000-8000-0000000000f1', role='regular', office_id='620f0000-0000-4000-8000-0000000000a1' where id='62000000-0000-4000-8000-000000000006';

insert into public.partner (id, tenant_id, office_id, code, name, country_code) values
  ('62aa0000-0000-4000-8000-0000000000c1','62a00000-0000-4000-8000-0000000000f1','620f0000-0000-4000-8000-0000000000a1','S1B1','Pay Partner','AZ');

-- grandfathered legacy payment row (term NULL + credit_days>0): the only legitimate source
-- is a pre-0070 row surviving the migration (guard created AFTER backfill) — simulate the
-- identical temporal window by toggling the trigger (rolled back with the transaction).
alter table public.partner disable trigger partner_payment_policy_guard;
insert into public.partner (id, tenant_id, office_id, code, name, country_code, credit_days) values
  ('62aa0000-0000-4000-8000-0000000000c0','62a00000-0000-4000-8000-0000000000f1','620f0000-0000-4000-8000-0000000000a1','S1B0','Legacy Credit30','AZ',30);
alter table public.partner enable trigger partner_payment_policy_guard;

insert into public.reservation (id, tenant_id, office_id, code, title, market, status, snapshot, start_date, end_date) values
  ('62bb0000-0000-4000-8000-0000000000d1','62a00000-0000-4000-8000-0000000000f1','620f0000-0000-4000-8000-0000000000a1','S1B-2609-01','S1B Res','group','confirmed','{}'::jsonb,'2026-09-20','2026-09-27');

-- ─── 1. payment CHECK + transition matrix on the partner (owner/trusted context first) ───
do $$
begin
  -- all four canonical terms accepted
  update public.partner set payment_term_code='full_prepayment', payment_method='Bank transfer', prepayment_days_before_arrival=14, credit_days=null where code='S1B1';
  update public.partner set payment_term_code='split_50_50', payment_method='Bank transfer', prepayment_days_before_arrival=7, credit_days=null where code='S1B1';
  update public.partner set payment_term_code='credit', payment_method='Bank transfer', prepayment_days_before_arrival=null, credit_days=30 where code='S1B1';
  update public.partner set payment_term_code='upon_arrival', payment_method=null, prepayment_days_before_arrival=null, credit_days=null where code='S1B1';
  perform pg_temp.assert((select payment_method from public.partner where code='S1B1') = 'Cash',
    'upon_arrival + blank method -> Cash (the single approved silent default)');
  -- Cash preservation: non-empty method is NEVER overwritten
  update public.partner set payment_term_code='upon_arrival', payment_method='Bank transfer', prepayment_days_before_arrival=null, credit_days=null where code='S1B1';
  perform pg_temp.assert((select payment_method from public.partner where code='S1B1') = 'Bank transfer', 'non-empty method preserved');
  update public.partner set notes='unrelated' where code='S1B1';
  perform pg_temp.assert((select payment_method from public.partner where code='S1B1') = 'Bank transfer', 'unrelated update never touches the method');
  -- blanking the method while upon_arrival normalizes back to Cash; trim works
  update public.partner set payment_term_code='upon_arrival', payment_method='   ', prepayment_days_before_arrival=null, credit_days=null where code='S1B1';
  perform pg_temp.assert((select payment_method from public.partner where code='S1B1') = 'Cash', 'blanked method under upon_arrival -> Cash');
  update public.partner set payment_term_code='credit', payment_method='  Wire  ', prepayment_days_before_arrival=null, credit_days=45 where code='S1B1';
  perform pg_temp.assert((select payment_method from public.partner where code='S1B1') = 'Wire', 'method trimmed, Cash editable/replaceable');

  -- rejected shapes (CHECK 23514): unknown code / cross-term fields / bad numbers / long method
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='prepaid' where code='S1B1'$q$, '23514', 'unknown term code rejected');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='full_prepayment', credit_days=10, prepayment_days_before_arrival=null, payment_method='X' where code='S1B1'$q$, '23514', 'full_prepayment + credit days rejected');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='split_50_50', credit_days=10, prepayment_days_before_arrival=null, payment_method='X' where code='S1B1'$q$, '23514', 'split + credit days rejected');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='upon_arrival', prepayment_days_before_arrival=3, credit_days=null, payment_method='X' where code='S1B1'$q$, '23514', 'upon_arrival + prepay days rejected');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='credit', credit_days=null, prepayment_days_before_arrival=null, payment_method='X' where code='S1B1'$q$, '23514', 'credit without days rejected');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='credit', credit_days=0, prepayment_days_before_arrival=null, payment_method='X' where code='S1B1'$q$, '23514', 'credit zero days rejected');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='credit', credit_days=-5, prepayment_days_before_arrival=null, payment_method='X' where code='S1B1'$q$, '23514', 'credit negative days rejected');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='full_prepayment', prepayment_days_before_arrival=-1, credit_days=null, payment_method='X' where code='S1B1'$q$, '23514', 'negative prepay days rejected');
  perform pg_temp.expect_err(format($q$update public.partner set payment_method='%s' where code='S1B1'$q$, repeat('x', 61)), '23514', 'method longer than 60 rejected');
  raise notice 'S1B 1. CHECK/Cash matrix: passed';
end $$;

-- ─── 2. grandfathered legacy row + stale-shape transitions ───
do $$
begin
  -- unrelated update allowed; byte-equal echo allowed
  update public.partner set notes='legacy ok' where code='S1B0';
  update public.partner set payment_term_code=null, payment_method=null, prepayment_days_before_arrival=null, credit_days=30, notes='echo ok' where code='S1B0';
  perform pg_temp.assert((select notes from public.partner where code='S1B0') = 'echo ok', 'grandfather: unrelated + byte-equal echo allowed');
  -- mutating the stale days while term stays NULL rejected
  perform pg_temp.expect_err($q$update public.partner set credit_days=45 where code='S1B0'$q$, '23514', 'grandfather: changing days under NULL term rejected (PARTNER_PAYMENT_STALE_SHAPE)');
  -- new rows can never be born stale
  perform pg_temp.expect_err(
    $q$insert into public.partner (tenant_id, office_id, code, name, country_code, credit_days)
       values ('62a00000-0000-4000-8000-0000000000f1','620f0000-0000-4000-8000-0000000000a1','S1BX','Stale New','AZ',30)$q$,
    '23514', 'new row: NULL term + credit days rejected');
  perform pg_temp.expect_err(
    $q$insert into public.partner (tenant_id, office_id, code, name, country_code, prepayment_days_before_arrival)
       values ('62a00000-0000-4000-8000-0000000000f1','620f0000-0000-4000-8000-0000000000a1','S1BY','Stale New 2','AZ',5)$q$,
    '23514', 'new row: NULL term + prepay days rejected');
  -- grandfather -> canonical credit allowed; stale state cannot be recreated afterwards
  update public.partner set payment_term_code='credit', payment_method=null, prepayment_days_before_arrival=null, credit_days=30 where code='S1B0';
  perform pg_temp.assert((select payment_term_code from public.partner where code='S1B0') = 'credit', 'grandfather -> canonical credit');
  perform pg_temp.expect_err($q$update public.partner set payment_term_code=null, payment_method=null, prepayment_days_before_arrival=null, credit_days=30 where code='S1B0'$q$, '23514', 'clearing term while keeping days rejected (stale not recreatable)');
  update public.partner set payment_term_code=null, payment_method=null, prepayment_days_before_arrival=null, credit_days=null where code='S1B0';
  perform pg_temp.assert((select credit_days from public.partner where code='S1B0') is null, 'explicit full clear to canonical NULL policy allowed');
  raise notice 'S1B 2. grandfather transitions: passed';
end $$;

-- ─── 3. the same rules bind DIRECT AUTHENTICATED writes (regular @ own-office partner) ───
do $$
begin
  perform pg_temp.impersonate('62000000-0000-4000-8000-000000000006');
  execute 'set local role authenticated';
  update public.partner set payment_term_code='upon_arrival', payment_method=null, prepayment_days_before_arrival=null, credit_days=null where code='S1B1';
  perform pg_temp.expect_err($q$update public.partner set payment_term_code='credit', credit_days=null, prepayment_days_before_arrival=null, payment_method=null where code='S1B1'$q$, '23514', 'authenticated: credit without days rejected');
  perform pg_temp.expect_err($q$update public.partner set credit_days=15 where code='S1B0'$q$, '23514', 'authenticated: stale mutation rejected');
  execute 'reset role';
  perform pg_temp.clear_auth();
  perform pg_temp.assert((select payment_method from public.partner where code='S1B1') = 'Cash', 'authenticated writes get the same Cash normalization');
  raise notice 'S1B 3. direct authenticated writes: passed';
end $$;

-- ─── 4. reservation snapshot: same CHECK shapes; partner edits NEVER propagate ───
do $$
begin
  update public.reservation set payment_term_code='split_50_50', payment_method='Bank transfer', prepayment_days_before_arrival=10, credit_days=null where code='S1B-2609-01';
  perform pg_temp.expect_err($q$update public.reservation set payment_term_code='credit', credit_days=null, prepayment_days_before_arrival=null where code='S1B-2609-01'$q$, '23514', 'reservation CHECK: credit without days rejected');
  perform pg_temp.expect_err($q$update public.reservation set payment_term_code='bogus' where code='S1B-2609-01'$q$, '23514', 'reservation CHECK: unknown code rejected');
  -- partner policy change leaves the reservation snapshot untouched (no propagation path)
  update public.partner set payment_term_code='credit', payment_method='Wire', prepayment_days_before_arrival=null, credit_days=60 where code='S1B1';
  perform pg_temp.assert((select payment_term_code from public.reservation where code='S1B-2609-01') = 'split_50_50'
    and (select prepayment_days_before_arrival from public.reservation where code='S1B-2609-01') = 10,
    'later partner edits do NOT mutate the reservation snapshot');
  -- legacy/empty-policy reservations remain fully NULL and valid
  perform pg_temp.assert((select count(*) from public.reservation where code='S1B-2609-01' and return_home_date is null) = 1,
    'return_home_date stays NULL until entered manually (never backfilled)');
  raise notice 'S1B 4. snapshot isolation: passed';
end $$;

-- ─── 4b. CANONICAL null-term rule on reservation (owner correction: NO grandfather) ───
-- Direct authenticated writes on an RLS-permitted row: a NULL term may NEVER carry
-- term-specific values; the four canonical shapes stay accepted; failed writes leave the
-- row AND the audit stream untouched. Conversion-side normalization (a grandfathered
-- partner contributes NOTHING) is pinned in TS: normalizePaymentSnapshot + its unit
-- tests; here we prove the DB invariant it relies on.
do $$
declare n0 bigint;
begin
  perform pg_temp.impersonate('62000000-0000-4000-8000-000000000001');
  execute 'set local role authenticated';
  -- start canonical-null (the exact state a conversion from a grandfathered partner produces)
  update public.reservation set payment_term_code=null, payment_method='Cash', prepayment_days_before_arrival=null, credit_days=null where code='S1B-2609-01';
  select count(*) into n0 from public.audit_log where table_name = 'reservation';
  -- stale null-term shapes are UNREACHABLE (no grandfather escape on reservation)
  perform pg_temp.expect_err($q$update public.reservation set credit_days=30 where code='S1B-2609-01'$q$,
    '23514', 'null term + credit_days=30 rejected');
  perform pg_temp.expect_err($q$update public.reservation set prepayment_days_before_arrival=10 where code='S1B-2609-01'$q$,
    '23514', 'null term + prepayment_days=10 rejected');
  perform pg_temp.expect_err($q$update public.reservation set payment_term_code=null, credit_days=45, prepayment_days_before_arrival=5 where code='S1B-2609-01'$q$,
    '23514', 'later UPDATE cannot recreate a stale null-term shape');
  perform pg_temp.assert((select count(*) from public.audit_log where table_name = 'reservation') = n0,
    'failed canonical-rule writes add ZERO reservation audit rows');
  perform pg_temp.assert((select payment_term_code is null and credit_days is null and prepayment_days_before_arrival is null
                            from public.reservation where code='S1B-2609-01'),
    'failed writes leave the canonical-null row byte-untouched');
  -- null term + both null is the accepted empty snapshot (method stays independent)
  update public.reservation set payment_method=null where code='S1B-2609-01';
  -- all four canonical term shapes accepted on the reservation snapshot
  update public.reservation set payment_term_code='full_prepayment', payment_method='Bank transfer', prepayment_days_before_arrival=14, credit_days=null where code='S1B-2609-01';
  update public.reservation set payment_term_code='upon_arrival',    payment_method='Cash',          prepayment_days_before_arrival=null, credit_days=null where code='S1B-2609-01';
  update public.reservation set payment_term_code='split_50_50',     payment_method='Bank transfer', prepayment_days_before_arrival=7,  credit_days=null where code='S1B-2609-01';
  update public.reservation set payment_term_code='credit',          payment_method='Wire',          prepayment_days_before_arrival=null, credit_days=21 where code='S1B-2609-01';
  -- restore the section-4 shape for the sections that follow
  update public.reservation set payment_term_code='split_50_50', payment_method='Bank transfer', prepayment_days_before_arrival=10, credit_days=null where code='S1B-2609-01';
  perform pg_temp.clear_auth();
  execute 'reset role';
  raise notice 'S1B 4b. canonical null-term reservation rule: passed';
end $$;

-- ─── 5. return-home date: exact audit + SNAPSHOT-INCLUSIVE mixed guard ───
do $$
declare n0 bigint; n1 bigint; r record; v_row jsonb;
begin
  -- null -> date: exactly ONE narrow row, exact keys, before_json NULL, actor from GUC
  perform pg_temp.impersonate('62000000-0000-4000-8000-000000000001');
  select count(*) into n0 from public.audit_log where table_name = 'reservation';
  update public.reservation set return_home_date='2026-09-29', updated_at=now() where code='S1B-2609-01';
  select count(*) into n1 from public.audit_log where table_name = 'reservation';
  perform pg_temp.assert(n1 = n0 + 1, 'return-home-only update -> exactly one audit row');
  select * into r from public.audit_log where table_name = 'reservation' order by id desc limit 1;
  perform pg_temp.assert(r.action = 'UPDATE' and r.before_json is null
    and pg_temp.audit_keys(r.after_json) = 'new_return_home_date,old_return_home_date,reservation_id'
    and r.after_json ->> 'old_return_home_date' is null
    and r.after_json ->> 'new_return_home_date' = '2026-09-29'
    and r.actor = '62000000-0000-4000-8000-000000000001',
    'EXACT three-key payload (no audit_event/snapshot/policy), actor in the audit column');
  -- date -> date, date -> null both audited with old/new
  update public.reservation set return_home_date='2026-09-30' where code='S1B-2609-01';
  select * into r from public.audit_log where table_name = 'reservation' order by id desc limit 1;
  perform pg_temp.assert(r.after_json ->> 'old_return_home_date' = '2026-09-29' and r.after_json ->> 'new_return_home_date' = '2026-09-30', 'date->date audited');
  update public.reservation set return_home_date=null where code='S1B-2609-01';
  select * into r from public.audit_log where table_name = 'reservation' order by id desc limit 1;
  perform pg_temp.assert(r.after_json ->> 'old_return_home_date' = '2026-09-30' and r.after_json ->> 'new_return_home_date' is null, 'date->null audited');
  update public.reservation set return_home_date='2026-09-29' where code='S1B-2609-01';
  perform pg_temp.clear_auth();

  -- mixed updates rejected: row byte-unchanged, ZERO audit rows, stable error, tx recoverable
  select to_jsonb(x) into v_row from public.reservation x where code='S1B-2609-01';
  select count(*) into n0 from public.audit_log where table_name = 'reservation';
  perform pg_temp.expect_err($q$update public.reservation set return_home_date='2026-10-01', snapshot='{"k":1}'::jsonb where code='S1B-2609-01'$q$, '23514', 'mixed: return_home + snapshot REJECTED (audit-bypass closed)');
  perform pg_temp.expect_err($q$update public.reservation set return_home_date='2026-10-01', status='in_operation' where code='S1B-2609-01'$q$, '23514', 'mixed: + status rejected');
  perform pg_temp.expect_err($q$update public.reservation set return_home_date='2026-10-01', title='Renamed' where code='S1B-2609-01'$q$, '23514', 'mixed: + title rejected');
  perform pg_temp.expect_err($q$update public.reservation set return_home_date='2026-10-01', start_date='2026-09-21' where code='S1B-2609-01'$q$, '23514', 'mixed: + start_date rejected');
  perform pg_temp.expect_err($q$update public.reservation set return_home_date='2026-10-01', end_date='2026-09-28' where code='S1B-2609-01'$q$, '23514', 'mixed: + end_date rejected');
  perform pg_temp.expect_err($q$update public.reservation set return_home_date='2026-10-01', office_id='620f0000-0000-4000-8000-0000000000a2' where code='S1B-2609-01'$q$, '23514', 'mixed: + office rejected');
  perform pg_temp.expect_err($q$update public.reservation set return_home_date='2026-10-01', credit_days=15, payment_term_code='credit', prepayment_days_before_arrival=null where code='S1B-2609-01'$q$, '23514', 'mixed: + payment snapshot fields rejected');
  perform pg_temp.assert((select to_jsonb(x) from public.reservation x where code='S1B-2609-01') = v_row, 'rejected mixed updates leave the row byte-unchanged');
  select count(*) into n1 from public.audit_log where table_name = 'reservation';
  perform pg_temp.assert(n1 = n0, 'rejected mixed updates produce ZERO audit rows');

  -- unrelated update -> generic (reservation-dedicated) row only; no snapshot/method text
  update public.reservation set title='S1B Res 2' where code='S1B-2609-01';
  select count(*) into n1 from public.audit_log where table_name = 'reservation';
  perform pg_temp.assert(n1 = n0 + 1, 'unrelated update -> exactly one generic row');
  select * into r from public.audit_log where table_name = 'reservation' order by id desc limit 1;
  perform pg_temp.assert(position('"snapshot"' in r.after_json::text) = 0
    and position('payment_method"' in r.after_json::text) = 0
    and r.after_json ? 'title',
    'generic reservation payload strips snapshot + payment_method text');
  -- method-only change -> generic row with payment_method_changed flag, never the text
  update public.reservation set payment_method='Secret Bank IBAN 123' where code='S1B-2609-01';
  select * into r from public.audit_log where table_name = 'reservation' order by id desc limit 1;
  perform pg_temp.assert((r.after_json ->> 'payment_method_changed')::boolean = true
    and position('Secret Bank' in r.before_json::text || r.after_json::text) = 0,
    'method change -> flag only, method text NEVER stored');
  raise notice 'S1B 5. return-home audit + mixed guard: passed';
end $$;

-- ─── 6. partner audit v2 — State-B event matrix (strict superset of State A) ───
do $$
declare n0 bigint; n1 bigint; r record;
begin
  alter table public.partner add column zz_s1b_secret text default 'S1B-FUTURE-SECRET';
  -- payment-only UPDATE -> exactly one partner_payment_changed row with the EXACT key set
  update public.partner set payment_term_code='full_prepayment', payment_method='Wire', prepayment_days_before_arrival=14, credit_days=null where code='S1B1';
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner set payment_term_code='credit', payment_method='Account 40702810', prepayment_days_before_arrival=null, credit_days=21 where code='S1B1';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'payment-only update -> exactly one row');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.before_json is null
    and pg_temp.audit_keys(r.after_json) = 'audit_event,new_credit_days,new_payment_term_code,new_prepayment_days,office_id,old_credit_days,old_payment_term_code,old_prepayment_days,payment_method_changed,tenant_id'
    and r.after_json ->> 'audit_event' = 'partner_payment_changed'
    and r.after_json ->> 'old_payment_term_code' = 'full_prepayment'
    and r.after_json ->> 'new_payment_term_code' = 'credit'
    and (r.after_json ->> 'payment_method_changed')::boolean = true
    and position('40702810' in r.after_json::text) = 0
    and position('Wire' in r.after_json::text) = 0,
    'partner_payment_changed EXACT allowlist — method text NEVER stored');

  -- geography + payment in ONE update -> exactly one partner_profile_changed row (union keys)
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner set country_code='GE', city_id=null,
         payment_term_code='upon_arrival', payment_method='Cash', prepayment_days_before_arrival=null, credit_days=null
   where code='S1B1';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 1, 'geo+payment mixed update -> exactly ONE profile row');
  select * into r from public.audit_log where table_name = 'partner' order by id desc limit 1;
  perform pg_temp.assert(r.after_json ->> 'audit_event' = 'partner_profile_changed'
    and pg_temp.audit_keys(r.after_json) = 'audit_event,geography_changed,new_city_id,new_country_code,new_credit_days,new_payment_term_code,new_prepayment_days,office_id,old_city_id,old_country_code,old_credit_days,old_payment_term_code,old_prepayment_days,payment_changed,payment_method_changed,tenant_id'
    and (r.after_json ->> 'geography_changed')::boolean = true
    and (r.after_json ->> 'payment_changed')::boolean = true
    and position('S1B-FUTURE-SECRET' in r.after_json::text) = 0,
    'partner_profile_changed EXACT union keys + domain flags, future-column proof');

  -- tier + payment in ONE update -> exactly two rows (1 S3 tier + 1 S1 payment)
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner
     set default_pax_tiers='[{"pax":10,"veh":"midi","pct":16,"pp":0}]'::jsonb,
         payment_term_code='credit', payment_method='Cash', prepayment_days_before_arrival=null, credit_days=14
   where code='S1B1';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 2, 'tier+payment update -> EXACTLY two rows');
  perform pg_temp.assert(
    (select count(*) from (select * from public.audit_log where table_name='partner' order by id desc limit 2) t
      where t.after_json ->> 'audit_event' = 'partner_payment_changed') = 1
    and (select count(*) from (select * from public.audit_log where table_name='partner' order by id desc limit 2) t
      where pg_temp.audit_keys(t.after_json) = 'office_id,pax_tiers_changed,pax_tiers_origin,pax_tiers_rows,tenant_id') = 1,
    'tier+payment rows: one S3 tier row + one S1 payment row');

  -- tier + geography + payment in ONE update -> exactly two rows (1 S3 + 1 S1 profile)
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner
     set default_pax_tiers='[{"pax":20,"veh":"midi","pct":14,"pp":0}]'::jsonb,
         country_code='AZ', city_id=null,
         payment_term_code='full_prepayment', payment_method='Cash', prepayment_days_before_arrival=7, credit_days=null
   where code='S1B1';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0 + 2, 'tier+geo+payment update -> EXACTLY two rows');
  perform pg_temp.assert(
    (select count(*) from (select * from public.audit_log where table_name='partner' order by id desc limit 2) t
      where t.after_json ->> 'audit_event' = 'partner_profile_changed') = 1,
    'the S1 half of the pair is ONE profile row');

  -- lifecycle + unrelated behavior unchanged from State A
  select count(*) into n0 from public.audit_log where table_name = 'partner';
  update public.partner set notes='still zero rows', name='Pay Partner 2' where code='S1B1';
  select count(*) into n1 from public.audit_log where table_name = 'partner';
  perform pg_temp.assert(n1 = n0, 'unrelated update still yields ZERO rows');
  alter table public.partner drop column zz_s1b_secret;
  raise notice 'S1B 6. partner audit v2 matrix: passed';
end $$;

-- ─── 7. ACLs for the 0070 functions + regression flags ───
do $$
begin
  perform pg_temp.assert(
    not has_function_privilege('authenticated', 'private.partner_payment_policy_guard()', 'execute')
    and not has_function_privilege('authenticated', 'private.reservation_audit_capture()', 'execute')
    and not has_function_privilege('authenticated', 'private.reservation_return_home_audit_capture()', 'execute')
    and not has_function_privilege('authenticated', 'private.reservation_return_home_mixed_guard()', 'execute')
    and not has_function_privilege('anon', 'private.partner_payment_policy_guard()', 'execute')
    and not has_function_privilege('anon', 'private.reservation_audit_capture()', 'execute'),
    '0070 guards/captures are trigger-/internal-only');
  perform pg_temp.assert(
    not has_function_privilege('authenticated', 'private.partner_s1_audit_capture()', 'execute'),
    'capture v2 kept the 0069 internal-only ACL (CREATE OR REPLACE preserves revokes)');
  perform pg_temp.assert(
    has_function_privilege('authenticated', 'public.request_city(uuid,text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.set_partner_languages(uuid,text[])', 'execute'),
    'intentional RPC grants intact after 0070');
  raise notice 'S1B 7. ACL matrix: passed';
end $$;

rollback;
\echo S1 PAYMENT MATRIX (State B): ALL ASSERTIONS PASSED (transaction rolled back; database unchanged)
