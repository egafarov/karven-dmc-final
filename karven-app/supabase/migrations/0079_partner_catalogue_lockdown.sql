-- 0079: PCL-01 — PARTNER CATALOGUE LOCKDOWN (Admin/Master only), without breaking Finance
-- invoicing, Supervisor/Regular authoring, or the documents any role already opens.
--
-- WHY. `partner_select` has carried NO role term since 0053/0066:
--     tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)
-- so Finance, Supervisor and Regular read the whole B2B directory of their office subtree —
-- names, tiers, credit limits, internal notes and `Commission %`. `partner_write` is worse:
-- `private.auth_can_manage_office` (0066 body) grants EVERY role its own office, so all five
-- roles could also INSERT and UPDATE partner rows. Owner rule: the catalogue is Admin (tenant
-- global) and Master (own office subtree) only.
--
-- WHAT IS DELIBERATELY NOT TOUCHED. Office scope. Both policies keep calling the SAME 0066
-- helpers, so Master stays inside its subtree and Admin stays inside its tenant; this migration
-- only ADDS a role term. No office visibility is widened anywhere in this file.
--
-- HOW THE THREE LOCKED-OUT ROLES KEEP WORKING.
--   * Contextual company name — already denormalised: reservation.partner_name (0009),
--     quotation.partner_name (0009), invoice.partner_name (0013). No catalogue read involved.
--   * Finance invoice issuing — the invoice NUMBER is assigned by the BEFORE INSERT trigger
--     `invoice_set_number` → private.set_invoice_number_v2 → private.next_partner_invoice_number
--     (0060). Those are SECURITY DEFINER: they read public.partner inside the database, where
--     the caller's policy does not apply, and they raise the authored PARTNER_NOT_FOUND /
--     INVALID_PARTNER_CODE sentences the invoice screen already prints. Nothing to add.
--   * Conversion payment policy — section 3 below moves the partner→reservation payment
--     snapshot into a BEFORE INSERT trigger, so it no longer depends on the CONVERTING user
--     being able to read the partner. This also closes an existing silent defect: the app read
--     used `.maybeSingle()`, which returns null WITHOUT an error on a policy miss, and
--     normalizePaymentSnapshot(null) returns {} — a reservation would have been written with
--     all four payment fields NULL and been indistinguishable from a legitimately
--     grandfathered one.
--   * Document brand — section 4 adds ONE narrow SECURITY DEFINER function keyed by the
--     RESERVATION or QUOTATION id (never by partner id, so the catalogue cannot be enumerated
--     through it) that returns a single brand uuid and re-checks the caller's own tenant/office
--     scope internally. It returns no partner name, code, terms, commission or credit.
--
-- FORWARD-ONLY. Additive + policy replacement; no data is written, moved or deleted.
--
-- ============================== ROLLBACK BLOCK ==============================
-- 1) restore partner_select / partner_write / partner_contact_select / partner_contact_write
--    from 0053_g1_subtree_visibility.sql (the generic loop form, no role term);
-- 2) restore partner_language_select / partner_migration_review_select from
--    0069_partner_geography_reference.sql (the 'admin','master','finance' form);
-- 3) drop trigger reservation_partner_payment_snapshot on public.reservation;
--    drop function private.reservation_fill_partner_payment_snapshot();
-- 4) drop function public.document_brand_id(uuid, uuid);
-- Nothing else in this file creates or alters an object.
-- ============================================================================

begin;

-- ─────────────── 1. The catalogue itself: partner + partner_contact ───────────────
-- Predicate shape is deliberately (tenant) and (role) and (existing office helper): the office
-- term is byte-identical to 0053 so a reader can see at a glance that scope did not move.
do $$
declare t record;
begin
  for t in
    select * from (values
      ('partner','partner_select','partner_write'),
      ('partner_contact','partner_contact_select','partner_contact_write')
    ) as v(tbl, sel_pol, wr_pol)
  loop
    execute format('drop policy if exists %I on public.%I', t.sel_pol, t.tbl);
    execute format(
      'create policy %I on public.%I for select using ('
      || 'tenant_id = private.auth_tenant_id() '
      || 'and private.auth_role() in (''admin'',''master'') '
      || 'and private.auth_can_see_office(office_id))',
      t.sel_pol, t.tbl);
    execute format('drop policy if exists %I on public.%I', t.wr_pol, t.tbl);
    execute format(
      'create policy %I on public.%I for all using ('
      || 'tenant_id = private.auth_tenant_id() '
      || 'and private.auth_role() in (''admin'',''master'') '
      || 'and private.auth_can_manage_office(office_id)) with check ('
      || 'tenant_id = private.auth_tenant_id() '
      || 'and private.auth_role() in (''admin'',''master'') '
      || 'and private.auth_can_manage_office(office_id))',
      t.wr_pol, t.tbl);
  end loop;
end $$;

-- ─────────────── 2. The two hand-copied duplicates 0053 never reached ───────────────
-- 0069 wrote these by COPYING the superseded 0010 posture, including the literal 'finance'.
-- They do not follow partner_select and would have left Finance reading partner languages and
-- partner migration-review rows after section 1. Rewritten to the same rule, and to the 0066
-- subtree helper rather than the one-level auth_office_id() comparison 0069 froze in.
drop policy if exists partner_language_select on public.partner_language;
create policy partner_language_select on public.partner_language for select
  using (tenant_id = private.auth_tenant_id()
         and private.auth_role() in ('admin','master')
         and exists (select 1 from public.partner p
                      where p.id = partner_id
                        and p.tenant_id = private.auth_tenant_id()
                        and private.auth_can_see_office(p.office_id)));

drop policy if exists partner_migration_review_select on public.partner_migration_review;
create policy partner_migration_review_select on public.partner_migration_review for select
  using (tenant_id = private.auth_tenant_id()
         and private.auth_role() in ('admin','master')
         and exists (select 1 from public.partner p
                      where p.id = partner_id
                        and p.tenant_id = private.auth_tenant_id()
                        and private.auth_can_see_office(p.office_id)));

-- ─────────────── 3. Payment-policy snapshot moves into the database ───────────────
-- Mirror of lib/partner/payment.ts normalizePaymentSnapshot, and of the 0070 canonical rule:
-- the four fields are copied as ONE unit only when the partner's stored term is canonical; a
-- grandfathered/unset partner (term NULL, possibly still holding stale legacy credit_days)
-- contributes NOTHING, so the reservation CHECK stays satisfied and no term is manufactured.
--
-- It only ever fills fields the INSERT left entirely NULL, so an Admin/Master conversion — where
-- the application still reads the partner and supplies the snapshot itself — reaches this
-- trigger with the values already set and is returned untouched. Behaviour for those callers is
-- byte-identical to before; for a caller whose policy hides the partner it is the difference
-- between the true policy and four silent NULLs.
--
-- It fires ONLY for a conversion whose source quotation already carries the same partner. That
-- provenance binding is what stops the trigger from becoming a read channel for payment terms —
-- see the block inside the function body for the attack it closes and the residual it does not.
create or replace function private.reservation_fill_partner_payment_snapshot()
returns trigger
language plpgsql security definer set search_path to 'public'
as $$
declare p record;
begin
  if new.partner_id is null then
    return new;
  end if;
  -- the caller already decided this reservation's payment policy — never overwrite a decision
  if new.payment_term_code is not null
     or new.payment_method is not null
     or new.prepayment_days_before_arrival is not null
     or new.credit_days is not null then
    return new;
  end if;

  -- PROVENANCE (REVISOR MINOR-1). Without this clause the trigger is a narrow READ CHANNEL for
  -- partner payment terms. `reservation_write` (0033) resolves to auth_can_manage_office, whose
  -- 0066 body grants EVERY role its own office, and a foreign-key check bypasses RLS — so a
  -- Supervisor could harvest a partner_id off any reservation they can already read, insert a
  -- throwaway reservation carrying it, and read the four payment columns straight back off their
  -- own row. The lockdown above would have been intact and the terms would still have leaked.
  --
  -- The fill is therefore bound to PROVENANCE, not to the caller: it happens only when this
  -- reservation is a CONVERSION whose source quotation already carries that same partner, in the
  -- same tenant. That is precisely the case the trigger exists for — a Supervisor converting an
  -- Admin's partner-linked quotation — and a forged insert has no such quotation to point at.
  --
  -- Binding to the caller's role instead would have closed the channel too, but it would have
  -- reinstated the silent defect this trigger was added to fix: the Supervisor conversion would
  -- again write four NULLs indistinguishable from a legitimately grandfathered partner.
  --
  -- KNOWN RESIDUAL, weighed and owner-accepted (2026-08-08): `quotation_write` is also
  -- auth_can_manage_office, so the same actor could insert a quotation carrying a harvested
  -- partner_id and then convert it — two steps instead of one. Closing that needs the source
  -- quotation's AUTHOR role as well; it was considered and deliberately left out of this slice.
  if new.quotation_id is null then
    return new;
  end if;
  if not exists (
    select 1 from public.quotation q
     where q.id = new.quotation_id
       and q.tenant_id = new.tenant_id
       and q.partner_id = new.partner_id
  ) then
    return new;
  end if;

  select payment_term_code, payment_method, prepayment_days_before_arrival, credit_days
    into p
    from public.partner
   where id = new.partner_id and tenant_id = new.tenant_id;
  if not found then
    return new;
  end if;
  if p.payment_term_code is null
     or p.payment_term_code not in ('full_prepayment','upon_arrival','split_50_50','credit') then
    return new; -- 0070 canonical: never manufacture a term, never carry orphan day values
  end if;
  new.payment_term_code                := p.payment_term_code;
  new.payment_method                   := p.payment_method;
  new.prepayment_days_before_arrival   := p.prepayment_days_before_arrival;
  new.credit_days                      := p.credit_days;
  return new;
end $$;

revoke all on function private.reservation_fill_partner_payment_snapshot() from public, anon, authenticated;

drop trigger if exists reservation_partner_payment_snapshot on public.reservation;
create trigger reservation_partner_payment_snapshot
  before insert on public.reservation
  for each row execute function private.reservation_fill_partner_payment_snapshot();

-- ─────────────── 4. Document brand resolution, without catalogue access ───────────────
-- Keyed by the RESERVATION or QUOTATION the caller is already looking at — never by partner id,
-- so it cannot be walked to discover which partners exist. SECURITY DEFINER bypasses RLS, so the
-- caller's own tenant and office scope is re-applied inside the body before anything is
-- returned; a record the caller could not open yields NULL, which is exactly what the previous
-- RLS-scoped read yielded. It returns ONE uuid: a letterhead choice, already visible on every
-- document these roles render. No name, code, terms, commission or credit crosses this boundary.
create or replace function public.document_brand_id(
  p_reservation uuid default null,
  p_quotation   uuid default null
) returns uuid
language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_brand   uuid;
  v_partner uuid;
  v_office  uuid;
  v_tenant  uuid;
begin
  if p_reservation is not null then
    select r.brand_id, r.partner_id, r.office_id, r.tenant_id
      into v_brand, v_partner, v_office, v_tenant
      from public.reservation r where r.id = p_reservation;
  elsif p_quotation is not null then
    select null::uuid, q.partner_id, q.office_id, q.tenant_id
      into v_brand, v_partner, v_office, v_tenant
      from public.quotation q where q.id = p_quotation;
  else
    return null;
  end if;

  if v_tenant is null then
    return null; -- no such record
  end if;
  if v_tenant is distinct from private.auth_tenant_id()
     or not private.auth_can_see_office(v_office) then
    return null; -- the caller may not open this record; answer exactly as the old read did
  end if;

  if v_brand is not null then
    return v_brand; -- explicit per-reservation override wins (unchanged precedence)
  end if;
  if v_partner is null then
    return null; -- caller falls back to the tenant default brand
  end if;
  select pt.default_brand_id into v_brand
    from public.partner pt where pt.id = v_partner and pt.tenant_id = v_tenant;
  return v_brand;
end $$;

revoke all on function public.document_brand_id(uuid, uuid) from public, anon;
grant execute on function public.document_brand_id(uuid, uuid) to authenticated;

commit;
