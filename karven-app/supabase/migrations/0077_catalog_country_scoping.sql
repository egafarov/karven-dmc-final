-- 0077_catalog_country_scoping.sql
-- Spec Pack S2 — Catalog country scoping (controlled country_code + soft home_office).
--
-- ADDITIVE, forward-only. RLS is DELIBERATELY UNCHANGED: tenant-wide catalogs stay
-- tenant-wide and supplier stays office-scoped, EXACTLY as before. Scoping added here is
-- app-layer SORT / RELEVANCE only — it never hides a valid supplier and never filters a
-- SELECT policy. Cross-country and cross-office selection stay fully possible.
--
--   * country_code : CONTROLLED ISO 3166-1 alpha-2, FK -> public.country (the 0069
--     reference). Nullable. Legacy free-text `country` columns are PRESERVED (never
--     dropped, never cleared). Backfilled from the legacy text via the canonical
--     private.geo_normalize() (0069) matched against country.aliases — the exact
--     deterministic rule already used for partner geography; UNMAPPED values stay NULL
--     (never guessed).
--   * home_office_id : SOFT relevance/sort hint only (nullable). NEVER used in any RLS
--     predicate. Same-tenant is enforced by a BEFORE trigger (defense-in-depth).
--
-- S2 SCOPE (authoritative = the LOCKED S2 prompt: catalogs "hotels/restaurants/suppliers/
-- transport/guides/other"; EXCLUSIONS name "optional tours/landmarks"):
--   IN  country_code + home_office_id : restaurant, guide, transport_company
--                                       (tenant-wide, no office link today)
--   IN  country_code only             : supplier (office-scoped RLS keeps office_id; a
--                                       second office column would be redundant).
--                         IMPORTANT: `supplier` is a category-discriminated table and
--                         HOTELS are physically supplier rows (category='hotel', per 0045).
--                         The column is added for genuine (future, non-hotel) suppliers, but
--                         hotel rows are EXPLICITLY EXCLUDED from the backfill below so we do
--                         not create a second, drifting country source on hotels.
--   OUT hotels          : stay country-authoritative via the controlled `city` table
--                         (hotel_rate -> city.country_code, already NOT NULL). Not scoped
--                         here; their supplier rows keep country_code NULL (see backfill).
--   OUT landmark, optional_catalog : "optional tours / landmarks" is an EXPLICIT S2
--                         exclusion (separate future package). Deferred — not touched here.
--   OUT extra_service   : ambiguous "other" catalog, not in the prompt's explicit IN-list;
--                         deferred pending owner confirm (trivially addable later).
--
-- NOTE (reconciliation): an earlier schema-design draft (§1) had also listed landmark /
-- optional_catalog / extra_service. The LOCKED S2 prompt supersedes that draft and excludes
-- optional tours & landmarks, so they are intentionally left out of this migration.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1) country_code (controlled) on the in-scope catalogs --------------------------------
alter table public.restaurant        add column if not exists country_code text references public.country(code);
alter table public.guide             add column if not exists country_code text references public.country(code);
alter table public.transport_company add column if not exists country_code text references public.country(code);
alter table public.supplier          add column if not exists country_code text references public.country(code);

-- 2) home_office_id (SOFT, sort-only) on the office-less tenant-wide catalogs -----------
--    ON DELETE SET NULL: retiring an office must never delete a catalog row, only clear
--    the soft hint. RLS is unaffected (this column is never a policy predicate). supplier
--    is EXCLUDED here — it already carries an office_id under office-scoped RLS.
alter table public.restaurant        add column if not exists home_office_id uuid references public.office(id) on delete set null;
alter table public.guide             add column if not exists home_office_id uuid references public.office(id) on delete set null;
alter table public.transport_company add column if not exists home_office_id uuid references public.office(id) on delete set null;

-- 3) Deterministic backfill: legacy free-text `country` -> controlled code. --------------
--    Canonical rule (0069): private.geo_normalize(country) matched against country.aliases
--    (aliases are globally unique). Only rows with a non-empty legacy value and a NULL code
--    are touched; unmatched free-text is LEFT NULL (never guessed). guide has no legacy
--    country column, so it simply starts NULL (operator fills going forward).
update public.restaurant t set country_code = c.code
  from public.country c
  where t.country_code is null and t.country is not null and btrim(t.country) <> ''
    and private.geo_normalize(t.country) = any (c.aliases);
update public.transport_company t set country_code = c.code
  from public.country c
  where t.country_code is null and t.country is not null and btrim(t.country) <> ''
    and private.geo_normalize(t.country) = any (c.aliases);
-- supplier: EXCLUDE hotel rows (category='hotel') — hotels are supplier rows but stay
-- country-authoritative via the city table; only genuine (non-hotel) suppliers are backfilled.
update public.supplier t set country_code = c.code
  from public.country c
  where t.country_code is null and t.country is not null and btrim(t.country) <> ''
    and coalesce(t.category, '') <> 'hotel'
    and private.geo_normalize(t.country) = any (c.aliases);

-- 4) Same-tenant guard for the SOFT home_office_id (defense-in-depth). ------------------
--    Mirrors the 0076 office/tenant check, HARDENED with an empty search_path (so it does
--    NOT trip function_search_path_mutable). SECURITY INVOKER: office SELECT stays under the
--    caller's RLS, and the explicit tenant_id match makes a cross-tenant office impossible.
--    NULL home_office_id is always allowed. This is hygiene only — the column is never used
--    for access control.
create or replace function private.catalog_home_office_tenant_check()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  if new.home_office_id is not null then
    if not exists (
      select 1 from public.office o
      where o.id = new.home_office_id and o.tenant_id = new.tenant_id
    ) then
      raise exception 'home_office_id % is not an office of tenant %', new.home_office_id, new.tenant_id
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$fn$;

drop trigger if exists restaurant_home_office_tenant_bi on public.restaurant;
create trigger restaurant_home_office_tenant_bi
  before insert or update of home_office_id on public.restaurant
  for each row execute function private.catalog_home_office_tenant_check();

drop trigger if exists guide_home_office_tenant_bi on public.guide;
create trigger guide_home_office_tenant_bi
  before insert or update of home_office_id on public.guide
  for each row execute function private.catalog_home_office_tenant_check();

drop trigger if exists transport_company_home_office_tenant_bi on public.transport_company;
create trigger transport_company_home_office_tenant_bi
  before insert or update of home_office_id on public.transport_company
  for each row execute function private.catalog_home_office_tenant_check();

-- 5) Relevance/sort indexes (additive; NOT used for access control). --------------------
create index if not exists restaurant_tenant_country_city_idx        on public.restaurant        (tenant_id, country_code, city);
create index if not exists transport_company_tenant_country_city_idx on public.transport_company (tenant_id, country_code, city);
create index if not exists supplier_tenant_country_city_idx          on public.supplier          (tenant_id, country_code, city);
create index if not exists guide_tenant_country_idx                  on public.guide             (tenant_id, country_code);

-- 6) Post-conditions — fail loudly if the shape is wrong. -------------------------------
do $chk$
begin
  if (select count(*) from information_schema.columns
        where table_schema = 'public' and column_name = 'country_code'
          and table_name in ('restaurant','guide','transport_company','supplier')) <> 4 then
    raise exception 'S2 0077: expected country_code on restaurant, guide, transport_company, supplier';
  end if;
  if (select count(*) from information_schema.columns
        where table_schema = 'public' and column_name = 'home_office_id'
          and table_name in ('restaurant','guide','transport_company')) <> 3 then
    raise exception 'S2 0077: expected home_office_id on restaurant, guide, transport_company';
  end if;
end
$chk$;

commit;

-- ---------------------------------------------------------------------------------------
-- ROLLBACK (manual — forward-only policy; this block is a rollback AID, not auto-run, and
-- is safe because every change above is additive):
-- begin;
--   drop trigger if exists restaurant_home_office_tenant_bi on public.restaurant;
--   drop trigger if exists guide_home_office_tenant_bi on public.guide;
--   drop trigger if exists transport_company_home_office_tenant_bi on public.transport_company;
--   drop function if exists private.catalog_home_office_tenant_check();
--   drop index if exists public.restaurant_tenant_country_city_idx;
--   drop index if exists public.transport_company_tenant_country_city_idx;
--   drop index if exists public.supplier_tenant_country_city_idx;
--   drop index if exists public.guide_tenant_country_idx;
--   alter table public.restaurant        drop column if exists home_office_id, drop column if exists country_code;
--   alter table public.guide             drop column if exists home_office_id, drop column if exists country_code;
--   alter table public.transport_company drop column if exists home_office_id, drop column if exists country_code;
--   alter table public.supplier          drop column if exists country_code;
-- commit;
