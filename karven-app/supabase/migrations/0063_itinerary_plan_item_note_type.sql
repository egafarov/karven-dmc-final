-- 0063: CORE-2C B0 -- allow 'note' as an itinerary_plan_item.type (non-service programme notes, AQA-027).
-- Additive & backward-compatible: keeps the four existing accepted values and adds 'note'.
-- Scope: ONLY the CHECK constraint on public.itinerary_plan_item.type. No DML, no backfill, no rows
-- touched; no table/column added; no default or nullability change; no RLS/policy/grant change; and the
-- source_kind CHECK (itinerary_plan_item_source_kind_check) is left untouched.
-- Rollback (only while zero rows have type='note'): restore the four-value CHECK -- see the B0 report.

-- Fail safely if the target column is unexpectedly absent (do not silently succeed).
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'itinerary_plan_item'
      and column_name = 'type'
  ) then
    raise exception 'CORE-2C B0: public.itinerary_plan_item.type is missing -- aborting note-type migration';
  end if;
end $$;

-- Replace exactly the existing type CHECK (auto-named by Postgres from the 0048 inline column check)
-- with the same explicit name plus the additional 'note' value. drop-if-exists keeps this
-- idempotent/re-runnable and touches ONLY the type constraint, never the source_kind constraint.
alter table public.itinerary_plan_item
  drop constraint if exists itinerary_plan_item_type_check;

alter table public.itinerary_plan_item
  add constraint itinerary_plan_item_type_check
  check (type in ('museum', 'activity', 'meal', 'transfer', 'note'));
