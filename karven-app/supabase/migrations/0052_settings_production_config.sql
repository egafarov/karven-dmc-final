-- 0052: P1-A settings production config (owner decision D11, 2 July 2026).
-- Additive only — empty config = unchanged behavior everywhere.
--   tenant_settings.config : tenant-level production settings (P1-A1: fxDefaults;
--                            later sub-batches add markupLadder/childPolicy/docRules/numbering).
--   brand.stamp_url / brand.show_stamp : per-brand stamp & signature (P1-A4; Voucher + Invoice only, D5).
-- STAGING ONLY — production migration explicitly deferred (D11).

alter table public.tenant_settings add column if not exists config jsonb not null default '{}';
alter table public.brand add column if not exists stamp_url text;
alter table public.brand add column if not exists show_stamp boolean not null default false;

-- No RLS changes: existing tenant_settings/brand policies already restrict writes to admin/master (0019/0026).
