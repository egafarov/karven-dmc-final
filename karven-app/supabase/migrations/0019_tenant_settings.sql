-- 0019: tenant brand & requisites for document headers (replaces hardcoded brand).
create table if not exists public.tenant_settings (
  tenant_id uuid primary key references public.tenant(id) on delete cascade,
  brand_name text not null default 'MICE&Travel',
  tagline text,
  contact_email text,
  contact_phone text,
  emergency_contact text,
  address text,
  website text,
  bank_details text,
  invoice_notes text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table public.tenant_settings enable row level security;

create policy tenant_settings_select on public.tenant_settings for select
  using (tenant_id = private.auth_tenant_id());
create policy tenant_settings_write on public.tenant_settings for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master'))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master'));
