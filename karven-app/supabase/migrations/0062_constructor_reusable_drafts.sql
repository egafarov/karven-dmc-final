-- 0062: P2-CORE-2A — Constructor reusable draft programmes (Batch 1, sub-slice A).
-- A Constructor plan becomes a DATE-FREE reusable programme identified by nights + involved
-- countries + halal, instead of arrival/departure dates. Additive only: new columns + named
-- CHECK constraints + best-effort nights backfill. start_date/end_date are KEPT (already nullable
-- since 0048) for backward compatibility and are simply no longer required by the new UI. No RLS
-- change (the office-scoped policies from 0048 already cover the new columns); no column drops;
-- no destructive rewrite of existing plans.

alter table public.itinerary_plan
  add column if not exists nights    integer,
  add column if not exists countries text[]  not null default '{}',
  add column if not exists halal     boolean  not null default false;

-- Best-effort nights backfill for legacy date-based plans (only when the value lands inside 1..30):
--   1) prefer the start/end date span (end_date - start_date = nights);
update public.itinerary_plan
   set nights = (end_date - start_date)
 where nights is null and start_date is not null and end_date is not null
   and (end_date - start_date) between 1 and 30;
--   2) else derive from the day-by-day items (days = nights + 1  =>  nights = max(day_no) - 1).
update public.itinerary_plan p
   set nights = sub.n
  from (select plan_id, greatest(1, max(day_no) - 1) as n
          from public.itinerary_plan_item group by plan_id) sub
 where p.nights is null and p.id = sub.plan_id and sub.n between 1 and 30;
-- Plans that still cannot be derived keep nights = null (valid); the UI prompts for nights on open.

-- Named constraints, added idempotently (Postgres has no ADD CONSTRAINT IF NOT EXISTS).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'itinerary_plan_nights_chk') then
    alter table public.itinerary_plan add constraint itinerary_plan_nights_chk
      check (nights is null or (nights between 1 and 30));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'itinerary_plan_countries_chk') then
    alter table public.itinerary_plan add constraint itinerary_plan_countries_chk
      check (countries <@ array['AZ','GE','AM','TR']::text[]);
  end if;
end $$;
