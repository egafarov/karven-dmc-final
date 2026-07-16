-- 0067: S3 — partner pax-tier full setups (LEG-008/009/010).
-- ONE nullable jsonb column on partner: NULL = the partner INHERITS the global default ladder;
-- a non-empty array = the partner's COMPLETE ordered replacement setup (add/remove/reorder/
-- duplicate allowed; row order is the jsonb array order — never re-sorted in SQL).
-- Row shape is validated in the app layer (lib/pricing/paxTiers.ts); the DB pins the envelope
-- (array, 1..10 rows) so garbage shapes can never be stored.
--
-- Authorization (LEG-010): Partner default tiers are managed by Admin (global) and Master
-- (office tree) ONLY. partner_write RLS stays untouched (own-office writes for other partner
-- fields are unchanged); the COLUMN is guarded by a BEFORE trigger using the F1 helpers —
-- zero policy rewrites. Finance/Supervisor/Regular attempts fail with 42501.
--
-- Auditing: the EXISTING private.audit_capture trigger (0036 pattern) is attached to partner,
-- so setup create/replace/remove (and the explicit "save current tiers as partner default")
-- are recorded with actor / before / after — no new audit subsystem.
--
-- Non-destructive: no backfill (every existing partner stays NULL = inherit); existing
-- quotations/snapshots are untouched; no office/partner/quotation IDs hardcoded.
--
-- ============================== ROLLBACK BLOCK ==============================
--   drop trigger if exists audit_partner on public.partner;
--   drop trigger if exists partner_pax_tiers_guard on public.partner;
--   drop function if exists private.partner_pax_tiers_guard();
--   alter table public.partner drop constraint if exists partner_default_pax_tiers_shape;
--   alter table public.partner drop column if exists default_pax_tiers;
-- ============================================================================

begin;

alter table public.partner add column if not exists default_pax_tiers jsonb;

alter table public.partner add constraint partner_default_pax_tiers_shape check (
  default_pax_tiers is null
  or (jsonb_typeof(default_pax_tiers) = 'array'
      and jsonb_array_length(default_pax_tiers) between 1 and 10)
);

-- Column guard: only Admin (any office of the tenant — row RLS already anchors the tenant) or
-- Master over the partner's office TREE may create/replace/remove a partner tier setup.
-- SECURITY DEFINER + pinned search_path (0064/0065 pattern). auth.uid() NULL means a trusted
-- server context (postgres/service-role migrations, seeds) — RLS has already decided row access
-- for clients, and client roles always carry a uid, so the escape can never widen client access.
create or replace function private.partner_pax_tiers_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and new.default_pax_tiers is not distinct from old.default_pax_tiers then
    return new;  -- column untouched → other partner fields keep their existing rules
  end if;
  if tg_op = 'INSERT' and new.default_pax_tiers is null then
    return new;  -- plain partner creation without a setup
  end if;
  if private.auth_role() = 'admin'
     or (private.auth_role() = 'master' and private.auth_can_see_office(new.office_id)) then
    return new;
  end if;
  raise exception 'PARTNER_PAX_TIERS_FORBIDDEN' using errcode = 'insufficient_privilege';
end $$;

drop trigger if exists partner_pax_tiers_guard on public.partner;
create trigger partner_pax_tiers_guard
  before insert or update of default_pax_tiers on public.partner
  for each row execute function private.partner_pax_tiers_guard();

-- Audit partner changes through the EXISTING generic capture (0036 pattern).
drop trigger if exists audit_partner on public.partner;
create trigger audit_partner
  after insert or update or delete on public.partner
  for each row execute function private.audit_capture();

commit;
