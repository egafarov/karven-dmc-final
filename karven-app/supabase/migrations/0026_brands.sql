-- 0026: multiple tenant brands (white-label). A reservation's documents use, in order:
-- reservation.brand_id (per-reservation override) → partner.default_brand_id → the tenant default brand.
create table if not exists public.brand (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  name text not null default 'MICE&Travel',
  tagline text,
  contact_email text,
  contact_phone text,
  emergency_contact text,
  address text,
  website text,
  bank_details text,
  invoice_notes text,
  logo_url text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists brand_tenant_idx on public.brand (tenant_id);
-- at most one default brand per tenant
create unique index if not exists brand_one_default_per_tenant on public.brand (tenant_id) where is_default;

alter table public.brand enable row level security;
create policy brand_select on public.brand for select
  using (tenant_id = private.auth_tenant_id());
create policy brand_write on public.brand for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master'))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() in ('admin','master'));

alter table public.partner add column if not exists default_brand_id uuid references public.brand(id);
alter table public.reservation add column if not exists brand_id uuid references public.brand(id);

-- seed one default brand per tenant from its existing tenant_settings (keeps current docs unchanged)
insert into public.brand (tenant_id, name, tagline, contact_email, contact_phone, emergency_contact, address, website, bank_details, invoice_notes, logo_url, is_default)
select t.id,
       coalesce(ts.brand_name, 'MICE&Travel'),
       ts.tagline, ts.contact_email, ts.contact_phone, ts.emergency_contact,
       ts.address, ts.website, ts.bank_details, ts.invoice_notes, ts.logo_url, true
from public.tenant t
left join public.tenant_settings ts on ts.tenant_id = t.id
where not exists (select 1 from public.brand b where b.tenant_id = t.id and b.is_default);
