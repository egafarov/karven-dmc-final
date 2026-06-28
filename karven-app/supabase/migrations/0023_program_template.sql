-- 0023: reusable program / Sales Itinerary templates (itinerary structure + service logic
-- + last pricing snapshot). Loaded into the quote builder and recalculated for a new partner.
create table if not exists public.program_template (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  name text not null,
  market text not null default 'group' check (market in ('group','individual')),
  notes text,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists program_template_idx on public.program_template (tenant_id, office_id);

alter table public.program_template enable row level security;

create policy program_template_select on public.program_template for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy program_template_write on public.program_template for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master')));
