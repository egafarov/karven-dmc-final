-- 0044: Transport catalogue (Wave 1 port of DMC_Transport_Module).
-- THIS VERSION: transport cost is entered MANUALLY per quotation. This catalogue is reference data:
--  * vehicle_type — name + max capacity → auto-suggest a vehicle by group size + over-capacity warning
--  * transport_company (+ contacts, fleet) — who supplied the vehicle / who we owe (AP at reservation)
--  * transport_route — standard legs & one-way km (REFERENCE ONLY; future km×rate auto-pricing)
-- Tenant-shared; write admin/master/supervisor.

create table if not exists public.vehicle_type (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  name text not null,
  category text not null default 'Other' check (category in ('Sedan','Van','Minibus','Midibus','Coach','Other')),
  max_capacity int not null default 0 check (max_capacity >= 0),
  suggested_min int not null default 0 check (suggested_min >= 0),
  note text, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists vehicle_type_tenant_idx on public.vehicle_type (tenant_id, max_capacity);

create table if not exists public.transport_company (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  code text, name text not null, country text, city text, phone text, email text, address text,
  legal_details text, fleet text, notes text, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists transport_company_tenant_idx on public.transport_company (tenant_id, city);

create table if not exists public.transport_company_contact (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  company_id uuid not null references public.transport_company(id) on delete cascade,
  first_name text, last_name text, mobile text, note text,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists transport_company_contact_idx on public.transport_company_contact (company_id);

create table if not exists public.transport_route (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  country text, from_place text, to_place text,
  km int not null default 0 check (km >= 0),
  drive_time text, note text, active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists transport_route_tenant_idx on public.transport_route (tenant_id, country);

alter table public.vehicle_type enable row level security;
alter table public.transport_company enable row level security;
alter table public.transport_company_contact enable row level security;
alter table public.transport_route enable row level security;
do $$ declare t text; begin
  foreach t in array array['vehicle_type','transport_company','transport_company_contact','transport_route'] loop
    execute format('create policy %1$s_select on public.%1$s for select using (tenant_id = private.auth_tenant_id())', t);
    execute format('create policy %1$s_write on public.%1$s for all using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array[''admin'',''master'',''supervisor''])) with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array[''admin'',''master'',''supervisor'']))', t);
  end loop;
end $$;

-- seed vehicle types
insert into public.vehicle_type (tenant_id, name, category, max_capacity, suggested_min, note)
select '00000000-0000-0000-0000-000000000001', v.name, v.cat, v.cap, v.smin, v.note
from (values
  ('Sedan','Sedan',3,1,'City transfers, FIT'),('Van','Van',7,4,'Small groups'),
  ('Sprinter','Minibus',14,8,'≤14 seats'),('Midi-bus','Midibus',32,15,'≤32 seats; 10+1 alt option'),
  ('Big bus','Coach',50,33,'Large groups')
) as v(name,cat,cap,smin,note)
where not exists (select 1 from public.vehicle_type x where x.tenant_id='00000000-0000-0000-0000-000000000001' and x.name=v.name);

-- seed companies
insert into public.transport_company (tenant_id, code, name, country, city, phone, email, address, legal_details, fleet, notes)
select '00000000-0000-0000-0000-000000000001', v.code, v.name, 'Azerbaijan', v.city, v.phone, v.email, v.addr, v.legal, v.fleet, v.note
from (values
  ('AFN','AFN LLC','Baku','+994 12 …','afn@…','Baku, Azerbaijan','AFN LLC · VOEN 1xxxxxxxx','Mercedes Travego (50)
Neoplan (49)
Sprinter (14)','Main coach supplier; seatbelts on all vehicles.'),
  ('BTR','Baku Transfer Co.','Baku','+994 50 …',null,null,null,null,'Sedans & vans for FIT'),
  ('SHK','Sheki Tourtrans','Sheki','+994 55 …',null,null,null,null,'Regional minibuses')
) as v(code,name,city,phone,email,addr,legal,fleet,note)
where not exists (select 1 from public.transport_company c where c.tenant_id='00000000-0000-0000-0000-000000000001' and c.code=v.code);

insert into public.transport_company_contact (tenant_id, company_id, first_name, mobile, note)
select '00000000-0000-0000-0000-000000000001', c.id, v.fn, v.mob, v.note
from public.transport_company c,
(values ('Rauf','+994 50 …','Dispatch / confirmations'),('Kamran','+994 51 …','Accounts')) as v(fn,mob,note)
where c.tenant_id='00000000-0000-0000-0000-000000000001' and c.code='AFN'
  and not exists (select 1 from public.transport_company_contact x where x.company_id=c.id and x.first_name=v.fn);

-- seed routes
insert into public.transport_route (tenant_id, country, from_place, to_place, km, drive_time, note)
select '00000000-0000-0000-0000-000000000001', v.ctry, v.f, v.t, v.km, v.drive, v.note
from (values
  ('AZ','Baku','Gobustan',65,'1h','Mud volcanoes / petroglyphs'),
  ('AZ','Baku','Gabala',220,'3h30',''),
  ('AZ','Baku','Sheki',325,'5h','Often with Shamakhi stop'),
  ('GE','Tbilisi','Kazbegi',155,'3h','Military Highway'),
  ('GE','Tbilisi','Telavi (Kakheti)',95,'2h','Wine region'),
  ('GE','Tbilisi','Gori',86,'1h20','Uplistsikhe / Stalin museum'),
  ('AZ/GE','Baku','Tbilisi (via Lagodekhi)',560,'8h','Cross-border; double vehicle+guide rule')
) as v(ctry,f,t,km,drive,note)
where not exists (select 1 from public.transport_route r where r.tenant_id='00000000-0000-0000-0000-000000000001' and r.from_place=v.f and r.to_place=v.t);
