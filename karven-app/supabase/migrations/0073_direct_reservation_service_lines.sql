-- 0073: Direct Reservations PR-1 — service lines (sell + supplier cost) for reservations
-- created WITHOUT a quotation (quotation_id IS NULL). Owner-approved spec 2026-07-22
-- (DIRECT_RESERVATIONS_DECISION_PASS): money model B — each service line carries the client
-- sale price AND the supplier cost; the cost side is mirrored into the EXISTING
-- reservation_cost engine (P&L / AP / reconciliation / payments untouched), the sell side is
-- the new revenue source for direct reservations only. Quote-based reservations are NOT
-- affected: service lines are REJECTED on them (v1), and no existing table is ALTERed.
--
-- Design decisions enforced here:
--   * ONE new table + two SECURITY INVOKER RPCs; no ALTER of existing tables.
--   * RPC = one transaction: service line + linked reservation_cost row stay in sync
--     (create / update / cancel-cascade). No sequential app writes. Concurrency is
--     serialized per reservation via pg_advisory_xact_lock + FOR UPDATE row locks
--     (adversarial review 2026-07-22: prevents duplicate/orphan cost rows and
--     cancel-vs-update revive races under concurrent calls).
--   * supplier_id REQUIRED when the computed cost total > 0 (AP must be addressable);
--     optional when cost = 0 (selling an own service). No placeholder suppliers.
--   * sale currency is NOT a client input: derived from the reservation's frozen
--     snapshot.saleCurrency (USD/EUR, default USD) — one sale currency per reservation,
--     matching the single-currency invoice engine (lib/invoice/lines.ts).
--   * basis 'total' FORCES qty = 1 server-side (owner D2: total = the price, full stop;
--     'pp' multiplies by the editable qty). Unit prices are rounded to cents BEFORE
--     totals are computed, so stored unit × qty always equals the mirrored amount.
--   * Two-writer contract with the cost sheet (adversarial review 2026-07-22):
--     the cost row's `amount` is the ACTUAL (finance may adjust it via the cost sheet).
--     A service-line edit rewrites money fields ONLY when its cost inputs actually
--     changed (qty/unit/currency/basis); a name-/date-/sell-only edit syncs just the
--     structural fields (supplier/category/description) and NEVER clobbers a
--     finance-adjusted actual and NEVER revives a manually-cancelled cost row.
--   * expected_amount (frozen plan, 0029) is written on CREATE; on a cost-input edit
--     the ACTUAL moves and expected stays frozen — EXCEPT when the COST ROW's own
--     stored currency changes at that write (row-anchored check, finance review R2:
--     amount and expected_amount share ONE currency column; a frozen number in an
--     abandoned denomination would corrupt the Expected-vs-Actual reconciliation,
--     and anchoring the check to the LINE's currency missed the zero-cost→new-ccy
--     transition path).
--   * NO hard delete path: there is deliberately NO delete policy on the table
--     (RLS default-deny) — lines are cancelled, never deleted. The linked cost row is
--     protected by ON DELETE RESTRICT (a referenced cost row cannot be hard-deleted).
--   * Same protection rails as the other financial child tables:
--     audit trigger (0036) + archived-financial-lock trigger (0037) +
--     phase money-gate in RLS via private.auth_can_edit_money (0055 pattern).
--   * Function ACLs follow the 0066/0068 doctrine: revoke from public/anon,
--     grant execute to authenticated only.
--
-- ============================== ROLLBACK BLOCK ==============================
-- NOTE: roll back the dependent APP code in the same window — deployed code expects
-- this table for DIRECT reservations (quote-based flows do not touch it).
-- drop function if exists public.cancel_reservation_service_line(uuid, uuid);
-- drop function if exists public.upsert_reservation_service_line(uuid, uuid, text, text,
--   uuid, date, text, numeric, numeric, text, numeric, numeric, text, text);
-- drop trigger if exists block_archived_reservation_service_line on public.reservation_service_line;
-- drop trigger if exists audit_reservation_service_line on public.reservation_service_line;
-- drop trigger if exists guard_reservation_service_line on public.reservation_service_line;
-- drop function if exists private.reservation_service_line_guard();
-- drop table if exists public.reservation_service_line cascade;
-- (No existing object is modified by this migration, so rollback is a pure drop.)
-- ============================================================================

begin;

-- ───────────────────────── 1. table ─────────────────────────
create table if not exists public.reservation_service_line (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  name text not null,
  -- service-facing category (superset of cost categories; MICE types map to cost 'other').
  -- Final list re-confirmed with the owner at PR-2; extending it is a change on THIS new table only.
  category text not null default 'other'
    check (category in ('hotel','transport','guide','restaurant','entrance',
                        'gala','entertainment','av_equipment','decor','photography','permit','other')),
  supplier_id uuid references public.supplier(id),
  service_date date,
  -- sale side (client): basis 'pp' multiplies by qty (pax, editable); 'total' forces qty = 1
  sell_basis text not null default 'total' check (sell_basis in ('pp','total')),
  sell_qty numeric(10,2) not null default 1 check (sell_qty > 0),
  sell_unit_price numeric(14,2) not null default 0 check (sell_unit_price >= 0),
  sell_currency text not null default 'USD',  -- derived from snapshot.saleCurrency; no DB whitelist (future local-ccy sales)
  -- cost side (supplier): mirrored into reservation_cost by the RPCs below
  cost_basis text not null default 'total' check (cost_basis in ('pp','total')),
  cost_qty numeric(10,2) not null default 1 check (cost_qty > 0),
  cost_unit_price numeric(14,2) not null default 0 check (cost_unit_price >= 0),
  cost_currency text not null default 'USD',
  cost_line_id uuid references public.reservation_cost(id) on delete restrict,
  status text not null default 'active' check (status in ('active','cancelled')),
  note text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

-- FK covering indexes (0034 doctrine) + hot lookups
create index if not exists reservation_service_line_res_idx      on public.reservation_service_line (reservation_id, status);
create index if not exists reservation_service_line_tenant_idx   on public.reservation_service_line (tenant_id, office_id);
create index if not exists reservation_service_line_office_idx   on public.reservation_service_line (office_id);
create index if not exists reservation_service_line_supplier_idx on public.reservation_service_line (supplier_id) where supplier_id is not null;
create index if not exists reservation_service_line_creator_idx  on public.reservation_service_line (created_by) where created_by is not null;
-- exactly one service line may own a given cost row
create unique index if not exists reservation_service_line_cost_link_uq
  on public.reservation_service_line (cost_line_id) where cost_line_id is not null;

-- ───────────────────────── 2. RLS (mirror of the reservation_cost model) ─────────────────────────
alter table public.reservation_service_line enable row level security;

-- SELECT: office-scoped like every financial table (0032 model, tree-scoped helpers per 0066)
create policy reservation_service_line_select on public.reservation_service_line for select
  using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id));

-- INSERT/UPDATE: office scope + phase money-gate (0055 model: anyone before tour start,
-- admin/master/finance after). NO delete policy on purpose — cancel-only (default deny).
create policy reservation_service_line_insert on public.reservation_service_line for insert
  with check (tenant_id = private.auth_tenant_id()
              and private.auth_can_see_office(office_id)
              and private.auth_can_edit_money(reservation_id));
create policy reservation_service_line_update on public.reservation_service_line for update
  using (tenant_id = private.auth_tenant_id()
         and private.auth_can_see_office(office_id)
         and private.auth_can_edit_money(reservation_id))
  with check (tenant_id = private.auth_tenant_id()
              and private.auth_can_see_office(office_id)
              and private.auth_can_edit_money(reservation_id));

-- ───────────────────────── 3. protection rails (same as other financial child tables) ─────────────────────────
drop trigger if exists audit_reservation_service_line on public.reservation_service_line;
create trigger audit_reservation_service_line
  after insert or update or delete on public.reservation_service_line
  for each row execute function private.audit_capture();

drop trigger if exists block_archived_reservation_service_line on public.reservation_service_line;
create trigger block_archived_reservation_service_line
  before update or delete on public.reservation_service_line
  for each row execute function private.block_archived_edit();

-- Tamper guard (DB-enforced, closes the raw-PostgREST bypass of the RPC choreography):
-- a cancelled line can never be reactivated, and an established cost-row link can never
-- be changed — the RPCs themselves never perform either transition.
create or replace function private.reservation_service_line_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status = 'cancelled' and new.status = 'active' then
    raise exception 'A cancelled service line cannot be reactivated — add a new line instead.'
      using errcode = 'check_violation';
  end if;
  if old.cost_line_id is not null and new.cost_line_id is distinct from old.cost_line_id then
    raise exception 'The cost-row link of a service line cannot be changed.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists guard_reservation_service_line on public.reservation_service_line;
create trigger guard_reservation_service_line
  before update on public.reservation_service_line
  for each row execute function private.reservation_service_line_guard();

-- ───────────────────────── 4. RPC: upsert (create/update) — ONE transaction ─────────────────────────
-- SECURITY INVOKER (default): every statement runs under the caller's RLS — office scope,
-- money-phase gate and the archived lock all still apply; nothing here bypasses a policy.
-- Serialization: an advisory xact lock keyed by the reservation id makes concurrent
-- service-line RPCs on the SAME reservation queue instead of racing (no duplicate cost
-- rows, no lost links); the line row itself is locked FOR UPDATE on the edit path.
create or replace function public.upsert_reservation_service_line(
  p_id uuid,                       -- null = create new line
  p_reservation_id uuid,
  p_name text,
  p_category text,
  p_supplier_id uuid,
  p_service_date date,
  p_sell_basis text, p_sell_qty numeric, p_sell_unit_price numeric,
  p_cost_basis text, p_cost_qty numeric, p_cost_unit_price numeric, p_cost_currency text,
  p_note text
) returns uuid
language plpgsql set search_path = public as $$
declare
  v_r record;
  v_line record;
  v_sell_ccy text;
  v_cost_ccy text;
  v_sell_qty numeric(10,2);
  v_cost_qty numeric(10,2);
  v_sell_unit numeric(14,2);
  v_cost_unit numeric(14,2);
  v_cost_total numeric(14,2);
  v_cost_category text;
  v_cost_changed boolean;
  v_cost_id uuid;
  v_id uuid;
begin
  -- serialize all service-line work on this reservation (released at COMMIT/ROLLBACK)
  perform pg_advisory_xact_lock(hashtextextended('reservation_service_line:' || p_reservation_id::text, 0));

  -- the reservation must be visible to the caller (RLS-filtered read) and be DIRECT
  select id, tenant_id, office_id, quotation_id, status, snapshot into v_r
    from public.reservation where id = p_reservation_id;
  if not found then raise exception 'Not found or not permitted.'; end if;
  if v_r.quotation_id is not null then
    raise exception 'Service lines are only for direct reservations — this reservation originates from a quotation.';
  end if;
  if v_r.status = 'archived' then
    raise exception 'Reservation is archived — its financial values are locked. Add an adjustment on a new booking instead.';
  end if;

  -- validation
  if coalesce(btrim(p_name), '') = '' then raise exception 'Service name is required.'; end if;
  if p_sell_basis is null or p_sell_basis not in ('pp','total')
     or p_cost_basis is null or p_cost_basis not in ('pp','total') then
    raise exception 'Invalid price basis (expected pp or total).';
  end if;
  if (p_sell_basis = 'pp' and coalesce(p_sell_qty, 0) <= 0)
     or (p_cost_basis = 'pp' and coalesce(p_cost_qty, 0) <= 0) then
    raise exception 'Quantity must be greater than zero.';
  end if;
  if coalesce(p_sell_unit_price, -1) < 0 or coalesce(p_cost_unit_price, -1) < 0 then
    raise exception 'Amounts must be zero or positive.';
  end if;
  if p_category is null
     or p_category not in ('hotel','transport','guide','restaurant','entrance',
                           'gala','entertainment','av_equipment','decor','photography','permit','other') then
    raise exception 'Unknown service category.';
  end if;

  -- normalize: 'total' basis = qty 1 (owner D2); unit prices rounded to cents FIRST so the
  -- stored unit × qty always equals the mirrored cost amount (no >2dp drift).
  v_sell_qty  := case when p_sell_basis = 'total' then 1 else round(p_sell_qty, 2) end;
  v_cost_qty  := case when p_cost_basis = 'total' then 1 else round(p_cost_qty, 2) end;
  if v_sell_qty <= 0 or v_cost_qty <= 0 then  -- e.g. pp qty 0.004 rounds to 0.00
    raise exception 'Quantity must be greater than zero.';
  end if;
  v_sell_unit := round(coalesce(p_sell_unit_price, 0), 2);
  v_cost_unit := round(coalesce(p_cost_unit_price, 0), 2);
  v_cost_total := round(v_cost_qty * v_cost_unit, 2);

  -- supplier is required exactly when there is supplier cost (AP impact)
  if v_cost_total > 0 and p_supplier_id is null then
    raise exception 'Supplier is required when the service has a supplier cost.';
  end if;
  if p_supplier_id is not null and not exists (
      select 1 from public.supplier s where s.id = p_supplier_id and s.tenant_id = v_r.tenant_id) then
    raise exception 'Supplier not found or not visible.';
  end if;

  -- one sale currency per reservation, frozen at creation (snapshot.saleCurrency; USD default)
  v_sell_ccy := case when coalesce(v_r.snapshot->>'saleCurrency','USD') = 'EUR' then 'EUR' else 'USD' end;
  v_cost_ccy := upper(coalesce(nullif(btrim(coalesce(p_cost_currency,'')),''), 'USD'));
  if v_cost_ccy !~ '^[A-Z]{3}$' then  -- garbage currency would be silently valued as-USD downstream
    raise exception 'Invalid cost currency (expected a 3-letter code).';
  end if;
  -- MICE service categories map into the existing reservation_cost category set
  v_cost_category := case when p_category in ('hotel','transport','guide','restaurant','entrance')
                          then p_category else 'other' end;

  if p_id is null then
    -- ── create ──
    insert into public.reservation_service_line (
      tenant_id, office_id, reservation_id, name, category, supplier_id, service_date,
      sell_basis, sell_qty, sell_unit_price, sell_currency,
      cost_basis, cost_qty, cost_unit_price, cost_currency,
      status, note, created_by)
    values (
      v_r.tenant_id, v_r.office_id, p_reservation_id, btrim(p_name), p_category, p_supplier_id, p_service_date,
      p_sell_basis, v_sell_qty, v_sell_unit, v_sell_ccy,
      p_cost_basis, v_cost_qty, v_cost_unit, v_cost_ccy,
      'active', nullif(left(btrim(coalesce(p_note,'')), 1000),''), auth.uid())
    returning id into v_id;

    if v_cost_total > 0 then
      insert into public.reservation_cost (
        tenant_id, office_id, reservation_id, supplier_id, category, description,
        amount, expected_amount, currency, status, created_by)
      values (
        v_r.tenant_id, v_r.office_id, p_reservation_id, p_supplier_id, v_cost_category,
        btrim(p_name), v_cost_total, v_cost_total, v_cost_ccy, 'pending', auth.uid())
      returning id into v_cost_id;

      update public.reservation_service_line set cost_line_id = v_cost_id, updated_at = now()
       where id = v_id;
      if not found then raise exception 'Not found or not permitted.'; end if;
    end if;
    return v_id;
  else
    -- ── update ── (row locked: serializes against a concurrent cancel/update)
    select * into v_line from public.reservation_service_line
     where id = p_id and reservation_id = p_reservation_id
     for update;
    if not found then raise exception 'Not found or not permitted.'; end if;
    if v_line.status = 'cancelled' then
      raise exception 'This service line is cancelled — add a new line instead of editing it.';
    end if;

    -- did the COST INPUTS actually change? (two-writer contract: a sell/name/date-only
    -- edit must not touch the cost row's money fields — finance may have adjusted the
    -- actual there via the cost sheet, and a manual cancel must not be revived)
    v_cost_changed := (v_line.cost_basis is distinct from p_cost_basis)
                   or (v_line.cost_qty is distinct from v_cost_qty)
                   or (v_line.cost_unit_price is distinct from v_cost_unit)
                   or (v_line.cost_currency is distinct from v_cost_ccy);

    update public.reservation_service_line set
      name = btrim(p_name), category = p_category, supplier_id = p_supplier_id,
      service_date = p_service_date,
      sell_basis = p_sell_basis, sell_qty = v_sell_qty, sell_unit_price = v_sell_unit,
      sell_currency = v_sell_ccy,
      cost_basis = p_cost_basis, cost_qty = v_cost_qty, cost_unit_price = v_cost_unit,
      cost_currency = v_cost_ccy,
      note = nullif(left(btrim(coalesce(p_note,'')), 1000),''), updated_at = now()
    where id = p_id;
    if not found then raise exception 'Not found or not permitted.'; end if;

    if v_cost_total > 0 then
      if v_line.cost_line_id is not null then
        -- structural fields always follow the line; money fields ONLY on a cost-input change.
        -- expected_amount stays FROZEN (first plan) except when the COST ROW's own stored
        -- currency actually changes at this write (row-anchored — `currency` on the right
        -- side reads the OLD row value): expected re-bases to the new total so Expected and
        -- Actual always share one denomination (finance review R2 — the line-anchored check
        -- missed the zero-cost→new-currency transition and left expected in the old ccy).
        update public.reservation_cost set
          supplier_id = p_supplier_id, category = v_cost_category, description = btrim(p_name),
          amount   = case when v_cost_changed then v_cost_total else amount end,
          expected_amount = case when v_cost_changed and currency is distinct from v_cost_ccy
                                 then v_cost_total else expected_amount end,
          currency = case when v_cost_changed then v_cost_ccy else currency end,
          status   = case when v_cost_changed and status = 'cancelled' then 'pending' else status end
        where id = v_line.cost_line_id;
        if not found then raise exception 'Linked cost row not found or not permitted.'; end if;
      else
        insert into public.reservation_cost (
          tenant_id, office_id, reservation_id, supplier_id, category, description,
          amount, expected_amount, currency, status, created_by)
        values (
          v_r.tenant_id, v_r.office_id, p_reservation_id, p_supplier_id, v_cost_category,
          btrim(p_name), v_cost_total, v_cost_total, v_cost_ccy, 'pending', auth.uid())
        returning id into v_cost_id;
        update public.reservation_service_line set cost_line_id = v_cost_id, updated_at = now()
         where id = p_id;
        if not found then raise exception 'Not found or not permitted.'; end if;
      end if;
    elsif v_line.cost_line_id is not null and v_cost_changed then
      -- cost dropped to zero → the linked cost row is cancelled (never deleted)
      update public.reservation_cost set status = 'cancelled' where id = v_line.cost_line_id;
      if not found then raise exception 'Linked cost row not found or not permitted.'; end if;
    end if;
    return p_id;
  end if;
end $$;

-- ───────────────────────── 5. RPC: cancel (cascades to the linked cost row) ─────────────────────────
-- p_reservation_id binds the line to the caller's claimed reservation (business review R2):
-- a mismatched pair can never cancel a line on a different booking.
create or replace function public.cancel_reservation_service_line(p_id uuid, p_reservation_id uuid) returns void
language plpgsql set search_path = public as $$
declare
  v_line record;
  v_r_status text;
begin
  -- lock the line row: serializes against a concurrent upsert (no revive race)
  select * into v_line from public.reservation_service_line
   where id = p_id and reservation_id = p_reservation_id
   for update;
  if not found then raise exception 'Not found or not permitted.'; end if;

  select status into v_r_status from public.reservation where id = v_line.reservation_id;
  if v_r_status = 'archived' then
    raise exception 'Reservation is archived — its financial values are locked.';
  end if;
  if v_line.status = 'cancelled' then return; end if;  -- idempotent

  update public.reservation_service_line set status = 'cancelled', updated_at = now() where id = p_id;
  if not found then raise exception 'Not found or not permitted.'; end if;

  if v_line.cost_line_id is not null then
    update public.reservation_cost set status = 'cancelled' where id = v_line.cost_line_id;
    if not found then raise exception 'Linked cost row not found or not permitted.'; end if;
  end if;
end $$;

-- function ACLs (0066/0068 doctrine): nothing for public/anon; authenticated only
revoke all on function public.upsert_reservation_service_line(uuid, uuid, text, text, uuid, date, text, numeric, numeric, text, numeric, numeric, text, text) from public, anon;
revoke all on function public.cancel_reservation_service_line(uuid, uuid) from public, anon;
grant execute on function public.upsert_reservation_service_line(uuid, uuid, text, text, uuid, date, text, numeric, numeric, text, numeric, numeric, text, text) to authenticated;
grant execute on function public.cancel_reservation_service_line(uuid, uuid) to authenticated;

commit;
