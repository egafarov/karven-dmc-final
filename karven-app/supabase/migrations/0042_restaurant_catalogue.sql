-- 0042: Restaurants catalogue (Wave 1 port of DMC_Restaurants_Module).
-- restaurant + restaurant_contact (call-ahead for the Guide Operation Sheet) + restaurant_menu
-- (several per restaurant; cost/pp, group min, under-min price, free-guide-meal-if >= X pax, validity,
-- content — these feed the pricing engine as a per-person meal line). Commissionable restaurants have
-- no prepaid menu: clients pay, restaurant pays us commission, entered per reservation into P/L.
-- Tenant-shared reference data: read = tenant; write = admin/master/supervisor.

create table if not exists public.restaurant (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  code text, name text not null, country text, city text,
  cuisine text,
  capacity int not null default 0 check (capacity >= 0),
  halal text not null default 'Not halal' check (halal in ('Not halal','Halal available','Fully halal')),
  availability text,
  phone text, email text, website text, address text,
  commissionable boolean not null default false,
  commission_pct numeric(6,2) not null default 0 check (commission_pct >= 0),
  commission_note text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists restaurant_tenant_idx on public.restaurant (tenant_id, city);

create table if not exists public.restaurant_contact (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  restaurant_id uuid not null references public.restaurant(id) on delete cascade,
  first_name text, last_name text, position text, mobile text, email text, note text,
  is_call_ahead boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists restaurant_contact_idx on public.restaurant_contact (restaurant_id);

create table if not exists public.restaurant_menu (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  restaurant_id uuid not null references public.restaurant(id) on delete cascade,
  name text not null,
  menu_type text not null default 'Set' check (menu_type in ('Set','Buffet','A la carte','Other')),
  applies text not null default 'Both' check (applies in ('Lunch','Dinner','Both')),
  cost_pp numeric(12,2) not null default 0 check (cost_pp >= 0),
  currency text not null default 'USD',
  valid_to date,
  min_pax int not null default 0 check (min_pax >= 0),
  under_min_price numeric(12,2) not null default 0 check (under_min_price >= 0),
  guide_free_min int not null default 0 check (guide_free_min >= 0),
  content text,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists restaurant_menu_idx on public.restaurant_menu (restaurant_id);

alter table public.restaurant enable row level security;
alter table public.restaurant_contact enable row level security;
alter table public.restaurant_menu enable row level security;

create policy restaurant_select on public.restaurant for select using (tenant_id = private.auth_tenant_id());
create policy restaurant_write on public.restaurant for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));
create policy restaurant_contact_select on public.restaurant_contact for select using (tenant_id = private.auth_tenant_id());
create policy restaurant_contact_write on public.restaurant_contact for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));
create policy restaurant_menu_select on public.restaurant_menu for select using (tenant_id = private.auth_tenant_id());
create policy restaurant_menu_write on public.restaurant_menu for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));

-- seed restaurants for the MICE&Travel tenant (idempotent by code)
insert into public.restaurant (tenant_id, code, name, country, city, cuisine, capacity, halal, availability, commissionable, commission_pct, commission_note, notes)
select '00000000-0000-0000-0000-000000000001', v.code, v.name, 'Azerbaijan', v.city, v.cui, v.cap, v.halal, v.avail, v.comm, v.cpct, v.cnote, v.notes
from (values
  ('NVB','Novbahar','Baku','Azerbaijani',120,'Fully halal','On request',false,0,null,'Reliable for big groups; traditional Azerbaijani.'),
  ('KHZ','Khazar Fish','Baku','Azerbaijani',80,'Halal available','On request',false,0,null,'Fish specialities on the boulevard.'),
  ('GTW','Great Wall','Baku','Chinese',100,'Not halal','On request',false,0,null,'Chinese set menus for Asian groups.'),
  ('KHB','Khan Baghi','Baku','Azerbaijani',150,'Fully halal','Always',false,0,null,'Large garden restaurant.'),
  ('VPK','VIP Karvan','Sheki','Azerbaijani',90,'Fully halal','On request',false,0,null,'Standard Sheki lunch stop.'),
  ('FRZ','Firuze (shop & lunch)','Baku','Azerbaijani',200,'Halal available','Always',true,10,'10% of client spend (meals + shop)','Carpet shop with lunch hall — commission on client purchases & meals.'),
  ('MGM','Mugam Club','Baku','Azerbaijani',70,'Fully halal','On request',false,0,null,'Old City, with live mugham music.')
) as v(code,name,city,cui,cap,halal,avail,comm,cpct,cnote,notes)
where not exists (select 1 from public.restaurant r where r.tenant_id='00000000-0000-0000-0000-000000000001' and r.code=v.code);

-- Novbahar menus + contacts
insert into public.restaurant_menu (tenant_id, restaurant_id, name, menu_type, applies, cost_pp, currency, valid_to, min_pax, under_min_price, guide_free_min, content)
select '00000000-0000-0000-0000-000000000001', r.id, v.name, v.mtype, v.applies, v.cost, 'AZN', v.valid::date, v.minp, v.under, v.gf, v.content
from public.restaurant r,
(values
  ('Local Set Menu A','Set','Both',28,'2026-12-31',10,35,15,'Salads · Qutab · Dushbara soup · Shah Plov · Tea & sweets'),
  ('Local Set Menu B','Set','Dinner',32,'2026-12-31',10,38,15,'Salads · Piti · Lule kebab · Saj · Tea with halva'),
  ('Open Buffet','Buffet','Both',40,'2026-10-31',20,0,20,'Full buffet — hot & cold, dessert station')
) as v(name,mtype,applies,cost,valid,minp,under,gf,content)
where r.tenant_id='00000000-0000-0000-0000-000000000001' and r.code='NVB'
  and not exists (select 1 from public.restaurant_menu m where m.restaurant_id=r.id and m.name=v.name);

insert into public.restaurant_contact (tenant_id, restaurant_id, first_name, last_name, position, mobile, note, is_call_ahead)
select '00000000-0000-0000-0000-000000000001', r.id, v.fn, v.ln, v.pos, v.mob, v.note, v.ca
from public.restaurant r,
(values ('Anar','Hasanov','Manager','+994 50 …','Books fast for groups',true),
        ('Leyla','Mammadova','Reservations','+994 51 …','Evenings',false)) as v(fn,ln,pos,mob,note,ca)
where r.tenant_id='00000000-0000-0000-0000-000000000001' and r.code='NVB'
  and not exists (select 1 from public.restaurant_contact c where c.restaurant_id=r.id and c.first_name=v.fn and c.last_name=v.ln);
