-- 0046: Office management (Wave 1 port of DMC_Offices). Builds on the EXISTING office table
-- (code, name, kind real|virtual, parent_office_id, currency) used by RLS helpers + co-work segments.
-- Adds the prototype's detail fields. Offices are managed by ADMIN only (enforced in the server action;
-- existing office_write RLS = admin/master, kept). Adds: city, active, countries[], legal/contact/
-- address/bank/notes. Virtual offices keep parent_office_id (operated-by); RLS sub-office logic unchanged.

alter table public.office add column if not exists city text;
alter table public.office add column if not exists active boolean not null default true;
alter table public.office add column if not exists countries text[] not null default '{}';
alter table public.office add column if not exists legal_name text;
alter table public.office add column if not exists contact text;
alter table public.office add column if not exists address text;
alter table public.office add column if not exists bank text;
alter table public.office add column if not exists notes text;

-- enrich the seeded MICE&Travel offices (AZ / GE / AM) with realistic detail
update public.office set city='Baku', countries='{AZ}', legal_name='INTER SG LLC', address='Baku, Azerbaijan', bank='Kapital Bank — USD / AZN', contact='ops.az@micetravel.az'
  where tenant_id='00000000-0000-0000-0000-000000000001' and code='AZ' and city is null;
update public.office set city='Tbilisi', countries='{GE}', legal_name='M&T Georgia LLC', address='Tbilisi, Georgia', bank='TBC Bank — USD / GEL', contact='ops.ge@micetravel.az', notes='Also operates the Armenia (virtual) office.'
  where tenant_id='00000000-0000-0000-0000-000000000001' and code='GE' and city is null;
update public.office set city='Yerevan', countries='{AM}', legal_name='—', address='Yerevan, Armenia', bank='settled via Georgia office', contact='via Georgia office', notes='Virtual entity operated by the Georgia office — builds its own suppliers and keeps its own supplier AP & segment P/L, but cannot be reservation lead or issue partner invoices (billed via Georgia).'
  where tenant_id='00000000-0000-0000-0000-000000000001' and code='AM' and city is null;
