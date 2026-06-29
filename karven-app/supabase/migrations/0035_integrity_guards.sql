-- 0035: data-integrity guardrails (audit findings). Non-negative money on cost/commission/
-- optional/hold (guide_cash stays unconstrained — it is signed by `kind`), and at most one lead
-- segment per reservation.
alter table public.reservation_cost        add constraint reservation_cost_amount_nonneg        check (amount >= 0);
alter table public.reservation_cost        add constraint reservation_cost_expected_nonneg      check (expected_amount >= 0);
alter table public.reservation_commission  add constraint reservation_commission_amount_nonneg  check (amount >= 0);
alter table public.optional_tour           add constraint optional_tour_money_nonneg            check (price_pp >= 0 and cost_pp >= 0 and min_pax >= 0 and pax >= 0 and guide_pct >= 0 and tl_pct >= 0);
alter table public.reservation_hold        add constraint reservation_hold_rooms_nonneg         check (rooms >= 0);

create unique index if not exists reservation_segment_one_lead on public.reservation_segment (reservation_id) where is_lead;
