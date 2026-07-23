-- ============================================================================
-- 0074 — Direct reservation DRAFT lifecycle + guarded discard
-- MIGRATION GATE: forward-only; apply to production BEFORE merging the app PR
-- (the app starts writing status='draft', which the current CHECK would reject).
--
-- WHAT
--   1) reservation.status gains 'draft' — the setup state every DIRECT reservation now
--      starts in (quote conversion still creates 'option'; the quote flow is untouched).
--      + reservation_draft_direct_only CHECK: only direct (quotation_id IS NULL) rows may
--        ever hold status='draft'.
--      + private.auth_can_edit_money (0055) gets a draft arm: while status='draft' the
--        start-date money-lock does not apply (backfilled past-dated drafts stay editable
--        by their author; finalize restores the normal lock). App twin: phase.ts.
--   2) The live reservation_write policy (FOR ALL; office scope from 0066_office_tree_scope
--      via private.auth_can_manage_office — it silently included DELETE with full child
--      CASCADE for any office member) is replaced:
--        * insert / update policies reproduce the LIVE 0066 write semantics EXACTLY
--          (tenant + private.auth_can_manage_office(office_id)) — NOT the older flat 0009
--          predicate; a prod pre-apply gate caught that 0066 had superseded 0009;
--        * table-level DELETE privilege is REVOKED from authenticated/anon entirely, so a
--          raw PostgREST .delete() is impossible (no policy race, no TOCTOU window).
--   3) The ONLY delete path is the RPC discard_direct_draft_reservation() — SECURITY
--      DEFINER (deliberate, documented exception like the private.auth_* helpers in 0055:
--      the caller has no DELETE privilege at all, so the function must act as owner).
--      It re-checks EVERYTHING inside one serialized transaction:
--        * caller scope EXACT mirror of the write policy (tenant + private.auth_can_manage_office),
--          finance excluded (authoring stays read-only for finance);
--        * reservation is DIRECT (quotation_id IS NULL) and still status='draft';
--        * ZERO child rows across ALL 14 cascade-child tables, checked AS OWNER via
--          private.reservation_has_children() — caller RLS can hide cross-office child
--          rows (e.g. co-work segments), so an INVOKER check would be blind; the owner
--          check is not (review finding, fixed);
--        * pg_advisory_xact_lock on the SAME key family 0073's service-line RPCs use, plus
--          FOR UPDATE on the reservation row — a concurrent line-add, finalize or second
--          discard serializes instead of racing.
--      Deletes are captured by the existing audit trigger (0070: audit_reservation_write
--      AFTER INSERT OR DELETE) — a discard leaves an audit_log row (audit_log.row_id is a
--      plain uuid, no FK — the trail survives the delete).
--
-- NOTE on finance: the recreated insert/update policies keep the LIVE 0066 write semantics
-- (private.auth_can_manage_office; finance inside a manageable office can technically raw-write
-- reservation rows — the app-level authoring block remains app-side). This migration does not
-- change that — it only makes DELETE impossible outside the guarded RPC.
--
-- ROLLBACK BLOCK (reverse-DDL — an aid only; the verified backup/restore path is the gate):
--   -- restore the 0055 helper body (no draft arm):
--   create or replace function private.auth_can_edit_money(p_reservation_id uuid)
--   returns boolean language sql stable security definer set search_path to 'public' as $$
--     select private.auth_role() = any (array['admin','master','finance'])
--         or not exists (
--              select 1 from public.reservation r
--               where r.id = p_reservation_id
--                 and (r.status in ('in_operation','completed','archived')
--                      or coalesce(r.start_date <= current_date, false)));
--   $$;
--   alter table public.reservation drop constraint reservation_draft_direct_only;
--   drop function if exists public.discard_direct_draft_reservation(uuid);
--   drop function if exists private.reservation_has_children(uuid);
--   grant delete on public.reservation to authenticated, anon;  -- faithful restore (PUBLIC held no grant)
--   drop policy if exists reservation_update on public.reservation;
--   drop policy if exists reservation_insert on public.reservation;
--   create policy reservation_write on public.reservation for all
--     using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id))
--     with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id));
--   alter table public.reservation drop constraint reservation_status_check;
--   alter table public.reservation add constraint reservation_status_check
--     check (status in ('option','confirmed','in_operation','completed','cancelled','archived'));
--   -- NOTE: the constraint step is only safe while no row has status='draft'.
-- ============================================================================
begin;
set local lock_timeout = '5s';  -- never queue app traffic behind the ALTER for long

-- ── 1. status CHECK: add 'draft' (existing rows untouched) ──────────────────
-- No IF EXISTS: if production's constraint name ever drifted, fail LOUDLY here
-- instead of silently leaving a second, stricter CHECK in place.
alter table public.reservation drop constraint reservation_status_check;
alter table public.reservation add constraint reservation_status_check
  check (status in ('draft','option','confirmed','in_operation','completed','cancelled','archived'));

-- assert: exactly one constraint NAMED reservation_status_check remains and it permits 'draft'.
-- Deliberately name-exact: a substring match on "status" would false-positive on the table's
-- OTHER checks (0061: reservation_rooming_status_chk) and abort the whole apply.
do $$
declare v_n int; v_def text; v_enum_checks int;
begin
  select count(*), min(pg_get_constraintdef(oid)) into v_n, v_def
    from pg_constraint
   where conrelid = 'public.reservation'::regclass and contype = 'c'
     and conname = 'reservation_status_check';
  if v_n <> 1 then
    raise exception '0074 assert: expected exactly 1 reservation_status_check, found %', v_n;
  end if;
  if v_def not ilike '%''draft''%' then
    raise exception '0074 assert: reservation_status_check does not permit draft: %', v_def;
  end if;
  -- and no stale, DIFFERENTLY-NAMED status-enum CHECK may linger (it would silently keep
  -- rejecting 'draft' after merge). pg_get_constraintdef renders IN-lists as "(status = ANY";
  -- the leading '(' cannot match "(rooming_status = ANY" or "(status <> 'draft'".
  select count(*) into v_enum_checks
    from pg_constraint
   where conrelid = 'public.reservation'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%(status = ANY%';
  if v_enum_checks <> 1 then
    raise exception '0074 assert: expected exactly 1 status-enum CHECK, found %', v_enum_checks;
  end if;
end $$;

-- 'draft' is a DIRECT-only state: a quote-based reservation may never be (or become) a draft.
-- Safe on existing data: 'draft' did not exist before this migration, so no row can violate it.
alter table public.reservation add constraint reservation_draft_direct_only
  check (status <> 'draft' or quotation_id is null);

-- ── 1b. money-phase helper: DRAFT never date-locks (backfill rule) ──────────
-- 0055's body locks regular/supervisor once start_date <= current_date. A BACKFILLED direct
-- draft (past dates are legal) would be born money-locked for the very person entering it —
-- they could not even add service lines (0073 policies call this helper). While a reservation
-- is still 'draft' the tour has NOT operationally started, so the date arm now skips drafts.
-- After finalize (draft → option) the normal date lock applies again, unchanged.
-- App twin: tourStarted() in src/lib/reservation/phase.ts gains the same draft exemption.
-- CREATE OR REPLACE preserves the function's existing ACLs; only the body changes.
create or replace function private.auth_can_edit_money(p_reservation_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select private.auth_role() = any (array['admin','master','finance'])
      or not exists (
           select 1 from public.reservation r
            where r.id = p_reservation_id
              and (r.status in ('in_operation','completed','archived')
                   or (r.status <> 'draft' and coalesce(r.start_date <= current_date, false))));
$$;

-- ── 2. split the FOR ALL write policy (INSERT/UPDATE); DELETE becomes RPC-only ─────
-- Office scope is the LIVE predicate from 0066_office_tree_scope —
-- private.auth_can_manage_office(office_id) — reproduced EXACTLY, so this split changes
-- NOTHING about WHO may insert/update a reservation (admin: any office; master/supervisor:
-- own office + managed subtree; regular/finance: own office). A prod pre-apply gate caught
-- that 0066 had already superseded the older flat 0009 predicate this migration first used.
drop policy if exists reservation_write on public.reservation;

create policy reservation_insert on public.reservation for insert
  with check (tenant_id = private.auth_tenant_id()
         and private.auth_can_manage_office(office_id));

create policy reservation_update on public.reservation for update
  using (tenant_id = private.auth_tenant_id()
         and private.auth_can_manage_office(office_id))
  with check (tenant_id = private.auth_tenant_id()
         and private.auth_can_manage_office(office_id));

-- raw DELETE is now impossible for API USER roles (anon/authenticated/public) — the guarded
-- RPC below is the only path. service_role, as always, bypasses RLS and keeps table rights.
revoke delete on public.reservation from public, authenticated, anon;

-- ── 3. owner-eyes emptiness check (caller RLS must NOT blind the guard) ─────
create or replace function private.reservation_has_children(p_reservation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.reservation_service_line         x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.reservation_cost                 x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.invoice                          x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.payment                          x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.traveler                         x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.itinerary_day                    x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.reservation_hold                 x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.optional_tour                    x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.guide_cash                       x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.reservation_commission           x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.reservation_segment              x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.reservation_note                 x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.reservation_supplier_category    x where x.reservation_id = p_reservation_id)
      or exists (select 1 from public.reservation_supplier_assignment  x where x.reservation_id = p_reservation_id);
$$;
revoke all on function private.reservation_has_children(uuid) from public, anon, authenticated;

-- ── 4. guarded discard RPC — the single delete path ─────────────────────────
-- SECURITY DEFINER by necessity (API roles hold no DELETE privilege); every scope check the
-- old policy would have made is therefore re-implemented explicitly below, plus the draft /
-- direct / emptiness guards. auth.* helpers behave identically under definer (0055 pattern).
create or replace function public.discard_direct_draft_reservation(p_reservation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_r record;
begin
  if auth.uid() is null then raise exception 'Not found or not permitted.'; end if;

  -- SAME key family as 0073's service-line RPCs → a concurrent line-add serializes with us
  perform pg_advisory_xact_lock(hashtextextended('reservation_service_line:' || p_reservation_id::text, 0));

  select * into v_r from public.reservation where id = p_reservation_id for update;
  if not found then raise exception 'Not found or not permitted.'; end if;

  -- caller scope: EXACT mirror of the LIVE write policy (0066) — tenant match +
  -- private.auth_can_manage_office(office_id) — with finance excluded (authoring parity).
  -- Mirroring the same helper the policy uses keeps discard authorization identical to who
  -- may write the reservation (own office + managed subtree), instead of a flat office check.
  -- NULL-SAFE DENY-BY-DEFAULT: plpgsql IF treats NULL as FALSE, and auth_can_manage_office()
  -- returns NULL for a profile-less session, so a bare `if not (...)` would FAIL OPEN.
  -- `is not true` refuses on FALSE and NULL alike — RLS denied NULL implicitly; the definer
  -- mirror must too (delta-review fix).
  if v_r.tenant_id is distinct from private.auth_tenant_id() then
    raise exception 'Not found or not permitted.';
  end if;
  if private.auth_can_manage_office(v_r.office_id) is not true then
    raise exception 'Not found or not permitted.';
  end if;
  if (private.auth_role() <> 'finance') is not true then
    raise exception 'Finance is read-only for reservation authoring.';
  end if;

  if v_r.quotation_id is not null then
    raise exception 'Quote-based reservations cannot be discarded — cancel them instead.';
  end if;
  if v_r.status = 'cancelled' then
    raise exception 'This reservation is already cancelled.';
  end if;
  if v_r.status <> 'draft' then
    raise exception 'This reservation is finalized — cancel it instead of discarding.';
  end if;
  if private.reservation_has_children(p_reservation_id) then
    raise exception 'This reservation already has operational or financial data. Cancel it instead.';
  end if;

  delete from public.reservation where id = p_reservation_id;
  if not found then raise exception 'Not found or not permitted.'; end if;
end $$;

revoke all on function public.discard_direct_draft_reservation(uuid) from public, anon;
grant execute on function public.discard_direct_draft_reservation(uuid) to authenticated;

commit;
