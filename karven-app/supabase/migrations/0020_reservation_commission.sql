-- 0020: commissions earned on a reservation (restaurant/shop/guide kickbacks) = operational income.
create table if not exists public.reservation_commission (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  source text not null default 'other' check (source in ('restaurant','shop','guide','transport','other')),
  description text not null,
  amount numeric(14,2) not null default 0,
  currency text not null default 'USD',
  status text not null default 'expected' check (status in ('expected','received','cancelled')),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists reservation_commission_idx on public.reservation_commission (reservation_id);

alter table public.reservation_commission enable row level security;

create policy reservation_commission_select on public.reservation_commission for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy reservation_commission_write on public.reservation_commission for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
