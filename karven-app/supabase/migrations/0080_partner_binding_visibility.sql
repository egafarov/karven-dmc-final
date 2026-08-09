-- 0080: PCL-02 — YOU MAY NOT BIND A PARTNER YOU CANNOT SEE.
--
-- THE RESIDUAL 0079 LEFT OPEN, and accepted at the time. `reservation_write` and
-- `quotation_write` (0033) both resolve to `private.auth_can_manage_office`, whose 0066 body
-- grants EVERY role its own office — and a foreign-key check bypasses RLS. So a Supervisor could
-- harvest a partner_id off any booking they can already read and bind it to a row of their own.
-- 0079 stopped that from leaking payment TERMS by binding the snapshot trigger to provenance, but
-- the binding itself remained possible, and a bound partner_id still decides the invoice PREFIX:
-- an operator could mint invoices carrying another partner's code.
--
-- PCL-02 needs this closed for its own sake as well. The link action writes `partner_id` on an
-- existing reservation; the application checks the caller can see the partner, and this trigger is
-- the half of that check the application cannot be the only owner of.
--
-- WHY THIS FUNCTION IS *NOT* SECURITY DEFINER — the single most important line in the file.
-- It must run as the CALLER so that row-level security on `public.partner` applies to it. That is
-- what makes `exists (select 1 from public.partner where id = new.partner_id)` mean "the caller
-- can see this partner" rather than "this partner exists". A SECURITY DEFINER version would run
-- as the owner, see every row, and pass every forgery. It also deliberately does NOT consult
-- `created_by`: that column is caller-supplied on insert and proves nothing about who may bind.
--
-- THE ONE ESCAPE, and why it is safe. A Supervisor converting an Admin's partner-linked quotation
-- legitimately inserts a reservation carrying a partner they cannot see. That case is admitted
-- only when the reservation's own source quotation already carries the SAME partner in the SAME
-- tenant — the identical provenance rule 0079's snapshot trigger uses. It cannot be used to
-- launder a forged binding, because the quotation side of this same trigger has no such escape:
-- a quotation may only ever name a partner its writer can see.
--
-- FORWARD-ONLY. Creates one function and two triggers. No DML. No data is written, moved or
-- deleted. Existing rows are never re-validated — the triggers fire only on INSERT and on an
-- UPDATE that actually changes partner_id.
--
-- ============================== ROLLBACK BLOCK ==============================
-- drop trigger if exists reservation_partner_binding_visible on public.reservation;
-- drop trigger if exists quotation_partner_binding_visible  on public.quotation;
-- drop function if exists private.assert_partner_binding_visible();
-- Nothing else in this file creates or alters an object.
-- ============================================================================

begin;

create or replace function private.assert_partner_binding_visible()
returns trigger
language plpgsql
-- NO `security definer` here, on purpose. See the header: running as the caller is the whole
-- mechanism. search_path is still pinned so the unqualified names below cannot be shadowed.
set search_path to 'public'
as $$
begin
  -- nothing is being bound
  if new.partner_id is null then
    return new;
  end if;

  -- an UPDATE that leaves the binding alone is not a binding
  if tg_op = 'UPDATE' and old.partner_id is not distinct from new.partner_id then
    return new;
  end if;

  -- the caller can see this partner under partner_select (0079: admin/master + office subtree)
  if exists (select 1 from public.partner p where p.id = new.partner_id) then
    return new;
  end if;

  -- CONVERSION ESCAPE — reservations only. The partner was not chosen by this caller; it was
  -- inherited from the quotation being converted, which had to satisfy this same trigger when its
  -- own binding was written.
  if tg_table_name = 'reservation'
     and new.quotation_id is not null
     and exists (
       select 1 from public.quotation q
        where q.id = new.quotation_id
          and q.tenant_id = new.tenant_id
          and q.partner_id = new.partner_id
     ) then
    return new;
  end if;

  raise exception 'PARTNER_BINDING_NOT_VISIBLE: a partner outside your offices cannot be attached to this record'
    using errcode = 'insufficient_privilege';
end $$;

-- The function is reached only through the two triggers below. EXECUTE is checked once, at CREATE
-- TRIGGER time, by the migration role — never per-DML — so no client grant is needed or wanted.
revoke all on function private.assert_partner_binding_visible() from public, anon, authenticated;

drop trigger if exists reservation_partner_binding_visible on public.reservation;
create trigger reservation_partner_binding_visible
  before insert or update of partner_id on public.reservation
  for each row execute function private.assert_partner_binding_visible();

drop trigger if exists quotation_partner_binding_visible on public.quotation;
create trigger quotation_partner_binding_visible
  before insert or update of partner_id on public.quotation
  for each row execute function private.assert_partner_binding_visible();

commit;
