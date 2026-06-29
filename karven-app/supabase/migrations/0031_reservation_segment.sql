-- 0031: co-work reservation segments. A multi-office tour is split into segments, one per
-- operating office (incl. virtual offices). The LEAD office (the reservation owner) invoices the
-- partner for the whole tour and OWES each other office its segment selling price. Each office's
-- own costs/margins stay private to that office; this table only carries the inter-office price.
create table if not exists public.reservation_segment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  reservation_id uuid not null references public.reservation(id) on delete cascade,
  office_id uuid not null references public.office(id),
  country text,
  label text not null default 'Segment',
  segment_sell numeric(14,2) not null default 0,   -- this office's segment selling price (sale currency)
  currency text not null default 'USD',
  is_lead boolean not null default false,           -- the lead office (invoices the partner)
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists reservation_segment_idx on public.reservation_segment (reservation_id);

alter table public.reservation_segment enable row level security;
-- visible to: the operating office of the segment, Master/Finance/Admin, and the LEAD office
-- (the office that owns the parent reservation) so it can manage the whole settlement.
create policy reservation_segment_select on public.reservation_segment for select
  using (tenant_id = private.auth_tenant_id() and (
    office_id = private.auth_office_id()
    or private.auth_role() in ('admin','master','finance')
    or reservation_id in (select id from public.reservation where office_id = private.auth_office_id())
  ));
create policy reservation_segment_write on public.reservation_segment for all
  using (tenant_id = private.auth_tenant_id() and (
    office_id = private.auth_office_id()
    or private.auth_role() in ('admin','master','finance')
    or reservation_id in (select id from public.reservation where office_id = private.auth_office_id())
  ))
  with check (tenant_id = private.auth_tenant_id() and (
    office_id = private.auth_office_id()
    or private.auth_role() in ('admin','master','finance')
    or reservation_id in (select id from public.reservation where office_id = private.auth_office_id())
  ));
