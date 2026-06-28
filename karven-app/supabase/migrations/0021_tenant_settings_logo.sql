-- 0021: optional logo URL for document headers.
alter table public.tenant_settings add column if not exists logo_url text;
