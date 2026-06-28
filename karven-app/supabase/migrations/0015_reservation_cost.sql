-- 0015: supplier cost lines per reservation (operational cost ledger → reservation P&L).
create table if not exists public.reservation_cost (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  supplier_id uuid references public.supplier(id),
  category text not null default 'other' check (category in ('hotel','transport','restaurant','guide','entrance','other')),
  description text not null,
  amount numeric(14,2) not null default 0,
  currency text not null default 'USD',
  cost_date date,
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists reservation_cost_idx on public.reservation_cost (reservation_id);

alter table public.reservation_cost enable row level security;

create policy reservation_cost_select on public.reservation_cost for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy reservation_cost_write on public.reservation_cost for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
