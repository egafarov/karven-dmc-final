-- 0010 M7: B2B partner mini-CRM (operational, NOT a sales pipeline).
-- partner + partner_contact; link quotation/reservation to a real partner (keep
-- partner_name as a denormalized label). Never hard-delete: use active=false.

create table if not exists public.partner (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),     -- owning office
  code text not null,
  name text not null,
  country text,
  tier text not null default 'regular' check (tier in ('strategic','regular','occasional','test')),
  status text not null default 'active' check (status in ('active','prospective','dormant','blocked')),
  source_markets text,
  languages text,
  segment_focus text,                                        -- Group/FIT/MICE/series...
  currency text not null default 'USD',                      -- billing currency
  credit_limit numeric(14,2),                                -- null/<=0 = no limit
  credit_days int not null default 0,
  default_commission_pct numeric(6,3) not null default 0,
  payment_terms text,                                        -- prepaid / deposit / credit-N
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (tenant_id, code)
);
create index if not exists partner_office_idx on public.partner (tenant_id, office_id, status);

create table if not exists public.partner_contact (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  partner_id uuid not null references public.partner(id) on delete cascade,
  name text not null,
  role text not null default 'other' check (role in ('reservations','operations','accounting','management','sales','other')),
  email text,
  phone text,
  channel text check (channel in ('email','whatsapp','phone','telegram')),
  language text,
  is_decision_maker boolean not null default false,
  is_emergency boolean not null default false,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists partner_contact_idx on public.partner_contact (partner_id);

-- link quotation + reservation to a real partner (nullable; partner_name stays as label)
alter table public.quotation   add column if not exists partner_id uuid references public.partner(id);
alter table public.reservation add column if not exists partner_id uuid references public.partner(id);
create index if not exists quotation_partner_idx   on public.quotation (partner_id);
create index if not exists reservation_partner_idx on public.reservation (partner_id);

alter table public.partner         enable row level security;
alter table public.partner_contact enable row level security;

create policy partner_select on public.partner for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy partner_write on public.partner for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));

create policy partner_contact_select on public.partner_contact for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy partner_contact_write on public.partner_contact for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
