-- 0008 seed: demo hotels/rates/stop-sale/allotment for the MICE&Travel tenant.
-- Demonstrates newest-wins (two overlapping group rates, newer has higher created_at).

insert into public.supplier (id, tenant_id, office_id, category, name, city, country, stars, currency)
select '10000000-0000-0000-0000-000000000001', o.tenant_id, o.id, 'hotel', 'Wyndham Baku 4*', 'Baku', 'Azerbaijan', 4, 'USD'
from public.office o where o.tenant_id='00000000-0000-0000-0000-000000000001' and o.code='AZ'
on conflict (id) do nothing;

insert into public.supplier (id, tenant_id, office_id, category, name, city, country, stars, currency)
select '10000000-0000-0000-0000-000000000002', o.tenant_id, o.id, 'hotel', 'Macara Sheki 4*', 'Sheki', 'Azerbaijan', 4, 'AZN'
from public.office o where o.tenant_id='00000000-0000-0000-0000-000000000001' and o.code='AZ'
on conflict (id) do nothing;

insert into public.supplier (id, tenant_id, office_id, category, name, city, country, stars, currency)
select '10000000-0000-0000-0000-000000000003', o.tenant_id, o.id, 'hotel', 'Episode Tbilisi 4*', 'Tbilisi', 'Georgia', 4, 'GEL'
from public.office o where o.tenant_id='00000000-0000-0000-0000-000000000001' and o.code='GE'
on conflict (id) do nothing;

insert into public.hotel_rate (tenant_id, office_id, supplier_id, market, board, currency, sgl, dbl_twin, trpl, exb, valid_from, valid_to, contract_ref, notes, created_at)
select s.tenant_id, s.office_id, s.id, 'group', 'BB', 'USD', 100, 130, null, 35, '2026-06-01', '2026-12-31', 'WB-2026-v1', 'initial contract', '2026-05-01 10:00:00+00'
from public.supplier s where s.id='10000000-0000-0000-0000-000000000001';

insert into public.hotel_rate (tenant_id, office_id, supplier_id, market, board, currency, sgl, dbl_twin, trpl, exb, valid_from, valid_to, contract_ref, notes, created_at)
select s.tenant_id, s.office_id, s.id, 'group', 'BB', 'USD', 110, 130, null, 35, '2026-06-01', '2026-12-31', 'WB-2026-v2', 'revised single rate', '2026-06-15 09:00:00+00'
from public.supplier s where s.id='10000000-0000-0000-0000-000000000001';

insert into public.hotel_rate (tenant_id, office_id, supplier_id, market, board, currency, sgl, dbl_twin, trpl, exb, valid_from, valid_to, contract_ref, created_at)
select s.tenant_id, s.office_id, s.id, 'individual', 'BB', 'USD', 140, 180, null, 40, '2026-06-01', '2026-12-31', 'WB-2026-FIT', '2026-06-15 09:00:00+00'
from public.supplier s where s.id='10000000-0000-0000-0000-000000000001';

insert into public.hotel_rate (tenant_id, office_id, supplier_id, market, board, currency, sgl, dbl_twin, exb, valid_from, valid_to, contract_ref, created_at)
select s.tenant_id, s.office_id, s.id, 'group', 'BB', 'AZN', 150, 200, 50, '2026-06-01', '2026-10-31', 'MS-2026', '2026-05-20 09:00:00+00'
from public.supplier s where s.id='10000000-0000-0000-0000-000000000002';

insert into public.hotel_rate (tenant_id, office_id, supplier_id, market, board, currency, sgl, dbl_twin, exb, valid_from, valid_to, contract_ref, created_at)
select s.tenant_id, s.office_id, s.id, 'group', 'HB', 'GEL', 240, 300, 80, '2026-06-01', '2026-12-31', 'ET-2026', '2026-05-20 09:00:00+00'
from public.supplier s where s.id='10000000-0000-0000-0000-000000000003';

insert into public.stop_sale (tenant_id, office_id, supplier_id, room_type, market, date_from, date_to, reason)
select s.tenant_id, s.office_id, s.id, null, 'group', '2026-08-10', '2026-08-15', 'City conference — no group space'
from public.supplier s where s.id='10000000-0000-0000-0000-000000000001';

insert into public.allotment (id, tenant_id, office_id, supplier_id, room_type, market, valid_from, valid_to, qty, release_offset_days, notes)
select '20000000-0000-0000-0000-000000000001', s.tenant_id, s.office_id, s.id, 'dbl_twin', 'group', '2026-07-01', '2026-07-31', 10, 14, 'Summer block'
from public.supplier s where s.id='10000000-0000-0000-0000-000000000001'
on conflict (id) do nothing;

insert into public.allotment_movement (tenant_id, office_id, allotment_id, stay_date, delta, reason, note)
select a.tenant_id, a.office_id, a.id, '2026-07-10', 4, 'pickup', 'WGN group hold' from public.allotment a where a.id='20000000-0000-0000-0000-000000000001';
insert into public.allotment_movement (tenant_id, office_id, allotment_id, stay_date, delta, reason, note)
select a.tenant_id, a.office_id, a.id, '2026-07-10', 2, 'pickup', 'second group' from public.allotment a where a.id='20000000-0000-0000-0000-000000000001';
insert into public.allotment_movement (tenant_id, office_id, allotment_id, stay_date, delta, reason, note)
select a.tenant_id, a.office_id, a.id, '2026-07-11', 10, 'pickup', 'fully picked' from public.allotment a where a.id='20000000-0000-0000-0000-000000000001';
