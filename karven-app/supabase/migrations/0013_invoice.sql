-- 0013: invoices (operational, MVP). One invoice per reservation; editable lines (jsonb)
-- before sending. Finance + office-owners can write. office-private RLS.
create table if not exists public.invoice (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  number text not null,
  partner_name text,
  currency text not null default 'USD',
  status text not null default 'draft' check (status in ('draft','sent','paid','cancelled')),
  issue_date date not null default current_date,
  due_date date,
  lines jsonb not null default '[]'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (tenant_id, number),
  unique (reservation_id)
);
create index if not exists invoice_office_idx on public.invoice (tenant_id, office_id, status);

alter table public.invoice enable row level security;

create policy invoice_select on public.invoice for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy invoice_write on public.invoice for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
