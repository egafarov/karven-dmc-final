-- 0041: Landmarks / sights catalogue (Wave 1 port of DMC_Landmarks_Module prototype).
-- Reference data shared across the tenant: museums & sights with fee, currency, visit duration
-- (drives the itinerary-constructor block size), closed weekdays (drives the closed-day warning),
-- guide/driver entry, own-museum-guide cost, and an itinerary description. Plus combined tickets.
-- closed_days = weekday ints 0=Sun..6=Sat (empty = open daily). Catalogue, not office-private:
-- tenant-scoped read; write = admin/master/supervisor (same as the blackout calendar).

create table if not exists public.landmark (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  code text,
  name text not null,
  country text,
  city text,
  type text not null default 'Historical' check (type in ('Historical','Religious','Natural','Museum','Monument','Other')),
  paid boolean not null default true,
  fee numeric(12,2) not null default 0 check (fee >= 0),
  currency text not null default 'USD',
  duration_min int not null default 0 check (duration_min >= 0),
  closed_days smallint[] not null default '{}',
  guide text not null default 'Free' check (guide in ('Free','Paid')),
  driver text not null default 'Free' check (driver in ('Free','Paid','n/a')),
  museum_guide_required boolean not null default false,
  museum_guide_cost numeric(12,2) not null default 0 check (museum_guide_cost >= 0),
  museum_guide_currency text,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists landmark_tenant_idx on public.landmark (tenant_id, city, type);

create table if not exists public.landmark_combo (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  name text not null,
  price numeric(12,2) not null default 0 check (price >= 0),
  currency text not null default 'USD',
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index if not exists landmark_combo_tenant_idx on public.landmark_combo (tenant_id);

create table if not exists public.landmark_combo_member (
  combo_id uuid not null references public.landmark_combo(id) on delete cascade,
  landmark_id uuid not null references public.landmark(id) on delete cascade,
  primary key (combo_id, landmark_id)
);

alter table public.landmark enable row level security;
alter table public.landmark_combo enable row level security;
alter table public.landmark_combo_member enable row level security;

-- read: anyone in the tenant; write: admin/master/supervisor
create policy landmark_select on public.landmark for select
  using (tenant_id = private.auth_tenant_id());
create policy landmark_write on public.landmark for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));

create policy landmark_combo_select on public.landmark_combo for select
  using (tenant_id = private.auth_tenant_id());
create policy landmark_combo_write on public.landmark_combo for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));

-- member rows inherit visibility/permission from their combo (same tenant)
create policy landmark_combo_member_select on public.landmark_combo_member for select
  using (exists (select 1 from public.landmark_combo c where c.id = combo_id and c.tenant_id = private.auth_tenant_id()));
create policy landmark_combo_member_write on public.landmark_combo_member for all
  using (exists (select 1 from public.landmark_combo c where c.id = combo_id and c.tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor'])))
  with check (exists (select 1 from public.landmark_combo c where c.id = combo_id and c.tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor'])));

-- seed: the prototype's Azerbaijan landmarks for the MICE&Travel tenant (idempotent by code)
insert into public.landmark (tenant_id, code, name, country, city, type, paid, fee, currency, duration_min, closed_days, guide, driver, museum_guide_required, museum_guide_cost, museum_guide_currency, description)
select '00000000-0000-0000-0000-000000000001', v.code, v.name, 'Azerbaijan', v.city, v.type, v.paid, v.fee, 'AZN', v.dur, v.closed, v.guide, v.driver, v.mgr, v.mgc, case when v.mgr then 'AZN' end, v.descr
from (values
  ('GOB','Gobustan (petroglyphs)','Absheron','Historical',true,15,90,'{}'::smallint[],'Paid','Free',false,0,'Open-air reserve of 6,000 Stone-Age rock carvings, a UNESCO World Heritage site.'),
  ('MUD','Mud Volcanoes museum','Absheron','Natural',true,15,40,'{}'::smallint[],'Free','Free',false,0,'Field of bubbling mud volcanoes — Azerbaijan has nearly half the world''s total.'),
  ('ATE','Ateshgah (Fire Temple)','Absheron','Religious',true,15,45,'{}'::smallint[],'Free','Free',false,0,'A 17th–18th c. fire temple around a natural gas vent, sacred to Zoroastrians, Hindus and Sikhs of the Silk Road.'),
  ('YAN','Yanardag (Burning Mountain)','Absheron','Natural',true,15,20,'{}'::smallint[],'Free','Free',false,0,'A hillside of natural flames burning continuously from a gas seam.'),
  ('MAI','Maiden Tower','Baku','Historical',true,19,30,'{}'::smallint[],'Free','n/a',false,0,'The 12th-century icon of Baku''s walled Old City, a UNESCO World Heritage monument.'),
  ('SHV','Palace of the Shirvanshahs','Baku','Historical',true,24,60,'{}'::smallint[],'Free','n/a',false,0,'The 15th-century royal seat of the Shirvanshah dynasty in the Old City.'),
  ('HPK','Highland Park (Flame Towers view)','Baku','Monument',false,0,20,'{}'::smallint[],'Free','Free',false,0,'Panoramic terrace over the bay and the Flame Towers; martyrs'' memorial alley.'),
  ('KSP','Khan''s Summer Palace (Sheki)','Sheki','Historical',true,10,60,'{1}'::smallint[],'Paid','Free',true,20,'An 18th-century summer residence famed for its shebeke stained glass and frescoes — UNESCO World Heritage. Closed Mondays.'),
  ('SCV','Sheki Caravanserai','Sheki','Historical',false,0,30,'{}'::smallint[],'Free','Free',false,0,'A restored Silk-Road caravanserai, now a courtyard hotel you can walk through.'),
  ('JUM','Shamakhi Juma Mosque','Shamakhi','Religious',false,0,30,'{}'::smallint[],'Free','Free',false,0,'One of the oldest mosques in the Caucasus, first founded in 743 AD.')
) as v(code,name,city,type,paid,fee,dur,closed,guide,driver,mgr,mgc,descr)
where not exists (select 1 from public.landmark l where l.tenant_id='00000000-0000-0000-0000-000000000001' and l.code = v.code);

-- seed: two combined tickets
insert into public.landmark_combo (tenant_id, name, price, currency)
select '00000000-0000-0000-0000-000000000001', v.name, v.price, 'AZN'
from (values ('Ateshgah + Yanardag', 25), ('Ateshgah + Yanardag + Mud Volcanoes', 35)) as v(name, price)
where not exists (select 1 from public.landmark_combo c where c.tenant_id='00000000-0000-0000-0000-000000000001' and c.name = v.name);

insert into public.landmark_combo_member (combo_id, landmark_id)
select c.id, l.id from public.landmark_combo c
join public.landmark l on l.tenant_id = c.tenant_id
where c.tenant_id='00000000-0000-0000-0000-000000000001'
  and ((c.name='Ateshgah + Yanardag' and l.code in ('ATE','YAN'))
       or (c.name='Ateshgah + Yanardag + Mud Volcanoes' and l.code in ('ATE','YAN','MUD')))
on conflict do nothing;
