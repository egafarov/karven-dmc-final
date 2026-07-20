-- 0072: S4b / LEG-011 — itinerary_plan_item PROVENANCE (auto-note origin + edit fingerprint).
-- Adds two additive, backward-compatible columns to public.itinerary_plan_item so the Constructor can
-- tell operator-authored rows apart from system-derived "auto" programme notes (Overnight in <city> /
-- Return to <city>) and detect whether an auto row was later hand-edited. This underpins the 3-way
-- merge-save: auto rows may refresh; human-edited rows are NEVER silently overwritten. Provenance
-- anchor is public.itinerary_plan_item ONLY (owner decision). No airport/flight data is introduced;
-- wording stays city/country only.
--
--   origin     text NOT NULL DEFAULT 'manual'  CHECK (origin in ('manual','auto'))
--              Every pre-existing row is 'manual' (conservative: assume human-authored so nothing is
--              ever clobbered). Only the derivation engine ever writes 'auto'.
--   auto_hash  text NULL
--              Deterministic content fingerprint of the auto-generated title at generation time; NULL
--              for manual rows. On save the client recomputes the fingerprint of the CURRENT title; a
--              mismatch means a human edited the auto row, so it is protected from overwrite.
--
-- Additive only: no column drop, no type/nullability change to existing columns, no RLS/policy/grant
-- change (the office-scoped policies from 0048 already cover new columns), no data loss. Adding a
-- column with a constant default is metadata-only in PG11+ (no table rewrite). Forward-only.
--
-- Rollback (pre-image = both columns absent; safe only while no deployed code reads them):
--   alter table public.itinerary_plan_item drop constraint if exists itinerary_plan_item_origin_check;
--   alter table public.itinerary_plan_item drop column if exists auto_hash;
--   alter table public.itinerary_plan_item drop column if exists origin;

-- Fail safely if the target table is unexpectedly absent (do not silently succeed).
do $$
begin
  if not exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'itinerary_plan_item'
  ) then
    raise exception 'S4b LEG-011: public.itinerary_plan_item is missing -- aborting provenance migration';
  end if;
end $$;

alter table public.itinerary_plan_item
  add column if not exists origin    text not null default 'manual',
  add column if not exists auto_hash text;

-- Explicit idempotent backfill (belt-and-suspenders on top of the NOT NULL DEFAULT above): every
-- pre-existing row is operator-authored 'manual' with no auto fingerprint. Re-runnable.
update public.itinerary_plan_item set origin = 'manual' where origin is null;
update public.itinerary_plan_item set auto_hash = null where origin = 'manual' and auto_hash is not null;

-- Named CHECK constraint, added idempotently (Postgres has no ADD CONSTRAINT IF NOT EXISTS) — mirrors
-- the 0062/0063 pattern. All existing rows are 'manual', so validation passes without a rewrite.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'itinerary_plan_item_origin_check'
                 and conrelid = 'public.itinerary_plan_item'::regclass) then
    alter table public.itinerary_plan_item
      add constraint itinerary_plan_item_origin_check check (origin in ('manual','auto'));
  end if;
end $$;
