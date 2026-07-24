-- ============================================================================
-- 0076 — Typical meal price defaults (Spec Pack S · Phase S1 · owner decision D5=A)
-- MIGRATION GATE: forward-only; apply to production BEFORE merging the app PR
-- (the app reads/writes meal_price_default; without the table those calls error).
--
-- WHAT
--   New tenant-shared reference table meal_price_default: a per-person "typical meal"
--   price used to SEED a quotation's meal service lines when a meal exists but no concrete
--   restaurant is selected yet (the quote stage has no restaurant assignment). Keyed by:
--     * country     — FREE text for now (controlled country_code is deferred to Spec Pack
--                      S2 / decision D2); null = tenant/global default;
--     * office_id    — optional "home office" relevance (null = tenant-wide);
--     * meal_kind    — Lunch / Dinner / Both;
--     * currency     — FREE text, NOT locked to USD/EUR (supports AZN/GEL/AMD/EUR/USD and
--                      future currencies — requirement 7);
--     * price_pp, optional validity window (valid_from/valid_to), optional label + note.
--
--   IMMUTABILITY (requirement 8): this table is a LIVE SOURCE only. A quotation freezes the
--   resolved price into its snapshot at save time; editing a default later NEVER rewrites an
--   existing quotation or reservation snapshot. The app seeds NEW quotes from here; loaded
--   quotes use their frozen snapshot verbatim. A concrete restaurant menu (reservation stage,
--   0042 restaurant_menu) overrides the default where existing logic requires it (requirement 9).
--
--   RLS mirrors the restaurant catalogue (0042): read = tenant; write = admin/master/supervisor.
--   NO seed rows — the tenant configures its own defaults via the UI (avoids injecting demo
--   prices onto production data).
--
-- NOT IN SCOPE (owner-confirmed): controlled country_code (S2), direct markup calculator,
--   optional-tours/landmark commissions, min_pax changes.
--
-- ROLLBACK BLOCK (reverse-DDL — an aid only; the verified backup/restore path is the gate):
--   drop table if exists public.meal_price_default;   -- cascades its policies + trigger
--   drop function if exists private.meal_price_default_office_tenant_check();
-- ============================================================================
begin;
set local lock_timeout = '5s';

create table if not exists public.meal_price_default (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  office_id uuid references public.office(id) on delete set null,   -- null = tenant/country-wide
  country text,                                                     -- free text (controlled code deferred to S2)
  meal_kind text not null default 'Both' check (meal_kind in ('Lunch','Dinner','Both')),
  label text,                                                       -- optional human label, e.g. "Local set lunch"
  price_pp numeric(12,2) not null default 0 check (price_pp >= 0),
  currency text not null default 'USD' check (char_length(currency) between 1 and 8),  -- free-form; NOT USD/EUR-locked
  valid_from date,
  valid_to date,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users(id),
  constraint meal_price_default_valid_range check (valid_from is null or valid_to is null or valid_from <= valid_to)
);
create index if not exists meal_price_default_idx
  on public.meal_price_default (tenant_id, country, meal_kind);

alter table public.meal_price_default enable row level security;

-- Read = any tenant member (a typical meal price is operational reference data, not gated
-- finance like credit_limit); write = admin/master/supervisor (mirror 0042 restaurant policy).
-- drop-then-create so a re-apply over an already-migrated DB is idempotent (CREATE POLICY has no IF NOT EXISTS).
drop policy if exists meal_price_default_select on public.meal_price_default;
create policy meal_price_default_select on public.meal_price_default
  for select using (tenant_id = private.auth_tenant_id());
drop policy if exists meal_price_default_write on public.meal_price_default;
create policy meal_price_default_write on public.meal_price_default
  for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']))
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','supervisor']));

-- office_id must belong to the ROW's tenant. The office FK alone permits any tenant's office id, and the
-- write RLS pins tenant_id but NOT office_id — so a privileged insider could store a cross-tenant office
-- reference via raw PostgREST. This BEFORE trigger closes that path at the DB (review fix; the app action
-- also checks it). office deletion still nulls office_id (on delete set null), so no delete conflict.
create or replace function private.meal_price_default_office_tenant_check()
returns trigger language plpgsql as $$
begin
  if new.office_id is not null and not exists (
    select 1 from public.office o where o.id = new.office_id and o.tenant_id = new.tenant_id
  ) then
    raise exception 'office_id % is not in tenant %', new.office_id, new.tenant_id;
  end if;
  return new;
end $$;
drop trigger if exists meal_price_default_office_tenant_bi on public.meal_price_default;
create trigger meal_price_default_office_tenant_bi
  before insert or update on public.meal_price_default
  for each row execute function private.meal_price_default_office_tenant_check();

-- assert: table + RLS enabled + both policies present
do $$
begin
  if to_regclass('public.meal_price_default') is null then
    raise exception '0076 assert: meal_price_default table missing';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
                  where n.nspname='public' and c.relname='meal_price_default' and c.relrowsecurity) then
    raise exception '0076 assert: RLS not enabled on meal_price_default';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='meal_price_default' and policyname='meal_price_default_select') then
    raise exception '0076 assert: select policy missing';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='meal_price_default' and policyname='meal_price_default_write') then
    raise exception '0076 assert: write policy missing';
  end if;
end $$;

commit;
