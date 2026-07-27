-- 0078_reservation_hold_lines.sql
-- Spec Pack S3e-1 — Hotel hold LINES (room-type dimension + stored lifecycle + partial release).
--
-- ADDITIVE, forward-only. RLS is DELIBERATELY UNCHANGED: public.reservation_hold keeps its two
-- existing can_see policies exactly as before. The RLS tightening (write -> can_manage) is pinned
-- in FIVE application source files (policySpec.ts x3, moneyWriteSpec.ts, moneyWriteSpec.test.ts)
-- and therefore belongs to S3e-2 together with its code change — never to a lone migration.
--
-- APPLY-BEFORE-MERGE CONTRACT (the governing constraint of this whole file):
--   this migration is applied to production BEFORE the new app code is merged/deployed, so the
--   CURRENTLY DEPLOYED app must keep working against the NEW schema during the apply -> merge
--   window. Consequences, all deliberate:
--     * every new column is nullable or has a default — no bare NOT NULL;
--     * NO unique constraint (a legacy duplicate would break the old "add hold" button);
--     * NO trigger that rejects anything the old app already writes;
--     * the legacy boolean column `confirmed` is NOT dropped — the old app still reads and writes
--       it (holdActions.ts update allow-list + deriveOptionRelease);
--     * NO RLS change.
--
-- OWNER DECISIONS BAKED IN (S3e answers, 2026-07-27):
--   Q-a  block_archived_edit : DEFERRED to S3e-2 (needs app code/actions/tests). NOT in 0078.
--   Q-b  Baku-time deadlines : the Baku-time semantics ARE correct for KARVEN, but they are NOT
--                              solved here. "Today" is used far beyond hotel holds, so this is a
--                              separate app-wide time-zone hardening task; a DB-local fix inside
--                              0078 would only be partial and would hide the real gap.
--   Q-c  audit trigger       : INCLUDED — and the reason is recorded explicitly, per owner:
--                              (1) public.reservation_hold is EMPTY in production (0 rows), so
--                                  attaching an audit trigger cannot flood public.audit_log and
--                                  cannot change the behaviour of any existing row;
--                              (2) it reuses the EXISTING generic private.audit_capture() function
--                                  and the EXISTING public.audit_log table — this migration adds
--                                  NO new audit infrastructure;
--                              (3) it closes a REAL present-day gap: deleteHold() in
--                                  src/app/reservations/holdActions.ts performs a HARD DELETE with
--                                  no trace at all. After 0078 a deleted hold leaves a DELETE row
--                                  in public.audit_log.
--                              This trigger is verified explicitly as step (f) of the post-apply
--                              VERIFICATION PLAN at the tail of this file.
--
-- OUT OF SCOPE — deliberately absent, do NOT add here:
--   * restaurant working-days — REJECTED by the owner; must not appear in any KARVEN design;
--   * unique(reservation_id, supplier_id/hotel_name, room_type) — not for alpha (Q11);
--   * a `confirmed` <-> `status` synchronising trigger — the one-time data alignment belongs to
--     S3e-2's own migration, AFTER the new app code is deployed;
--   * the Q9 default release-deadline rule — an APP rule, not a DB trigger;
--   * expired holds must NOT auto-cancel — there is deliberately no scheduler/trigger for it.
--
-- SAFETY OF DEFAULTS: public.reservation_hold holds 0 rows in production and 2 rows on staging.
-- Staging is therefore the stronger test bed for the `not null default` columns and is validated
-- FIRST. No backfill with guessed values is performed anywhere.

begin;

set local lock_timeout      = '5s';
set local statement_timeout = '60s';

-- 1) hold-line dimension: room type --------------------------------------------------------
alter table public.reservation_hold
  add column if not exists room_type text not null default 'other';
alter table public.reservation_hold
  drop constraint if exists reservation_hold_room_type_check;
alter table public.reservation_hold
  add  constraint reservation_hold_room_type_check
  check (room_type in ('sngl','dbl','twn','dbl_exb','trpl','other'));

-- 2) hold lifecycle: STORED status only ----------------------------------------------------
--    stored   : requested | held | released | cancelled
--    computed : expired / due_soon / partially_released  -> APP-SIDE ONLY, never stored, so a
--               passing deadline can never silently mutate a row (owner: no auto-cancel).
alter table public.reservation_hold
  add column if not exists status text not null default 'requested';
alter table public.reservation_hold
  drop constraint if exists reservation_hold_status_check;
alter table public.reservation_hold
  add  constraint reservation_hold_status_check
  check (status in ('requested','held','released','cancelled'));

-- 3) partial release -----------------------------------------------------------------------
alter table public.reservation_hold
  add column if not exists rooms_released integer not null default 0;
alter table public.reservation_hold
  drop constraint if exists reservation_hold_rooms_released_nonneg;
alter table public.reservation_hold
  add  constraint reservation_hold_rooms_released_nonneg
  check (rooms_released >= 0);
alter table public.reservation_hold
  drop constraint if exists reservation_hold_rooms_released_le_rooms;
alter table public.reservation_hold
  add  constraint reservation_hold_rooms_released_le_rooms
  check (rooms_released <= rooms);
-- NOTE: reservation_hold_rooms_nonneg (rooms >= 0) ALREADY EXISTS — deliberately untouched.

-- 4) optional per-hold stay dates (Q12) ----------------------------------------------------
--    Both nullable: a hold line normally inherits the reservation's stay dates; these columns
--    exist only for the split-stay case and stay empty otherwise.
alter table public.reservation_hold add column if not exists check_in  date;
alter table public.reservation_hold add column if not exists check_out date;
alter table public.reservation_hold
  drop constraint if exists reservation_hold_stay_dates_ordered;
alter table public.reservation_hold
  add  constraint reservation_hold_stay_dates_ordered
  check (check_out is null or check_in is null or check_out >= check_in);

-- 5) audit columns -------------------------------------------------------------------------
alter table public.reservation_hold
  add column if not exists updated_at timestamptz not null default now();
alter table public.reservation_hold
  add column if not exists updated_by uuid;
alter table public.reservation_hold
  drop constraint if exists reservation_hold_updated_by_fkey;
alter table public.reservation_hold
  add  constraint reservation_hold_updated_by_fkey
  foreign key (updated_by) references auth.users(id);
create index if not exists ix_reservation_hold_updated_by
  on public.reservation_hold (updated_by);

-- 6) integrity + user-context trigger ------------------------------------------------------
--    Mirrors the EXISTING private.core3a_assignment_biu() pattern (same derive-from-reservation
--    rule, same security definer + pinned search_path). Two deliberate additions over that
--    template: it also stamps updated_by, and it makes the creation facts immutable on UPDATE.
--    It rejects NOTHING that the currently deployed app writes.
create or replace function private.reservation_hold_biu()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare r record;
begin
  select tenant_id, office_id into r
    from public.reservation
   where id = new.reservation_id;

  if not found then
    raise exception 'S3E: reservation % not found', new.reservation_id
      using errcode = 'foreign_key_violation';
  end if;

  new.tenant_id := r.tenant_id;   -- derived from the reservation, never trusted from the client
  new.office_id := r.office_id;   -- derived from the reservation, never trusted from the client

  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);

  if tg_op = 'INSERT' then
    if new.created_by is null then
      new.created_by := auth.uid();
    end if;
  else
    new.created_by := old.created_by;   -- creation facts are immutable
    new.created_at := old.created_at;
  end if;

  return new;
end
$function$;

drop trigger if exists reservation_hold_biu on public.reservation_hold;
create trigger reservation_hold_biu
  before insert or update on public.reservation_hold
  for each row execute function private.reservation_hold_biu();

-- 7) audit trail — owner decision Q-c (rationale in the header, verified as step (f) below).
--    Reuses the EXISTING generic capture function; no new audit infrastructure is created here.
drop trigger if exists audit_reservation_hold on public.reservation_hold;
create trigger audit_reservation_hold
  after insert or delete or update on public.reservation_hold
  for each row execute function private.audit_capture();

-- 8) post-conditions — fail loudly inside the transaction rather than half-apply -----------
do $chk$
declare n int;
begin
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'reservation_hold'
     and column_name in ('room_type','status','rooms_released',
                         'check_in','check_out','updated_at','updated_by');
  if n <> 7 then raise exception '0078: expected 7 new columns, found %', n; end if;

  select count(*) into n from pg_constraint
   where conrelid = 'public.reservation_hold'::regclass
     and conname in ('reservation_hold_rooms_nonneg',
                     'reservation_hold_room_type_check',
                     'reservation_hold_status_check',
                     'reservation_hold_rooms_released_nonneg',
                     'reservation_hold_rooms_released_le_rooms',
                     'reservation_hold_stay_dates_ordered',
                     'reservation_hold_updated_by_fkey');
  if n <> 7 then raise exception '0078: expected 7 named constraints, found %', n; end if;

  select count(*) into n from pg_trigger
   where tgrelid = 'public.reservation_hold'::regclass and not tgisinternal
     and tgname in ('reservation_hold_biu','audit_reservation_hold');
  if n <> 2 then raise exception '0078: expected 2 triggers, found %', n; end if;

  if not exists (select 1 from pg_indexes
                  where schemaname = 'public' and tablename = 'reservation_hold'
                    and indexname = 'ix_reservation_hold_updated_by')
  then raise exception '0078: ix_reservation_hold_updated_by missing'; end if;

  -- RLS must be BYTE-FOR-BYTE unchanged by this migration (tightening belongs to S3e-2).
  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'reservation_hold'
     and qual like '%auth_can_see_office%';
  if n <> 2 then
    raise exception '0078: reservation_hold RLS must remain 2 can_see policies, found %', n;
  end if;

  -- The deployed app still reads and writes `confirmed` during the apply -> merge window.
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'reservation_hold'
                    and column_name = 'confirmed')
  then raise exception '0078: legacy column confirmed must NOT be dropped'; end if;
end
$chk$;

commit;

-- ==========================================================================================
-- POST-APPLY VERIFICATION PLAN (READ-ONLY except where a step is marked NEGATIVE)
-- Run on staging first. On production run steps (a)-(g) read-only only; the NEGATIVE probes
-- are staging-only because they would write rows.
--
--  (a) columns    : 7 new columns present, all nullable-or-defaulted, `confirmed` still there
--                   select column_name, is_nullable, column_default
--                     from information_schema.columns
--                    where table_schema='public' and table_name='reservation_hold'
--                    order by ordinal_position;
--
--  (b) constraints: the 6 new named constraints + the pre-existing reservation_hold_rooms_nonneg
--                   select conname, pg_get_constraintdef(oid) from pg_constraint
--                    where conrelid='public.reservation_hold'::regclass order by conname;
--
--  (c) triggers   : exactly 2 non-internal triggers
--                   select tgname from pg_trigger
--                    where tgrelid='public.reservation_hold'::regclass and not tgisinternal;
--
--  (d) RLS        : still exactly 2 can_see policies, definitions unchanged
--                   select policyname, cmd, qual, with_check from pg_policies
--                    where schemaname='public' and tablename='reservation_hold';
--
--  (e) index      : ix_reservation_hold_updated_by exists
--                   select indexname, indexdef from pg_indexes
--                    where schemaname='public' and tablename='reservation_hold';
--
--  (f) AUDIT TRIGGER — the explicit owner-required check for decision Q-c.
--      f1 the trigger is attached and points at the EXISTING generic capture function:
--         select t.tgname, p.proname, pg_get_triggerdef(t.oid)
--           from pg_trigger t join pg_proc p on p.oid = t.tgfoid
--          where t.tgrelid='public.reservation_hold'::regclass and not t.tgisinternal
--            and t.tgname='audit_reservation_hold';
--         -> proname MUST be 'audit_capture' (no new audit function was introduced).
--      f2 STAGING NEGATIVE/POSITIVE probe — insert, update, then delete one throwaway hold and
--         confirm public.audit_log gained INSERT + UPDATE + DELETE rows for table_name
--         'reservation_hold', i.e. the hard-delete-without-trace gap is closed:
--         select action, count(*) from public.audit_log
--          where table_name='reservation_hold' group by action;
--      f3 PRODUCTION is read-only for this step: run f1 only. Do NOT write probe rows to
--         production. reservation_hold is expected to stay at 0 rows after the apply.
--
--  (g) ledger     : supabase_migrations.schema_migrations gains exactly one new row whose name
--                   is 0078_reservation_hold_lines, and nothing else moved.
--
--  NEGATIVE probes (STAGING ONLY — each MUST be rejected by the database):
--    n1  update ... set status         = 'expired'   -> reservation_hold_status_check
--    n2  update ... set rooms_released = rooms + 1   -> reservation_hold_rooms_released_le_rooms
--    n3  update ... set rooms_released = -1          -> reservation_hold_rooms_released_nonneg
--    n4  update ... set room_type      = 'suite'     -> reservation_hold_room_type_check
--    n5  update ... set check_out = check_in - 1     -> reservation_hold_stay_dates_ordered
--    n6  insert with a FOREIGN tenant_id/office_id   -> silently REWRITTEN by the biu trigger to
--                                                       the reservation's own tenant/office
--    n7  update ... set created_by = <other uuid>    -> silently REVERTED to the original
-- ==========================================================================================

-- ==========================================================================================
-- ROLLBACK BLOCK — INTENTIONALLY COMMENTED OUT, NEVER EXECUTED BY THIS MIGRATION.
--
-- Project policy is FORWARD-ONLY. This block is a rollback AID on top of the REQUIRED
-- backup/restore path — never a substitute for it. A production apply is gated on verified
-- backup evidence FIRST; only then may this aid be considered.
--
-- Reverse order: triggers -> function -> index -> the 6 NEW constraints -> the 7 NEW columns.
-- reservation_hold_rooms_nonneg is PRE-EXISTING — do NOT drop it.
--
-- drop trigger if exists audit_reservation_hold on public.reservation_hold;
-- drop trigger if exists reservation_hold_biu   on public.reservation_hold;
-- drop function if exists private.reservation_hold_biu();
-- drop index if exists public.ix_reservation_hold_updated_by;
-- alter table public.reservation_hold
--   drop constraint if exists reservation_hold_updated_by_fkey,
--   drop constraint if exists reservation_hold_stay_dates_ordered,
--   drop constraint if exists reservation_hold_rooms_released_le_rooms,
--   drop constraint if exists reservation_hold_rooms_released_nonneg,
--   drop constraint if exists reservation_hold_status_check,
--   drop constraint if exists reservation_hold_room_type_check;
-- alter table public.reservation_hold
--   drop column if exists updated_by,
--   drop column if exists updated_at,
--   drop column if exists check_out,
--   drop column if exists check_in,
--   drop column if exists rooms_released,
--   drop column if exists status,
--   drop column if exists room_type;
-- ==========================================================================================
