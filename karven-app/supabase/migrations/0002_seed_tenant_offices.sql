-- 0002 seed: first tenant (MICE&Travel) + its offices. Runs as postgres (bypasses RLS).
insert into public.tenant (id, name)
values ('00000000-0000-0000-0000-000000000001', 'MICE&Travel (INTER SG LLC)')
on conflict (id) do nothing;

insert into public.office (tenant_id, code, name, kind, currency) values
  ('00000000-0000-0000-0000-000000000001','AZ','Azerbaijan — Baku','real','AZN'),
  ('00000000-0000-0000-0000-000000000001','GE','Georgia — Tbilisi','real','GEL'),
  ('00000000-0000-0000-0000-000000000001','TR','Türkiye — Istanbul','real','TRY')
on conflict (tenant_id, code) do nothing;

-- Armenia = virtual office operated by Georgia (parent = GE)
insert into public.office (tenant_id, code, name, kind, currency, parent_office_id)
select '00000000-0000-0000-0000-000000000001','AM','Armenia (virtual)','virtual','AMD',
       (select id from public.office where tenant_id='00000000-0000-0000-0000-000000000001' and code='GE')
on conflict (tenant_id, code) do nothing;
