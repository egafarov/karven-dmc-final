-- 0043: Guides catalogue (Wave 1 port of DMC_Guides_Module).
-- guide profile (languages, guide-driver, hometown, rating [Admin-only], license, expenses policy)
-- + guide_rate (rates by service type; a guide service is a GROUP cost in pricing, divided across
-- paying pax, never charged to tour leaders). Tenant-shared; write admin/master/supervisor.
-- Rating is editable by Admin only — enforced in the server action.

create table if not exists public.guide (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  code text,
  first_name text not null,
  last_name text not null,
  nickname text,
  languages text[] not null default '{}',
  dob date,
  license text,
  guide_driver boolean not null default false,
  hometown text,
  rating smallint not null default 0 check (rating between 0 and 10),
  expense_arrangement text not null default 'Allowance' check (expense_arrangement in ('Allowance','Stays with group')),
  private_notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists guide_tenant_idx on public.guide (tenant_id, hometown);

create table if not exists public.guide_rate (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  guide_id uuid not null references public.guide(id) on delete cascade,
  service_type text not null,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  currency text not null default 'USD',
  valid_to date,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create index if not exists guide_rate_idx on public.guide_rate (guide_id);

alter table public.guide enable row level security;
alter table public.guide_rate enable row level security;
create policy guide_select on public.guide for select using (tenant_id = private.auth_tenant_id());
create policy guide_write on public.guide for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));
create policy guide_rate_select on public.guide_rate for select using (tenant_id = private.auth_tenant_id());
create policy guide_rate_write on public.guide_rate for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));

-- seed guides for the MICE&Travel tenant
insert into public.guide (tenant_id, code, first_name, last_name, nickname, languages, license, guide_driver, hometown, rating, private_notes)
select '00000000-0000-0000-0000-000000000001', v.code, v.fn, v.ln, v.nick, v.langs, v.lic, v.gd, v.town, v.rating, v.note
from (values
  ('G01','Samaya','Aliyeva','Sama','{EN,RU}'::text[],'Licensed (national)',false,'Baku',9,'Excellent with Asian groups; punctual. Preferred for VIP.'),
  ('G02','Elvin','Mammadov',null,'{EN,TR}'::text[],'Licensed',true,'Baku',8,'Guide-driver — good for small groups (Sedan/Van).'),
  ('G03','Nigar','Huseynova','Niki','{EN,CN}'::text[],'Licensed',false,'Baku',9,null),
  ('G04','Rashad','Quliyev',null,'{EN,AR}'::text[],'Licensed',true,'Sheki',7,null),
  ('G05','Leyla','Ismayilova',null,'{EN,RU,TR}'::text[],'Certificate',false,'Baku',8,null),
  ('G06','Tural','Babayev',null,'{EN}'::text[],null,true,'Sheki',6,null)
) as v(code,fn,ln,nick,langs,lic,gd,town,rating,note)
where not exists (select 1 from public.guide g where g.tenant_id='00000000-0000-0000-0000-000000000001' and g.code=v.code);

-- rates for G01 / G02
insert into public.guide_rate (tenant_id, guide_id, service_type, amount, currency, valid_to, note)
select '00000000-0000-0000-0000-000000000001', g.id, v.svc, v.amt, 'AZN', '2026-12-31', v.note
from public.guide g,
(values ('Full-day guiding (EN)',150,'Standard full day'),('Half-day guiding (EN)',90,''),('Airport transfer guiding',50,'Meet & assist'),('Full-day guiding (RU)',150,'')) as v(svc,amt,note)
where g.tenant_id='00000000-0000-0000-0000-000000000001' and g.code='G01'
  and not exists (select 1 from public.guide_rate r where r.guide_id=g.id and r.service_type=v.svc);
insert into public.guide_rate (tenant_id, guide_id, service_type, amount, currency, valid_to, note)
select '00000000-0000-0000-0000-000000000001', g.id, v.svc, v.amt, 'AZN', '2026-12-31', v.note
from public.guide g,
(values ('Full-day guiding',150,''),('Guide-driver full day',250,'Guides while driving'),('Guide-driver transfer',80,'')) as v(svc,amt,note)
where g.tenant_id='00000000-0000-0000-0000-000000000001' and g.code='G02'
  and not exists (select 1 from public.guide_rate r where r.guide_id=g.id and r.service_type=v.svc);
