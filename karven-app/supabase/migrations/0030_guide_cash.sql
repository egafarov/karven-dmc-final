-- 0030: guide cash float — operational cash the guide holds during a tour (NOT part of P&L;
-- P&L already counts optionals profit + cost lines). Tracks advances given, on-site cash
-- collected, cash expenses paid, and returns, so the guide's hand reconciles to zero at the end.
-- kind: advance = company → guide; collection = guide collects on-site cash; expense = guide
-- pays cash; return = guide → company. Balance held = advance + collection − expense − return.
create table if not exists public.guide_cash (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid not null references public.office(id),
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  guide_name text not null default 'Guide',
  kind text not null default 'advance' check (kind in ('advance','collection','expense','return')),
  amount numeric(14,2) not null default 0,
  currency text not null default 'USD',
  spent_on date,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists guide_cash_idx on public.guide_cash (reservation_id);

alter table public.guide_cash enable row level security;
create policy guide_cash_select on public.guide_cash for select
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
create policy guide_cash_write on public.guide_cash for all
  using (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')))
  with check (tenant_id = private.auth_tenant_id()
         and (office_id = private.auth_office_id() or private.auth_role() in ('admin','master','finance')));
