-- 0070: S1 — payment terms & return-home schedules (LEG-002/003/004; Phase B of S1).
-- Extends the independently safe 0069 geography foundation with:
--   * partner normalized payment policy: payment_term_code (full_prepayment | upon_arrival
--     | split_50_50 | credit) + payment_method (short label, <=60) + prepayment_days_
--     before_arrival + credit_days (relaxed to nullable; legacy default 0 -> NULL);
--   * durable CHECKs for canonical shapes + BEFORE transition guard
--     private.partner_payment_policy_guard() for EVERY writer (no uid escape): byte-equal
--     grandfather escape, null-term stale-shape rejection, the single approved silent
--     normalization (upon_arrival blank method -> 'Cash'), method trim/cap;
--   * deterministic legacy payment_terms backfill (exact normalized matches only; the
--     mapped term is applied ONLY when the resulting row is canonical, otherwise the row
--     stays grandfathered with an 'ambiguous' review record); originals preserved in
--     partner_migration_review BEFORE the free-text column is dropped;
--   * reservation payment-policy snapshot (same 4 fields; STRICTER canonical CHECK:
--     NULL term may never carry credit_days/prepayment days — no grandfather escape,
--     these columns are S1-new so every pre-existing row starts empty) copied from the
--     partner at conversion via the canonical normalizer (a grandfathered partner with
--     term NULL never leaks stale term-specific values; a term is never manufactured);
--     migration backfill ONLY where the partner policy is set (staging inventory:
--     none) — later partner edits never mutate reservations;
--   * reservation.return_home_date date NULL — the date the group returns to its HOME
--     country; NEVER derived/backfilled from end_date/quotation/checkout/release dates;
--   * dedicated exact Return-home audit (payload EXACTLY reservation_id /
--     old_return_home_date / new_return_home_date; no audit_event by owner mandate) +
--     the generic reservation audit split with a WHEN clause + the mixed-update guard
--     (RESERVATION_RETURN_HOME_MIXED_UPDATE): only updated_at may accompany
--     return_home_date — snapshot is NOT excluded (audit-bypass vector closed);
--   * reservation-dedicated capture private.reservation_audit_capture(): 0036 payload
--     minus `snapshot` minus `payment_method` text (payment_method_changed flag instead);
--     private.audit_capture() itself is untouched (still serves the other 0036 tables);
--   * S1 partner capture v2 — strict superset of v1: adds partner_payment_changed and
--     partner_profile_changed (union keys + domain flags); lifecycle/geography behavior
--     and the narrowed S3 tier trigger from 0069 stay exactly as shipped.
--
-- ============================== ROLLBACK BLOCK ==============================
-- 1) drop trigger reservation_return_home_guard on public.reservation;
--    drop trigger audit_reservation_return_home on public.reservation;
--    drop trigger audit_reservation_update on public.reservation;
--    drop trigger audit_reservation_write on public.reservation;
--    restore 0036: create trigger audit_reservation after insert or update or delete
--      on public.reservation for each row execute function private.audit_capture();
-- 2) drop function private.reservation_return_home_mixed_guard();
--    drop function private.reservation_return_home_audit_capture();
--    drop function private.reservation_audit_capture();
--    drop trigger partner_payment_policy_guard on public.partner;
--    drop function private.partner_payment_policy_guard();
-- 3) restore capture v1: re-run the 0069 §9b definition of
--    private.partner_s1_audit_capture() and its audit_partner_s1 trigger
--    (after insert or delete or update of country_code, city_id).
-- 4) alter table public.reservation drop constraint reservation_payment_term_chk,
--      drop constraint reservation_prepay_days_nonneg_chk,
--      drop constraint reservation_credit_days_positive_chk,
--      drop constraint reservation_payment_method_len_chk;
--    alter table public.reservation drop column return_home_date,
--      drop column credit_days, drop column prepayment_days_before_arrival,
--      drop column payment_method, drop column payment_term_code;
-- 5) alter table public.partner drop constraint partner_payment_term_chk,
--      drop constraint partner_prepay_days_nonneg_chk,
--      drop constraint partner_credit_days_positive_chk,
--      drop constraint partner_payment_method_len_chk;
--    alter table public.partner add column payment_terms text;
--    update public.partner p set payment_terms = r.legacy_value
--      from public.partner_migration_review r
--      where r.partner_id = p.id and r.field = 'payment_terms';
--    update public.partner set credit_days = 0 where credit_days is null;
--    alter table public.partner alter column credit_days set default 0;
--    alter table public.partner alter column credit_days set not null;
--    alter table public.partner drop column prepayment_days_before_arrival,
--      drop column payment_method, drop column payment_term_code;
-- ============================================================================

begin;


-- ─────────────── 1. Partner payment fields + deterministic legacy backfill ───────────────
alter table public.partner
  add column if not exists payment_term_code text,
  add column if not exists payment_method text,
  add column if not exists prepayment_days_before_arrival int;
alter table public.partner alter column credit_days drop not null;
alter table public.partner alter column credit_days drop default;

-- legacy default 0 meant "none" — normalize BEFORE constraints; positive values preserved
update public.partner set credit_days = null where credit_days = 0;

-- 1a. evidence FIRST: every non-empty legacy payment_terms value is preserved verbatim
insert into public.partner_migration_review (tenant_id, partner_id, field, legacy_value, classification)
select p.tenant_id, p.id, 'payment_terms', p.payment_terms, 'ambiguous'
from public.partner p
where p.payment_terms is not null and btrim(p.payment_terms) <> '';

-- 1b. deterministic mapping (exact normalized matches ONLY; a mapped term is applied only
-- when the resulting row is already canonical — otherwise the row stays grandfathered and
-- its review record stays 'ambiguous'; nothing is guessed, no value is deleted)
with mapping (norm, code) as (values
  ('PREPAID', 'full_prepayment'), ('PREPAYMENT', 'full_prepayment'), ('FULLPREPAYMENT', 'full_prepayment'),
  ('UPONARRIVAL', 'upon_arrival'), ('ARRIVAL', 'upon_arrival'),
  ('5050', 'split_50_50'), ('50AFTERDEPARTURE', 'split_50_50'))
update public.partner p
   set payment_term_code = m.code
  from mapping m
 where p.payment_terms is not null and btrim(p.payment_terms) <> ''
   and private.geo_normalize(p.payment_terms) = m.norm
   and p.credit_days is null;                       -- canonical for all three non-credit terms

-- credit with days already on the row: exact 'CREDIT' + credit_days > 0
update public.partner p
   set payment_term_code = 'credit'
 where p.payment_terms is not null
   and private.geo_normalize(p.payment_terms) = 'CREDIT'
   and p.credit_days is not null and p.credit_days > 0;

-- credit-N / credit N days: extract N from the normalized token (deterministic pattern)
update public.partner p
   set payment_term_code = 'credit',
       credit_days = (regexp_match(private.geo_normalize(p.payment_terms), '^CREDIT([0-9]+)(DAYS)?$'))[1]::int
 where p.payment_terms is not null
   and private.geo_normalize(p.payment_terms) ~ '^CREDIT[0-9]+(DAYS)?$'
   and (regexp_match(private.geo_normalize(p.payment_terms), '^CREDIT([0-9]+)(DAYS)?$'))[1]::int > 0;

-- upon_arrival Cash default for freshly mapped rows with a blank method (LEG-003)
update public.partner
   set payment_method = 'Cash'
 where payment_term_code = 'upon_arrival'
   and (payment_method is null or btrim(payment_method) = '');

-- 1c. flip review records to 'mapped' where the deterministic mapping succeeded
update public.partner_migration_review r
   set classification = 'mapped'
  from public.partner p
 where r.partner_id = p.id and r.field = 'payment_terms' and p.payment_term_code is not null;

-- 1d. drop the retired free-text column (originals live in partner_migration_review)
alter table public.partner drop column if exists payment_terms;

-- 1e. durable canonical-shape CHECKs (valid for every post-backfill row incl. grandfathered)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'partner_payment_term_chk') then
    alter table public.partner add constraint partner_payment_term_chk check (
      payment_term_code is null or (case payment_term_code
        when 'full_prepayment' then credit_days is null
        when 'upon_arrival'    then credit_days is null and prepayment_days_before_arrival is null
        when 'split_50_50'     then credit_days is null
        when 'credit'          then credit_days is not null and credit_days > 0 and prepayment_days_before_arrival is null
        else false end));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'partner_prepay_days_nonneg_chk') then
    alter table public.partner add constraint partner_prepay_days_nonneg_chk
      check (prepayment_days_before_arrival is null or prepayment_days_before_arrival >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'partner_credit_days_positive_chk') then
    alter table public.partner add constraint partner_credit_days_positive_chk
      check (credit_days is null or credit_days > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'partner_payment_method_len_chk') then
    alter table public.partner add constraint partner_payment_method_len_chk
      check (payment_method is null or length(payment_method) <= 60);
  end if;
end $$;


-- ─────────────── 2. Payment transition guard (FINAL §4 — every writer, no uid escape) ───────────────
create or replace function private.partner_payment_policy_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  -- normalize the method label first: trim; empty -> NULL (safe normalization, not deletion)
  new.payment_method := nullif(btrim(coalesce(new.payment_method, '')), '');

  if tg_op = 'UPDATE'
     and (new.payment_term_code, new.payment_method, new.prepayment_days_before_arrival, new.credit_days)
         is not distinct from
         (old.payment_term_code, old.payment_method, old.prepayment_days_before_arrival, old.credit_days) then
    return new;  -- byte-equivalent tuple: grandfathered rows stay editable for unrelated fields
  end if;

  -- a NULL term can never carry term-specific values (stale legacy shape is not recreatable)
  if new.payment_term_code is null
     and (new.credit_days is not null or new.prepayment_days_before_arrival is not null) then
    raise exception 'PARTNER_PAYMENT_STALE_SHAPE' using errcode = 'check_violation';
  end if;

  -- the single approved silent default (LEG-003): upon_arrival with a blank method -> Cash;
  -- a non-empty method is NEVER overwritten or normalized to Cash.
  if new.payment_term_code = 'upon_arrival' and new.payment_method is null then
    new.payment_method := 'Cash';
  end if;

  -- everything else (term-specific shapes, unknown codes, negative days) is enforced by the
  -- durable CHECK constraints — contradictions are rejected, values are never deleted.
  return new;
end $$;

drop trigger if exists partner_payment_policy_guard on public.partner;
create trigger partner_payment_policy_guard
  before insert or update of payment_term_code, payment_method, prepayment_days_before_arrival, credit_days
  on public.partner
  for each row execute function private.partner_payment_policy_guard();


-- ─────────────── 3. Reservation payment snapshot + return_home_date ───────────────
alter table public.reservation
  add column if not exists payment_term_code text,
  add column if not exists payment_method text,
  add column if not exists prepayment_days_before_arrival int,
  add column if not exists credit_days int,
  add column if not exists return_home_date date;

do $$ begin
  -- CANONICAL complete rule (owner correction 2026-07-17): the Reservation snapshot has
  -- NO grandfather escape — the columns are introduced by S1, every existing row starts
  -- empty, so a NULL term may NEVER carry term-specific values (unlike partner, where
  -- legacy grandfathered rows exist and the transition guard handles them). Payment
  -- method stays independent of the term per the approved model.
  if not exists (select 1 from pg_constraint where conname = 'reservation_payment_term_chk') then
    alter table public.reservation add constraint reservation_payment_term_chk check (
      case
        when payment_term_code is null
          then credit_days is null and prepayment_days_before_arrival is null
        when payment_term_code = 'full_prepayment'
          then credit_days is null
        when payment_term_code = 'upon_arrival'
          then credit_days is null and prepayment_days_before_arrival is null
        when payment_term_code = 'split_50_50'
          then credit_days is null
        when payment_term_code = 'credit'
          then credit_days is not null and credit_days > 0 and prepayment_days_before_arrival is null
        else false
      end);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reservation_prepay_days_nonneg_chk') then
    alter table public.reservation add constraint reservation_prepay_days_nonneg_chk
      check (prepayment_days_before_arrival is null or prepayment_days_before_arrival >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reservation_credit_days_positive_chk') then
    alter table public.reservation add constraint reservation_credit_days_positive_chk
      check (credit_days is null or credit_days > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reservation_payment_method_len_chk') then
    alter table public.reservation add constraint reservation_payment_method_len_chk
      check (payment_method is null or length(payment_method) <= 60);
  end if;
end $$;

-- Deterministic snapshot backfill ONLY: copy the (just-normalized) partner policy where it
-- exists — documented as a migration snapshot (staging inventory: every partner policy is
-- EMPTY, so this is a no-op there). return_home_date is NEVER backfilled from anything
-- (LEG-004: not from end_date, quotation dates, checkout or release fields) — it stays NULL.
update public.reservation r
   set payment_term_code              = p.payment_term_code,
       payment_method                 = p.payment_method,
       prepayment_days_before_arrival = p.prepayment_days_before_arrival,
       credit_days                    = p.credit_days
  from public.partner p
 where r.partner_id = p.id
   and p.payment_term_code is not null
   and r.payment_term_code is null;


-- ─────────────── 4. Reservation audit architecture (FINAL §4 correction 3) ───────────────
-- 4a. reservation-dedicated capture: 0036 payload MINUS `snapshot` MINUS `payment_method`
-- text (bank-detail-safe; a method change is recorded as payment_method_changed=true).
-- private.audit_capture() itself is untouched — the other 0036 tables keep using it.
create or replace function private.reservation_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_tenant uuid; v_row uuid; v_before jsonb; v_after jsonb; v_reason text;
begin
  if (tg_op = 'DELETE') then
    v_tenant := old.tenant_id; v_row := old.id;
    v_before := to_jsonb(old) - 'snapshot' - 'payment_method'; v_after := null;
  elsif (tg_op = 'UPDATE') then
    v_tenant := new.tenant_id; v_row := new.id;
    v_before := to_jsonb(old) - 'snapshot' - 'payment_method';
    v_after  := to_jsonb(new) - 'snapshot' - 'payment_method';
    if v_before = v_after and new.payment_method is not distinct from old.payment_method then
      return new;   -- nothing meaningful changed (0036 semantics preserved)
    end if;
    if new.payment_method is distinct from old.payment_method then
      v_after := v_after || jsonb_build_object('payment_method_changed', true);
    end if;
  else -- INSERT
    v_tenant := new.tenant_id; v_row := new.id;
    v_before := null; v_after := to_jsonb(new) - 'snapshot' - 'payment_method';
  end if;
  v_reason := nullif(current_setting('audit.reason', true), '');
  insert into public.audit_log(tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
  values (v_tenant, auth.uid(), tg_table_name, v_row, tg_op, v_before, v_after, v_reason);
  if (tg_op = 'DELETE') then return old; else return new; end if;
end $$;

-- 4b. dedicated Return-home capture — payload EXACTLY three keys (owner mandate; no
-- audit_event, no snapshot, no policy fields; actor/timestamp/action/row in columns).
create or replace function private.reservation_return_home_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.return_home_date is not distinct from old.return_home_date then return new; end if;
  insert into public.audit_log(tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
  values (new.tenant_id, auth.uid(), tg_table_name, new.id, tg_op, null,
          jsonb_build_object('reservation_id', new.id,
                             'old_return_home_date', old.return_home_date,
                             'new_return_home_date', new.return_home_date),
          nullif(current_setting('audit.reason', true), ''));
  return new;
end $$;

-- 4c. mixed-update guard: ONLY updated_at may accompany a return_home_date change.
-- `snapshot` is NOT excluded (a return_home+snapshot write would bypass the generic audit).
create or replace function private.reservation_return_home_mixed_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.return_home_date is distinct from old.return_home_date
     and (to_jsonb(old) - 'return_home_date' - 'updated_at')
         is distinct from
         (to_jsonb(new) - 'return_home_date' - 'updated_at') then
    raise exception 'RESERVATION_RETURN_HOME_MIXED_UPDATE' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- 4d. trigger split (0036 files untouched; only the reservation trigger set is replaced)
drop trigger if exists audit_reservation on public.reservation;
drop trigger if exists audit_reservation_write on public.reservation;
drop trigger if exists audit_reservation_update on public.reservation;
drop trigger if exists audit_reservation_return_home on public.reservation;
drop trigger if exists reservation_return_home_guard on public.reservation;

create trigger reservation_return_home_guard
  before update on public.reservation
  for each row execute function private.reservation_return_home_mixed_guard();
create trigger audit_reservation_write
  after insert or delete on public.reservation
  for each row execute function private.reservation_audit_capture();
create trigger audit_reservation_update
  after update on public.reservation
  for each row
  when (old.return_home_date is not distinct from new.return_home_date)
  execute function private.reservation_audit_capture();
create trigger audit_reservation_return_home
  after update of return_home_date on public.reservation
  for each row execute function private.reservation_return_home_audit_capture();


-- ─────────────── 5. S1 partner capture v2 — strict superset of the 0069 v1 ───────────────
-- Adds partner_payment_changed / partner_profile_changed; lifecycle + geography events and
-- their exact key sets stay byte-identical to State A. Trigger surface widens to the four
-- payment columns. Method TEXT never enters a payload — only payment_method_changed.
create or replace function private.partner_s1_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_reason text; v_geo boolean; v_pay boolean; v_payload jsonb; v_event text;
begin
  v_reason := nullif(current_setting('audit.reason', true), '');
  if tg_op = 'INSERT' then
    insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
    values (new.tenant_id, auth.uid(), tg_table_name, new.id, tg_op, null,
            private.partner_audit_redact(to_jsonb(new)) || jsonb_build_object('audit_event', 'partner_created'),
            v_reason);
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
    values (old.tenant_id, auth.uid(), tg_table_name, old.id, tg_op,
            private.partner_audit_redact(to_jsonb(old)) || jsonb_build_object('audit_event', 'partner_deleted'),
            null, v_reason);
    return old;
  end if;

  v_geo := (new.country_code, new.city_id) is distinct from (old.country_code, old.city_id);
  v_pay := (new.payment_term_code, new.prepayment_days_before_arrival, new.credit_days)
             is distinct from
           (old.payment_term_code, old.prepayment_days_before_arrival, old.credit_days)
        or new.payment_method is distinct from old.payment_method;
  if not v_geo and not v_pay then return new; end if;   -- echoed unchanged SET entries

  v_event := case when v_geo and v_pay then 'partner_profile_changed'
                  when v_geo then 'partner_geography_changed'
                  else 'partner_payment_changed' end;
  v_payload := jsonb_build_object('audit_event', v_event, 'tenant_id', new.tenant_id, 'office_id', new.office_id);
  if v_geo then
    v_payload := v_payload || jsonb_build_object(
      'old_country_code', old.country_code, 'new_country_code', new.country_code,
      'old_city_id', old.city_id, 'new_city_id', new.city_id);
  end if;
  if v_pay then
    v_payload := v_payload || jsonb_build_object(
      'old_payment_term_code', old.payment_term_code, 'new_payment_term_code', new.payment_term_code,
      'old_prepayment_days', old.prepayment_days_before_arrival, 'new_prepayment_days', new.prepayment_days_before_arrival,
      'old_credit_days', old.credit_days, 'new_credit_days', new.credit_days,
      'payment_method_changed', new.payment_method is distinct from old.payment_method);
  end if;
  if v_geo and v_pay then
    v_payload := v_payload || jsonb_build_object('geography_changed', true, 'payment_changed', true);
  end if;
  insert into public.audit_log (tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
  values (new.tenant_id, auth.uid(), tg_table_name, new.id, tg_op, null, v_payload, v_reason);
  return new;
end $$;

drop trigger if exists audit_partner_s1 on public.partner;
create trigger audit_partner_s1
  after insert or delete or update of
    country_code, city_id, payment_term_code, payment_method, prepayment_days_before_arrival, credit_days
  on public.partner
  for each row execute function private.partner_s1_audit_capture();


-- ─────────────── 6. Least-privilege EXECUTE hardening (FINAL §9) ───────────────
-- partner_s1_audit_capture was CREATE OR REPLACEd — its 0069 revokes are preserved by
-- design; the four NEW functions are trigger-/internal-only.
revoke all on function private.partner_payment_policy_guard() from public, anon, authenticated;
revoke all on function private.reservation_audit_capture() from public, anon, authenticated;
revoke all on function private.reservation_return_home_audit_capture() from public, anon, authenticated;
revoke all on function private.reservation_return_home_mixed_guard() from public, anon, authenticated;

commit;
