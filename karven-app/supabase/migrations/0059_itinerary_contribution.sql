-- 0059: F3.1 — multi-office itinerary collaboration: contribution model
-- (owner decisions F0-Q1…Q6 + option B; design F2 §3–§9 / F3.0 §3–§5; REV1 fixes).
-- ADDITIVE ONLY. Creates NEW objects: itinerary_contribution table (NO money
-- columns by design), constraints, indexes, touch/guard triggers, two private
-- helpers, one SECURITY DEFINER read-view RPC (grant pattern mirrors 0039),
-- audit_log coverage (0036 pattern) and 4 RLS policies FOR THE NEW TABLE ONLY.
-- HARD GUARANTEES: quotation_select / reservation_select and ALL existing
-- quotation/reservation/payment/invoice/cost/commission/guide_cash/report
-- policies are NOT touched. No pricing/cost/invoice/payment/report/export table
-- is touched. The read-view returns itinerary-safe fields only and NEVER returns
-- results/tiers/fx/markup/sell/price/amount/margin/costs/invoices/payments/
-- commissions/guide cash/segment_sell/report values.
-- REV4 hardening: (1) the in_progress -> ready transition clears any stale
-- returned_reason (a previously returned part must not carry the old reason
-- after the participant fixes and re-submits it; history stays in audit_log);
-- (2) days has a shape CHECK — it must be a JSON ARRAY (F2/F3.0 define days as
-- an array of sales ProgramDay items or final itinerary_day patches; scalar/
-- object JSON is rejected at the table level).
-- REV3 hardening: jsonb_has_money_key now NORMALIZES keys (lower-case, strip
-- non-alphanumerics) and rejects keys that EQUAL OR CONTAIN money terms — so
-- camelCase/variants (unitPrice, totalAmount, supplierCost, guideCash,
-- segment_sell, manualSell, subtotal, currency, rate, net, gross, …) are all
-- caught. Deliberately strict: KEYS only, never free-text values.
-- REV2 hardening: recursive JSON money-key guard on days (private.
-- jsonb_has_money_key rejects money/pricing terms as
-- OBJECT KEYS at any nesting level); read-view object SELECTs tenant-filtered;
-- quotation read-view returns confirmed-only columns (title/status/start_date/
-- end_date — quotation has NO code column, verified in 0009); RLS helper calls
-- wrapped in coalesce(..., false).
-- REV1 hardening: null-safe comparisons (IS DISTINCT FROM / coalesced booleans);
-- system metadata is spoof-proof (forced by the guard, never user-controlled);
-- first content save auto-advances requested -> in_progress (documented below);
-- read-view contribution queries are tenant-filtered; RPC gets explicit
-- revoke/grant per the 0039 project pattern. Verified against live schema:
-- itinerary_day uses day_date; snapshot stays = {hotelName, nights, orSimilar};
-- snapshot program = [{title, items:[{name,…}]}].
--
-- ============================== ROLLBACK BLOCK ==============================
-- Fully additive; to roll back, drop the new objects in this exact order
-- (contribution DATA is lost knowingly — drafts only; base quotation/
-- reservation/money data is never touched):
--
--   drop policy if exists itinerary_contribution_select on public.itinerary_contribution;
--   drop policy if exists itinerary_contribution_insert on public.itinerary_contribution;
--   drop policy if exists itinerary_contribution_update on public.itinerary_contribution;
--   drop policy if exists itinerary_contribution_delete on public.itinerary_contribution;
--   drop trigger if exists audit_itinerary_contribution on public.itinerary_contribution;
--   drop trigger if exists itinerary_contribution_guard on public.itinerary_contribution;
--   drop trigger if exists itinerary_contribution_touch on public.itinerary_contribution;
--   drop function if exists public.get_itinerary_readview(text, uuid);
--   drop function if exists private.itinerary_contribution_guard();
--   drop function if exists private.itinerary_contribution_touch();
--   drop function if exists private.jsonb_has_money_key(jsonb);
--   drop function if exists private.is_itinerary_object_owner(text, uuid);
--   drop function if exists private.itinerary_object_info(text, uuid);
--   drop table if exists public.itinerary_contribution;
--
-- Rollback verification: pg_policies count returns to the pre-0059 value, the
-- four functions and the table are gone, and existing policy predicates are
-- byte-identical throughout (this migration never edits them).
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Object info helper (SECURITY DEFINER): tenant/office/status of the target
--    quotation/reservation regardless of the caller's row visibility (a
--    participant office cannot SELECT another office's object, but guard/owner
--    checks must still validate it). AUTHORIZATION ONLY — no amounts.
-- ---------------------------------------------------------------------------
create or replace function private.itinerary_object_info(p_object_type text, p_object_id uuid)
returns table (tenant_id uuid, office_id uuid, status text)
language sql stable security definer set search_path to 'public' as $$
  select q.tenant_id, q.office_id, q.status::text
    from public.quotation q
   where p_object_type = 'quotation' and q.id = p_object_id
  union all
  select r.tenant_id, r.office_id, r.status::text
    from public.reservation r
   where p_object_type = 'reservation' and r.id = p_object_id;
$$;

-- ---------------------------------------------------------------------------
-- 2. Object owner helper: true when the caller manages the OBJECT's office.
--    Null-safe by construction (coalesce -> false).
-- ---------------------------------------------------------------------------
create or replace function private.is_itinerary_object_owner(p_object_type text, p_object_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    (select (i.tenant_id is not distinct from private.auth_tenant_id())
        and coalesce(private.auth_can_manage_office(i.office_id), false)
       from private.itinerary_object_info(p_object_type, p_object_id) i
      limit 1),
    false);
$$;

-- ---------------------------------------------------------------------------
-- 2b. JSON money-key guard (REV2, strengthened in REV3): the table has no money
--     columns, and the days jsonb must not smuggle money-like STRUCTURED KEYS
--     either. REV3: every object key is NORMALIZED (lower-cased, all
--     non-alphanumeric characters such as _ and - stripped) and rejected when
--     the normalized key EQUALS OR CONTAINS a money/pricing term. This catches
--     camelCase and variants: price, unitPrice, totalPrice, manualPrice,
--     amount, totalAmount, cost, supplierCost, manualCost, sell, manualSell,
--     margin, fx, tier, tiers, markup, invoice, payment, commission,
--     guideCash/guide_cash, segmentSell/segment_sell, supplier_cost, results,
--     net, gross, currency, rate, total, subtotal, and any further
--     concatenations of these terms. KEYS only — free-text values are never
--     scanned. Deliberately strict: operational itinerary content (title,
--     items, name, dayNo, dayDate, summary, hotel, guide, transport, meals,
--     notes) never needs such keys.
-- ---------------------------------------------------------------------------
create or replace function private.jsonb_has_money_key(j jsonb)
returns boolean language plpgsql immutable as $$
declare
  k text;
  v jsonb;
  norm text;
  t text;
  terms constant text[] := array[
    'price','amount','cost','sell','margin','fx','tier','markup',
    'invoice','payment','commission','guidecash','segmentsell',
    'suppliercost','results','net','gross','currency','rate',
    'total','subtotal'];
begin
  if j is null then return false; end if;
  if jsonb_typeof(j) = 'object' then
    for k, v in select key, value from jsonb_each(j) loop
      norm := regexp_replace(lower(coalesce(k, '')), '[^a-z0-9]', '', 'g');
      foreach t in array terms loop
        if norm = t or position(t in norm) > 0 then
          return true;
        end if;
      end loop;
      if private.jsonb_has_money_key(v) then return true; end if;
    end loop;
  elsif jsonb_typeof(j) = 'array' then
    for v in select value from jsonb_array_elements(j) loop
      if private.jsonb_has_money_key(v) then return true; end if;
    end loop;
  end if;
  return false;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Table (NO money columns by design)
-- ---------------------------------------------------------------------------
create table public.itinerary_contribution (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id),
  object_type text not null check (object_type in ('quotation','reservation')),
  object_id uuid not null,
  stage text not null check (stage in ('sales','final')),
  office_id uuid not null references public.office(id),
  status text not null default 'requested'
    check (status in ('requested','in_progress','ready','approved')),
  days jsonb not null default '[]'::jsonb
    check (jsonb_typeof(days) = 'array'),
  note text,
  returned_reason text,
  requested_by uuid,
  requested_at timestamptz not null default now(),
  ready_by uuid,
  ready_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, object_type, object_id, stage, office_id)
);

create index itinerary_contribution_object_idx
  on public.itinerary_contribution (object_type, object_id);
create index itinerary_contribution_office_status_idx
  on public.itinerary_contribution (office_id, status);

-- ---------------------------------------------------------------------------
-- 4. updated_at / updated_by touch trigger (system-set, never user-controlled)
-- ---------------------------------------------------------------------------
create or replace function private.itinerary_contribution_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

create trigger itinerary_contribution_touch
  before insert or update on public.itinerary_contribution
  for each row execute function private.itinerary_contribution_touch();

-- ---------------------------------------------------------------------------
-- 5. Transition / validation guard (F2 §5 state machine + REV1 hardening).
--    AUTHORIZATION ONLY. Enforced here:
--      * target object exists, tenants match (null-safe IS DISTINCT FROM);
--      * archived reservation => every write rejected (0037 semantics);
--      * INSERT only as 'requested'; ALL system metadata forced by the guard
--        (requested_by/at = caller/now; ready_*/approved_*/returned_reason
--        cleared) — user-supplied values are ignored, spoofing impossible;
--      * UPDATE: identity fields immutable; system metadata forced back to OLD
--        by default, only the matching transition may set it;
--      * content (days/note) editable only by the contributing office (subtree)
--        or admin, and only while requested/in_progress; the FIRST content save
--        in 'requested' AUTO-ADVANCES the row to 'in_progress' (chosen as the
--        cleaner F3.0 §3 option: the status always reflects reality and the
--        participant needs no extra click);
--      * transitions: requested->in_progress (participant/admin);
--        in_progress->ready (participant/admin; ready_by/at system-set);
--        ready->approved (object owner/admin; approved_by/at system-set;
--        content change + approve in one step is rejected);
--        ready->in_progress and approved->in_progress (object owner/admin;
--        non-empty returned_reason REQUIRED — the only moment a user may write
--        that field; ready_*/approved_* metadata cleared for a fresh cycle);
--        everything else rejected;
--      * approved rows are fully locked until the owner returns them;
--      * DELETE only while 'requested'.
-- ---------------------------------------------------------------------------
create or replace function private.itinerary_contribution_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  row_rec public.itinerary_contribution;
  obj record;
  is_admin boolean;
  is_owner boolean;
  is_participant boolean;
  content_changed boolean := false;
  supplied_return_reason text;
begin
  row_rec := coalesce(new, old);

  select * into obj
    from private.itinerary_object_info(row_rec.object_type, row_rec.object_id)
   limit 1;
  if not found then
    raise exception 'itinerary_contribution: target % % does not exist',
      row_rec.object_type, row_rec.object_id;
  end if;
  if (obj.tenant_id is distinct from row_rec.tenant_id)
     or (row_rec.tenant_id is distinct from private.auth_tenant_id()) then
    raise exception 'itinerary_contribution: tenant mismatch';
  end if;
  if row_rec.object_type = 'reservation'
     and coalesce(obj.status, '') = 'archived' then
    raise exception 'itinerary_contribution: reservation is archived (read-only)';
  end if;

  is_admin       := coalesce(private.auth_role() = 'admin', false);
  is_owner       := coalesce(private.is_itinerary_object_owner(row_rec.object_type, row_rec.object_id), false);
  is_participant := coalesce(private.auth_can_see_office(row_rec.office_id), false);

  if tg_op = 'INSERT' then
    if new.status is distinct from 'requested' then
      raise exception 'itinerary_contribution: new contributions must start as requested';
    end if;
    if private.jsonb_has_money_key(new.days) then
      raise exception 'itinerary_contribution: days must not contain money/pricing keys';
    end if;
    -- system metadata: forced, never user-controlled
    new.requested_by    := auth.uid();
    new.requested_at    := now();
    new.ready_by        := null;
    new.ready_at        := null;
    new.approved_by     := null;
    new.approved_at     := null;
    new.returned_reason := null;
    new.created_at      := now();
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status is distinct from 'requested' then
      raise exception 'itinerary_contribution: only untouched requests can be deleted';
    end if;
    return old;
  end if;

  -- UPDATE -------------------------------------------------------------------
  if (new.object_type is distinct from old.object_type)
     or (new.object_id  is distinct from old.object_id)
     or (new.stage      is distinct from old.stage)
     or (new.office_id  is distinct from old.office_id)
     or (new.tenant_id  is distinct from old.tenant_id) then
    raise exception 'itinerary_contribution: identity fields are immutable';
  end if;

  content_changed := (new.days is distinct from old.days)
                  or (new.note is distinct from old.note);

  -- spoof protection: capture the (possibly) supplied return reason, then force
  -- ALL system metadata back to OLD; only the matching transition re-sets it.
  supplied_return_reason := new.returned_reason;
  new.requested_by    := old.requested_by;
  new.requested_at    := old.requested_at;
  new.ready_by        := old.ready_by;
  new.ready_at        := old.ready_at;
  new.approved_by     := old.approved_by;
  new.approved_at     := old.approved_at;
  new.returned_reason := old.returned_reason;
  new.created_at      := old.created_at;

  if content_changed then
    if private.jsonb_has_money_key(new.days) then
      raise exception 'itinerary_contribution: days must not contain money/pricing keys';
    end if;
    if not (is_participant or is_admin) then
      raise exception 'itinerary_contribution: only the contributing office can edit the content';
    end if;
    if old.status not in ('requested','in_progress') then
      raise exception 'itinerary_contribution: content is locked in status %', old.status;
    end if;
    -- first save while still 'requested' auto-advances to 'in_progress'
    if old.status = 'requested' and new.status is not distinct from 'requested' then
      new.status := 'in_progress';
    end if;
  end if;

  if new.status is distinct from old.status then
    if content_changed and new.status = 'approved' then
      raise exception 'itinerary_contribution: cannot change content and approve in one step';
    end if;

    if old.status = 'requested' and new.status = 'in_progress' then
      if not (is_participant or is_admin) then
        raise exception 'itinerary_contribution: not allowed';
      end if;

    elsif old.status = 'in_progress' and new.status = 'ready' then
      if not (is_participant or is_admin) then
        raise exception 'itinerary_contribution: not allowed';
      end if;
      new.ready_by := auth.uid();   -- system-set on this transition only
      new.ready_at := now();
      -- REV4: a re-submit clears the stale return reason; the historical
      -- reason remains available through audit_log.
      new.returned_reason := null;

    elsif old.status = 'ready' and new.status = 'approved' then
      if not (is_owner or is_admin) then
        raise exception 'itinerary_contribution: only the object owner office or admin can approve';
      end if;
      new.approved_by := auth.uid(); -- system-set on this transition only
      new.approved_at := now();

    elsif old.status in ('ready','approved') and new.status = 'in_progress' then
      if not (is_owner or is_admin) then
        raise exception 'itinerary_contribution: only the object owner office or admin can return a part';
      end if;
      if supplied_return_reason is null or btrim(supplied_return_reason) = '' then
        raise exception 'itinerary_contribution: a return requires a reason';
      end if;
      new.returned_reason := supplied_return_reason; -- the only user-settable moment
      new.ready_by    := null;  -- fresh cycle
      new.ready_at    := null;
      new.approved_by := null;
      new.approved_at := null;

    else
      raise exception 'itinerary_contribution: transition % -> % is not allowed',
        old.status, new.status;
    end if;

  elsif old.status = 'approved' then
    -- approved + no valid transition: the row is fully locked
    raise exception 'itinerary_contribution: approved contributions are locked (owner must return it first)';
  end if;

  return new;
end $$;

create trigger itinerary_contribution_guard
  before insert or update or delete on public.itinerary_contribution
  for each row execute function private.itinerary_contribution_guard();

-- ---------------------------------------------------------------------------
-- 6. Audit coverage (0036 pattern)
-- ---------------------------------------------------------------------------
create trigger audit_itinerary_contribution
  after insert or update or delete on public.itinerary_contribution
  for each row execute function private.audit_capture();

-- ---------------------------------------------------------------------------
-- 7. Read-view RPC (SECURITY DEFINER, closed whitelist — F3.0 §5; REV1 adds
--    tenant filters to both contribution queries). Access: object owner office,
--    admin, or an office holding a contribution on the object. Returns
--    ITINERARY-SAFE fields ONLY; it deliberately never reads snapshot.results /
--    tiers / fx / markup / sell / manual prices, nor any cost/commission/
--    payment/invoice/guide_cash/segment_sell value.
-- ---------------------------------------------------------------------------
create or replace function public.get_itinerary_readview(p_object_type text, p_object_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  obj record;
  allowed boolean;
  result jsonb;
begin
  if p_object_type not in ('quotation','reservation') then return null; end if;

  select * into obj from private.itinerary_object_info(p_object_type, p_object_id) limit 1;
  if not found or (obj.tenant_id is distinct from private.auth_tenant_id()) then
    return null;
  end if;

  allowed := coalesce(private.is_itinerary_object_owner(p_object_type, p_object_id), false)
          or coalesce(private.auth_role() = 'admin', false)
          or exists (select 1 from public.itinerary_contribution c
                      where c.object_type = p_object_type and c.object_id = p_object_id
                        and c.tenant_id = private.auth_tenant_id()
                        and coalesce(private.auth_can_see_office(c.office_id), false));
  if not coalesce(allowed, false) then return null; end if;

  if p_object_type = 'reservation' then
    select jsonb_build_object(
      'objectType', 'reservation',
      'code', r.code, 'title', r.title, 'status', r.status,
      'startDate', r.start_date, 'endDate', r.end_date,
      'stays', coalesce((select jsonb_agg(jsonb_build_object(
                  'hotelName', s->>'hotelName', 'nights', s->'nights', 'orSimilar', s->'orSimilar'))
                 from jsonb_array_elements(coalesce(r.snapshot->'stays','[]'::jsonb)) s), '[]'::jsonb),
      'program', coalesce((select jsonb_agg(jsonb_build_object(
                  'title', d->>'title',
                  'items', coalesce((select jsonb_agg(jsonb_build_object('name', i->>'name'))
                                       from jsonb_array_elements(coalesce(d->'items','[]'::jsonb)) i), '[]'::jsonb)))
                 from jsonb_array_elements(coalesce(r.snapshot->'program','[]'::jsonb)) d), '[]'::jsonb),
      'days', coalesce((select jsonb_agg(jsonb_build_object(
                  'dayNo', dy.day_no, 'dayDate', dy.day_date, 'title', dy.title,
                  'summary', dy.summary, 'hotel', dy.hotel, 'guide', dy.guide,
                  'transport', dy.transport, 'meals', dy.meals, 'notes', dy.notes,
                  'officeId', dy.office_id) order by dy.day_no)
                 from public.itinerary_day dy where dy.reservation_id = r.id), '[]'::jsonb)
    ) into result
    from public.reservation r
    where r.id = p_object_id and r.tenant_id = private.auth_tenant_id();
  else
    -- quotation confirmed columns only (0009): title/status/start_date/end_date;
    -- quotation has NO code column — deliberately not returned.
    select jsonb_build_object(
      'objectType', 'quotation',
      'title', q.title, 'status', q.status,
      'startDate', q.start_date, 'endDate', q.end_date,
      'stays', coalesce((select jsonb_agg(jsonb_build_object(
                  'hotelName', s->>'hotelName', 'nights', s->'nights', 'orSimilar', s->'orSimilar'))
                 from jsonb_array_elements(coalesce(q.snapshot->'stays','[]'::jsonb)) s), '[]'::jsonb),
      'program', coalesce((select jsonb_agg(jsonb_build_object(
                  'title', d->>'title',
                  'items', coalesce((select jsonb_agg(jsonb_build_object('name', i->>'name'))
                                       from jsonb_array_elements(coalesce(d->'items','[]'::jsonb)) i), '[]'::jsonb)))
                 from jsonb_array_elements(coalesce(q.snapshot->'program','[]'::jsonb)) d), '[]'::jsonb)
    ) into result
    from public.quotation q
    where q.id = p_object_id and q.tenant_id = private.auth_tenant_id();
  end if;

  result := result || jsonb_build_object(
    'contributions', coalesce((select jsonb_agg(jsonb_build_object(
        'officeId', c.office_id, 'stage', c.stage, 'status', c.status,
        'note', c.note, 'returnedReason', c.returned_reason,
        'requestedAt', c.requested_at, 'readyAt', c.ready_at, 'approvedAt', c.approved_at)
        order by c.requested_at)
      from public.itinerary_contribution c
      where c.object_type = p_object_type and c.object_id = p_object_id
        and c.tenant_id = private.auth_tenant_id()), '[]'::jsonb));

  return result;
end $$;

-- RPC grants: mirror the 0039 project pattern for public SECURITY DEFINER RPCs
revoke all on function public.get_itinerary_readview(text, uuid) from public;
grant execute on function public.get_itinerary_readview(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. RLS (NEW table only; no existing policy is touched anywhere)
-- ---------------------------------------------------------------------------
alter table public.itinerary_contribution enable row level security;

create policy itinerary_contribution_select on public.itinerary_contribution for select
  using (tenant_id = private.auth_tenant_id()
         and (coalesce(private.auth_can_see_office(office_id), false)
              or coalesce(private.is_itinerary_object_owner(object_type, object_id), false)
              or coalesce(private.auth_role() = 'admin', false)));

create policy itinerary_contribution_insert on public.itinerary_contribution for insert
  with check (tenant_id = private.auth_tenant_id()
              and status = 'requested'
              and (coalesce(private.is_itinerary_object_owner(object_type, object_id), false)
                   or coalesce(private.auth_role() = 'admin', false)));

create policy itinerary_contribution_update on public.itinerary_contribution for update
  using (tenant_id = private.auth_tenant_id()
         and (coalesce(private.auth_can_see_office(office_id), false)
              or coalesce(private.is_itinerary_object_owner(object_type, object_id), false)
              or coalesce(private.auth_role() = 'admin', false)))
  with check (tenant_id = private.auth_tenant_id()
              and (coalesce(private.auth_can_see_office(office_id), false)
                   or coalesce(private.is_itinerary_object_owner(object_type, object_id), false)
                   or coalesce(private.auth_role() = 'admin', false)));

create policy itinerary_contribution_delete on public.itinerary_contribution for delete
  using (tenant_id = private.auth_tenant_id()
         and status = 'requested'
         and (coalesce(private.is_itinerary_object_owner(object_type, object_id), false)
              or coalesce(private.auth_role() = 'admin', false)));

commit;
