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
--   B. Partner audit — ALLOWLIST, first attached HERE (deliberately NOT in 0067: the
--      generic 0036 capture stores full before/after row JSON, so even a seconds-long
--      intermediate state would leak default_pax_tiers markup % / per-person $ plus
--      credit/payment fields into audit_log, readable by admin/master/finance of the
--      whole tenant). The payload is built with jsonb_build_object from a strict
--      allowlist — EXACTLY tenant_id, office_id, pax_tiers_origin (inherit|custom) and
--      pax_tiers_rows, plus pax_tiers_changed on UPDATE after_json. Never the tier JSON,
--      never commercial or free-text fields, never the full row; a future partner column
--      can never enter automatically (allowlist, not denylist). actor / action /
--      table_name / row_id / created_at / reason live in audit_log's own columns (0036)
--      and are not duplicated inside the JSON. private.audit_capture() itself is
--      untouched (still used by the 0036 tables).
--
-- ============================== ROLLBACK BLOCK ==============================
--   drop trigger if exists quotation_tiers_guard on public.quotation;
--   drop function if exists private.quotation_tiers_guard();
--   drop trigger if exists audit_partner on public.partner;   -- pre-0068 state: NO partner audit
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

-- B1. ALLOWLIST audit payload (never derived from the full row): exactly tenant_id,
-- office_id, tier origin and tier row count. audit_log's own columns already carry
-- actor / action / table_name / row_id / created_at / reason — not duplicated here.
create or replace function private.partner_audit_redact(v_row jsonb)
returns jsonb language sql immutable set search_path to 'public' as $$
  select jsonb_build_object(
    'tenant_id', v_row -> 'tenant_id',
    'office_id', v_row -> 'office_id',
    'pax_tiers_origin',
      case when jsonb_typeof(v_row -> 'default_pax_tiers') = 'array'
           then 'custom' else 'inherit' end,
    'pax_tiers_rows',
      case when jsonb_typeof(v_row -> 'default_pax_tiers') = 'array'
           then jsonb_array_length(v_row -> 'default_pax_tiers') else 0 end);
$$;

-- B2. Partner-dedicated capture (0036 shape, ALLOWLIST payloads). A custom→custom tier
-- replacement with the same row count still produces an audit row (the change test runs
-- on the FULL rows, not the allowlist payloads), flagged by pax_tiers_changed — the
-- allowlist can hide values, never actions.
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

-- Least-privilege EXECUTE hardening: both guards and the capture are trigger-only (EXECUTE
-- is checked once at CREATE TRIGGER time, never per-DML), and the redact helper runs only
-- inside the DEFINER capture as its owner — no client role may call any of them directly.
revoke all on function private.quotation_tiers_guard() from public, anon, authenticated;
revoke all on function private.partner_audit_redact(jsonb) from public, anon, authenticated;
revoke all on function private.partner_audit_capture() from public, anon, authenticated;

commit;
