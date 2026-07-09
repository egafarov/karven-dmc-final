-- 0061: P2-CORE-1 — reservation "truth" fields (group lifecycle, Batch 0).
-- Owner-approved decisions (PR #17 plan; D1–D8 + §8 answers):
--   * main status machine UNTOUCHED (option/confirmed/in_operation/completed/cancelled/archived);
--   * quote pax tiers are commercial options — the reservation NEVER auto-selects a tier;
--   * orthogonal truth/operational fields added below; end_date/start_date ALREADY EXIST (0009)
--     and are reused — DURATION is now derived as NIGHTS (end_date − start_date) in the app;
--   * room mix categories: SNGL / DBL / TWN / DBL_EXB / TRPL / Other (TRPL counted separately
--     per the standing TRPL-vs-DBL+EXB rule);
--   * supplier checklist, constructor/QB import and Final Itinerary rebuild are NOT in this slice.
-- Additive only: new nullable/defaulted columns + named CHECK constraints. No data backfill,
-- no RLS changes (existing reservation policies cover the new columns), no enum/status changes.

alter table public.reservation
  add column if not exists selected_tier_label text,
  add column if not exists selected_tier_pax   integer,
  add column if not exists selected_tier_foc   integer,
  add column if not exists expected_pax        integer,
  add column if not exists expected_foc        integer,
  add column if not exists expected_pax_note   text,
  add column if not exists rooming_status      text  not null default 'not_received',
  add column if not exists actual_pax          integer,
  add column if not exists actual_foc          integer,
  add column if not exists room_mix            jsonb not null default '{"SNGL":0,"DBL":0,"TWN":0,"DBL_EXB":0,"TRPL":0,"Other":0}'::jsonb,
  add column if not exists held_rooms_summary  text,
  add column if not exists block_log           jsonb not null default '[]'::jsonb,
  add column if not exists released_rooms_note text,
  add column if not exists sales_stage         text  not null default 'quote_sent';

-- Named constraints, added idempotently (Postgres has no ADD CONSTRAINT IF NOT EXISTS).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'reservation_truth_nonneg_chk') then
    alter table public.reservation add constraint reservation_truth_nonneg_chk check (
      (selected_tier_pax is null or selected_tier_pax >= 0) and
      (selected_tier_foc is null or selected_tier_foc >= 0) and
      (expected_pax      is null or expected_pax      >= 0) and
      (expected_foc      is null or expected_foc      >= 0) and
      (actual_pax        is null or actual_pax        >= 0) and
      (actual_foc        is null or actual_foc        >= 0)
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'reservation_rooming_status_chk') then
    alter table public.reservation add constraint reservation_rooming_status_chk check (
      rooming_status in ('not_received','partial','received','sent_to_hotel')
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'reservation_sales_stage_chk') then
    alter table public.reservation add constraint reservation_sales_stage_chk check (
      sales_stage in ('quote_sent','partner_interested','rooms_held_on_sale','adjusting','rooming_received','sales_closed')
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'reservation_room_mix_object_chk') then
    alter table public.reservation add constraint reservation_room_mix_object_chk check (
      jsonb_typeof(room_mix) = 'object'
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'reservation_block_log_array_chk') then
    alter table public.reservation add constraint reservation_block_log_array_chk check (
      jsonb_typeof(block_log) = 'array'
    );
  end if;
end $$;
