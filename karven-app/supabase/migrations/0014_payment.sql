-- 0014: payments (operational finance MVP). Client payments now; supplier kind reserved
-- for when the operational cost layer exists. Never hard-delete — use voided.
create table if not exists public.payment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid references public.reservation(id) on delete cascade,
  invoice_id uuid references public.invoice(id) on delete set null,
  kind text not null default 'client' check (kind in ('client','supplier')),
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null default 'USD',
  paid_on date not null default current_date,
  method text,
  reference text,
  note text,
  voided boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists payment_invoice_idx on public.payment (invoice_id);
create index if not exists payment_reservation_idx on public.payment (reservation_id);

alter table public.payment enable row level security;

create policy payment_select on public.payment for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy payment_write on public.payment for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
