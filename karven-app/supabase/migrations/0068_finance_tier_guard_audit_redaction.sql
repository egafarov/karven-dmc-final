-- 0068: S3 follow-up — two enforcement gaps closed after owner review (2026-07-16;
-- LEG-008/009/010 runtime directives):
--
--   A. Finance quotation-tier DB enforcement. The server actions (assertQuotationAuthor)
--      and the UI already refuse Finance authoring, but the 0009 quotation_write policy
--      allows own-office row writes for ANY role, so an authenticated Finance session could
--      technically write snapshot.tiers through PostgREST directly. Per the owner's
--      directive ("нельзя оставлять известный путь обхода"), a NARROW BEFORE trigger now
--      blocks Finance INSERTs (authoring) and any Finance UPDATE that changes
--      snapshot->'tiers' or snapshot->'tiersOrigin'. Everything else keeps the existing
--      RLS posture: no policy rewrites, other roles untouched, non-tier Finance updates
--      untouched. This supersedes the 2026-07-02 Q1 posture pin for TIER storage only.
--
--   B. Partner audit redaction. 0067 attached the generic private.audit_capture() (0036)
--      to partner; that generic capture stores FULL before/after row JSON, which for
--      partner now includes default_pax_tiers (markup % / per-person $ commercial data)
--      plus other financial fields, and audit_log is readable by admin/master/finance of
--      the whole tenant. Per the owner's directive, partner audit rows now record ONLY:
--      action, partner row id, identity/office fields, tier origin (inherit|custom), tier
--      ROW COUNT and a changed flag — never the tier JSON itself and never the financial
--      fields (credit_limit, credit_days, default_commission_pct, payment_terms, notes).
--      private.audit_capture() itself is untouched (still used by the 0036 tables).
--
-- ============================== ROLLBACK BLOCK ==============================
--   drop trigger if exists quotation_tiers_guard on public.quotation;
--   drop function if exists private.quotation_tiers_guard();
--   drop trigger if exists audit_partner on public.partner;
--   create trigger audit_partner
--     after insert or update or delete on public.partner
--     for each row execute function private.audit_capture();
--   drop function if exists private.partner_audit_capture();
--   drop function if exists private.partner_audit_redact(jsonb);
-- ============================================================================

begin;

-- A. Finance tier guard. SECURITY DEFINER + pinned search_path (0064/0065/0067 pattern).
-- auth.uid() NULL = trusted server context (postgres/service-role migrations, seeds) —
-- client roles always carry a uid, so the escape can never widen client access. Fires on
-- INSERT and on UPDATEs whose SET list touches snapshot (tiers live ONLY inside snapshot).
create or replace function private.quotation_tiers_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then return new; end if;
  if private.auth_role() is distinct from 'finance' then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'FINANCE_QUOTATION_AUTHORING_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  if (new.snapshot -> 'tiers') is distinct from (old.snapshot -> 'tiers')
     or (new.snapshot -> 'tiersOrigin') is distinct from (old.snapshot -> 'tiersOrigin') then
    raise exception 'FINANCE_QUOTATION_TIERS_FORBIDDEN' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

drop trigger if exists quotation_tiers_guard on public.quotation;
create trigger quotation_tiers_guard
  before insert or update of snapshot on public.quotation
  for each row execute function private.quotation_tiers_guard();

-- B1. Redacted partner payload for audit rows: strip the tier JSON and the financial
-- fields, keep identity/office/status, and summarize the setup as origin + row count.
create or replace function private.partner_audit_redact(v_row jsonb)
returns jsonb language sql immutable as $$
  select (v_row - 'default_pax_tiers' - 'credit_limit' - 'credit_days'
                - 'default_commission_pct' - 'payment_terms' - 'notes')
      || jsonb_build_object(
           'pax_tiers_origin',
             case when jsonb_typeof(v_row -> 'default_pax_tiers') = 'array'
                  then 'custom' else 'inherit' end,
           'pax_tiers_rows',
             case when jsonb_typeof(v_row -> 'default_pax_tiers') = 'array'
                  then jsonb_array_length(v_row -> 'default_pax_tiers') else 0 end);
$$;

-- B2. Partner-dedicated capture (0036 shape, redacted payloads). A custom→custom tier
-- replacement with the same row count still produces an audit row (the change test runs
-- on the FULL rows, not the redacted payloads), flagged by pax_tiers_changed — the
-- redaction can hide values, never actions.
create or replace function private.partner_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_tenant uuid; v_row uuid; v_before jsonb; v_after jsonb; v_reason text;
begin
  if (tg_op = 'DELETE') then
    v_tenant := old.tenant_id; v_row := old.id;
    v_before := private.partner_audit_redact(to_jsonb(old)); v_after := null;
  elsif (tg_op = 'UPDATE') then
    if to_jsonb(old) = to_jsonb(new) then return new; end if;   -- nothing changed at all
    v_tenant := new.tenant_id; v_row := new.id;
    v_before := private.partner_audit_redact(to_jsonb(old));
    v_after  := private.partner_audit_redact(to_jsonb(new))
             || jsonb_build_object('pax_tiers_changed',
                  new.default_pax_tiers is distinct from old.default_pax_tiers);
  else -- INSERT
    v_tenant := new.tenant_id; v_row := new.id;
    v_before := null; v_after := private.partner_audit_redact(to_jsonb(new));
  end if;
  v_reason := nullif(current_setting('audit.reason', true), '');
  insert into public.audit_log(tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
  values (v_tenant, auth.uid(), tg_table_name, v_row, tg_op, v_before, v_after, v_reason);
  if (tg_op = 'DELETE') then return old; else return new; end if;
end $$;

drop trigger if exists audit_partner on public.partner;
create trigger audit_partner
  after insert or update or delete on public.partner
  for each row execute function private.partner_audit_capture();

commit;
