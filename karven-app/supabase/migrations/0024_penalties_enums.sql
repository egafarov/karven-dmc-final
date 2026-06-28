-- 0024: penalties. Supplier penalty = a cost line (category 'penalty'); partner penalty/
-- retention = an income line (commission source 'partner_penalty'). Two independent sides.
alter table public.reservation_cost drop constraint if exists reservation_cost_category_check;
alter table public.reservation_cost add constraint reservation_cost_category_check
  check (category in ('hotel','transport','restaurant','guide','entrance','penalty','other'));

alter table public.reservation_commission drop constraint if exists reservation_commission_source_check;
alter table public.reservation_commission add constraint reservation_commission_source_check
  check (source in ('restaurant','shop','guide','transport','partner_penalty','other'));
