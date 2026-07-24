-- ============================================================================
-- 0075 — Restaurant multi-cuisine (Spec Pack S · Phase S1)
-- MIGRATION GATE: forward-only; apply to production BEFORE merging the app PR
-- (the app reads/writes restaurant.cuisines; without the column those calls error).
--
-- WHAT
--   restaurant gains `cuisines text[]` — the full set of cuisines a restaurant serves.
--   The legacy single `cuisine text` column is KEPT and stays populated (= the primary /
--   first cuisine) so every existing reader (list filter, RP4 picker sublabel, docs) keeps
--   working unchanged. The new multi-select writes BOTH: cuisines[] (full set) + cuisine
--   (primary = cuisines[1]) for back-compat.
--   Backfill: cuisines := array[cuisine] for existing rows that have a non-empty cuisine.
--   Additive only; no drop, no data loss; existing rows keep their cuisine.
--
-- NOT IN SCOPE (owner-confirmed 2026-07-24): restaurant working-days / closed-days
--   (explicitly NOT built); supplier office/country scoping (Spec Pack S2); min_pax
--   nullable changes (deferred); seasons / multi-departure (S3).
--
-- ROLLBACK BLOCK (reverse-DDL — an aid only; the verified backup/restore path is the gate):
--   alter table public.restaurant drop column if exists cuisines;
-- ============================================================================
begin;
set local lock_timeout = '5s';

alter table public.restaurant
  add column if not exists cuisines text[] not null default '{}';

-- Backfill the array from the existing single cuisine (idempotent; only where still empty).
update public.restaurant
   set cuisines = array[cuisine]
 where cuisine is not null and btrim(cuisine) <> '' and (cuisines is null or cuisines = '{}');

-- assert: the column exists and is text[]
do $$
declare v_type text;
begin
  select format_type(a.atttypid, a.atttypmod) into v_type
    from pg_attribute a
   where a.attrelid = 'public.restaurant'::regclass and a.attname = 'cuisines' and not a.attisdropped;
  if v_type is null then raise exception '0075 assert: restaurant.cuisines missing'; end if;
  if v_type <> 'text[]' then raise exception '0075 assert: restaurant.cuisines is % (expected text[])', v_type; end if;
end $$;

commit;
