-- 0049: capture fields for the Tour Library + program-template version history.
-- Tour Library (read-only aggregation) filters by tour countries / halal / source-market.
-- source-market is read from the linked partner; countries + halal are captured here.
-- A "tour" identity that spans partners = the program_template; quotations link via template_id.

-- 1) Quotation capture fields ------------------------------------------------
alter table public.quotation add column if not exists countries     text[] not null default '{}';
alter table public.quotation add column if not exists halal_friendly boolean not null default false;
alter table public.quotation add column if not exists template_id    uuid references public.program_template(id);
create index if not exists quotation_template_idx on public.quotation (template_id);

-- 2) Program-template capture fields ----------------------------------------
alter table public.program_template add column if not exists countries     text[] not null default '{}';
alter table public.program_template add column if not exists halal_friendly boolean not null default false;
alter table public.program_template add column if not exists version        int    not null default 1;

-- 3) Program-template version history ---------------------------------------
-- Each Recalculate / revision preserves the prior snapshot as a numbered version.
create table if not exists public.program_template_version (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  template_id uuid not null references public.program_template(id) on delete cascade,
  version int not null,
  snapshot jsonb not null,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (template_id, version)
);
create index if not exists program_template_version_idx
  on public.program_template_version (tenant_id, template_id, version);

alter table public.program_template_version enable row level security;

create policy ptv_select on public.program_template_version for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy ptv_write on public.program_template_version for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
