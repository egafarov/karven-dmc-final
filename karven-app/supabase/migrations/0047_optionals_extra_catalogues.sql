-- 0047: Optionals catalogue + Extra/Custom services catalogue (Wave 1).
-- These are REUSABLE libraries (pick into a reservation), distinct from the per-reservation
-- optional_tour rows. Tenant-shared reference data; write admin/master/supervisor.
--  * optional_catalog (+ optional_catalog_cost lines): reusable optional excursions/meals with
--    price pp, min pax, description (Option of the day), cost lines (pp/group), guide/TL/operator
--    commissions (% or fixed $/pp). Cost/margin/commission are profit-sensitive (gated in UI).
--  * extra_service: one-off / MICE-like services (masterclass, gala, AV, yacht, photographer, permit)
--    with a unit (PP/PG/item/day), cost, owning office (co-work attribution), commission flag.

create table if not exists public.optional_catalog (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid references public.office(id),
  name text not null, city text, country text,
  type text not null default 'excursion' check (type in ('excursion','meal')),
  description text,
  price_pp numeric(12,2) not null default 0 check (price_pp >= 0),
  currency text not null default 'USD',
  min_pax int not null default 1 check (min_pax >= 1),
  guide_kind text not null default 'pct' check (guide_kind in ('pct','fixed')), guide_val numeric(12,2) not null default 0,
  tl_kind text not null default 'pct' check (tl_kind in ('pct','fixed')),       tl_val numeric(12,2) not null default 0,
  op_kind text not null default 'pct' check (op_kind in ('pct','fixed')),       op_val numeric(12,2) not null default 0,
  validity_note text, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists optional_catalog_idx on public.optional_catalog (tenant_id, city);

create table if not exists public.optional_catalog_cost (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  optional_id uuid not null references public.optional_catalog(id) on delete cascade,
  label text, supplier text,
  basis text not null default 'pp' check (basis in ('pp','group')),
  amount numeric(12,2) not null default 0 check (amount >= 0),
  currency text not null default 'USD',
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists optional_catalog_cost_idx on public.optional_catalog_cost (optional_id);

create table if not exists public.extra_service (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid references public.office(id),
  name text not null, supplier text, city text,
  type text not null default 'Other',
  unit text not null default 'PG' check (unit in ('PP','PG','item','day')),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  currency text not null default 'USD',
  min_pax int not null default 1 check (min_pax >= 1),
  lead_time text, commissionable boolean not null default false,
  note text, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists extra_service_idx on public.extra_service (tenant_id, type);

alter table public.optional_catalog enable row level security;
alter table public.optional_catalog_cost enable row level security;
alter table public.extra_service enable row level security;
do $$ declare t text; begin
  foreach t in array array['optional_catalog','extra_service'] loop
    execute format('create policy %1$s_select on public.%1$s for select using (tenant_id = private.auth_tenant_id())', t);
    execute format('create policy %1$s_write on public.%1$s for all using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array[''admin'',''master'',''supervisor''])) with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array[''admin'',''master'',''supervisor'']))', t);
  end loop;
end $$;
create policy optional_catalog_cost_select on public.optional_catalog_cost for select
  using (exists (select 1 from public.optional_catalog o where o.id = optional_id and o.tenant_id = private.auth_tenant_id()));
create policy optional_catalog_cost_write on public.optional_catalog_cost for all
  using (exists (select 1 from public.optional_catalog o where o.id = optional_id and o.tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor'])))
  with check (exists (select 1 from public.optional_catalog o where o.id = optional_id and o.tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor'])));

-- seed optionals
insert into public.optional_catalog (tenant_id, name, city, country, type, description, price_pp, currency, min_pax, guide_kind, guide_val, tl_kind, tl_val, op_kind, op_val)
select '00000000-0000-0000-0000-000000000001', v.name, v.city, v.ctry, v.type, v.descr, v.price, 'USD', v.minp, 'pct', v.g, 'pct', v.tl, 'pct', v.op
from (values
  ('Mtkvari River Boat Cruise','Tbilisi','GE','excursion','Optional evening cruise on the Mtkvari (Kura) River through the illuminated Old Town.',34,10,5,10,10),
  ('Welcome Dinner with Folklore Show','Baku','AZ','meal','Set dinner at a traditional Old-City restaurant with live Azerbaijani folklore music and dance.',59,10,5,10,10),
  ('Wine Tasting — Baku','Baku','AZ','meal','Guided tasting of five Azerbaijani wines with light snacks at a city wine house.',25,6,5,10,0)
) as v(name,city,ctry,type,descr,price,minp,g,tl,op)
where not exists (select 1 from public.optional_catalog o where o.tenant_id='00000000-0000-0000-0000-000000000001' and o.name=v.name);

insert into public.optional_catalog_cost (tenant_id, optional_id, label, supplier, basis, amount, currency)
select '00000000-0000-0000-0000-000000000001', o.id, v.label, v.sup, v.basis, v.amt, v.ccy
from public.optional_catalog o,
(values ('Mtkvari River Boat Cruise','Boat charter','Tbilisi River Co.','group',260,'GEL'),
        ('Mtkvari River Boat Cruise','Local escort','freelance','group',40,'GEL'),
        ('Welcome Dinner with Folklore Show','Set dinner pp','Sehrli Tendir','pp',35,'AZN'),
        ('Welcome Dinner with Folklore Show','Folklore ensemble','Folk Group','group',350,'AZN'),
        ('Wine Tasting — Baku','Tasting set pp','Meyser Wine House','pp',12,'AZN')) as v(optname,label,sup,basis,amt,ccy)
where o.tenant_id='00000000-0000-0000-0000-000000000001' and o.name=v.optname
  and not exists (select 1 from public.optional_catalog_cost c where c.optional_id=o.id and c.label=v.label);

-- seed extra services (owning office = AZ / GE by code)
insert into public.extra_service (tenant_id, office_id, name, supplier, city, type, unit, cost, currency, min_pax, lead_time, commissionable, active)
select '00000000-0000-0000-0000-000000000001',
       (select id from public.office where tenant_id='00000000-0000-0000-0000-000000000001' and code=v.off),
       v.svc, v.sup, v.city, v.type, v.unit, v.cost, v.ccy, v.minp, v.lead, v.comm, true
from (values
  ('AZ','Carpet-weaving masterclass','Azer Ilme','Baku','Masterclass','PP',25,'AZN',8,'3 d',false),
  ('AZ','Mugham live trio','Mugham Club','Baku','Entertainment','PG',300,'AZN',1,'2 d',false),
  ('AZ','Fireworks display','PyroCaspian','Baku','Entertainment','item',1500,'USD',1,'10 d',false),
  ('GE','Gala dinner décor & staging','EventPro GE','Tbilisi','Gala','PG',800,'GEL',1,'7 d',false),
  ('GE','Wine-blending masterclass','Khareba','Kakheti','Masterclass','PP',40,'GEL',6,'4 d',true),
  ('AZ','Photographer (full day)','Lens Studio','Baku','Photography','day',200,'USD',1,'2 d',false),
  ('AZ','Conference AV package','AV Tech','Baku','AV / Equipment','day',600,'USD',1,'5 d',false),
  ('AZ','Yacht charter (3h)','Caspian Yachts','Baku','Special transport','item',900,'USD',1,'5 d',false)
) as v(off,svc,sup,city,type,unit,cost,ccy,minp,lead,comm)
where not exists (select 1 from public.extra_service e where e.tenant_id='00000000-0000-0000-0000-000000000001' and e.name=v.svc);
