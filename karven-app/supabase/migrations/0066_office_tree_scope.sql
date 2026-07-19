-- 0066: F1 — office-tree capability & RLS foundation (ROLE-001…005, INF-003).
-- One authoritative office-scope model shared by app capability checks and RLS:
--   admin      → global (tenant boundary still anchored in each policy);
--   master     → assigned office + ALL descendants (full tree, was: direct children only);
--   finance    → assigned office + ALL descendants (full tree, was: direct children only);
--   supervisor → assigned office + ALL descendants (full tree, was: exact office only — ROLE-004);
--   regular    → exact assigned office only (unchanged, ROLE-005);
--   non-admin with NULL office → no office access; roles outside the CHECK list → no access.
-- The ~40 existing policies that call private.auth_can_see_office / auth_can_manage_office
-- (0032/0033/0053/0055/0056/0057/0058/0059/0064) are upgraded through the helper BODIES —
-- their policy predicates stay byte-identical. Exactly TWO policies are rewritten here:
--   office_write  → admin-only (INF-003; the server action already enforces admin-only),
--   profile_self  → self OR admin(tenant) OR master/finance over their office TREE
--                   (was: master/finance saw EVERY tenant profile — ROLE-002/003 violation).
-- Hierarchy hardening: parent FK becomes ON DELETE RESTRICT + partial index; self-parent,
-- cycles and cross-tenant parenting are rejected; traversal is cycle-safe + depth-capped.
-- NO closure table. NO office IDs hardcoded. Existing offices remain roots (AM→GE preserved).
--
-- ============================== ROLLBACK BLOCK ==============================
-- 1) restore 0032/0033 helper bodies (one-level child model) from those files;
-- 2) restore office_write / profile_self from 0003_harden_helpers.sql;
-- 3) drop trigger office_parent_guard on public.office;
--    drop function private.office_parent_guard();
--    drop function private.auth_accessible_office_ids();
--    drop function private.office_subtree_ids(uuid);
--    alter table public.office drop constraint office_no_self_parent;
--    alter table public.office drop constraint office_parent_office_id_fkey;
--    alter table public.office add constraint office_parent_office_id_fkey
--      foreign key (parent_office_id) references public.office(id);
--    drop index if exists office_parent_office_id_idx;
-- ============================================================================

begin;

-- ─────────────── 1. Hierarchy hardening (reuse the EXISTING nullable self-reference) ───────────────
create index if not exists office_parent_office_id_idx
  on public.office(parent_office_id) where parent_office_id is not null;

-- deletion behavior explicit + non-destructive: a parent with children cannot be deleted
alter table public.office drop constraint office_parent_office_id_fkey;
alter table public.office add constraint office_parent_office_id_fkey
  foreign key (parent_office_id) references public.office(id) on delete restrict;

alter table public.office add constraint office_no_self_parent
  check (parent_office_id is null or parent_office_id <> id);

-- cycle / cross-tenant guard. SECURITY DEFINER so the ancestor walk sees all offices
-- regardless of the caller's row visibility (same pattern as 0064 triggers); search_path pinned.
create or replace function private.office_parent_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_parent_tenant uuid;
  v_cursor uuid;
  v_depth int := 0;
begin
  -- moving an office to another tenant must not orphan children cross-tenant
  if tg_op = 'UPDATE' and new.tenant_id is distinct from old.tenant_id
     and exists (select 1 from public.office c
                 where c.parent_office_id = new.id and c.tenant_id <> new.tenant_id) then
    raise exception 'OFFICE_CHILDREN_CROSS_TENANT' using errcode = 'check_violation';
  end if;
  if new.parent_office_id is null then return new; end if;
  if new.parent_office_id = new.id then
    raise exception 'OFFICE_SELF_PARENT' using errcode = 'check_violation';
  end if;
  select tenant_id into v_parent_tenant from public.office where id = new.parent_office_id;
  if not found then return new; end if;  -- nonexistent parent → the FK rejects it
  if v_parent_tenant <> new.tenant_id then
    raise exception 'OFFICE_PARENT_CROSS_TENANT' using errcode = 'check_violation';
  end if;
  -- walk up from the new parent; reaching NEW.id again means a cycle
  v_cursor := new.parent_office_id;
  while v_cursor is not null loop
    if v_cursor = new.id then
      raise exception 'OFFICE_PARENT_CYCLE' using errcode = 'check_violation';
    end if;
    v_depth := v_depth + 1;
    if v_depth > 64 then
      raise exception 'OFFICE_TREE_TOO_DEEP' using errcode = 'check_violation';
    end if;
    select parent_office_id into v_cursor from public.office where id = v_cursor;
  end loop;
  return new;
end $$;

drop trigger if exists office_parent_guard on public.office;
create trigger office_parent_guard
  before insert or update of parent_office_id, tenant_id on public.office
  for each row execute function private.office_parent_guard();

-- ─────────────── 2. Authoritative tree traversal + accessible-set functions ───────────────
-- Descendants INCLUDING the root. Tenant-bounded to the root's tenant; the path array makes
-- traversal terminate even on malformed legacy cycles; depth capped at 64.
create or replace function private.office_subtree_ids(p_root uuid)
returns setof uuid language sql stable security definer set search_path to 'public' as $$
  with recursive subtree(id, path) as (
    select o.id, array[o.id] from public.office o where o.id = p_root
    union all
    select c.id, s.path || c.id
    from public.office c
    join subtree s on c.parent_office_id = s.id
    where c.tenant_id = (select tenant_id from public.office where id = p_root)
      and not (c.id = any(s.path))
      and coalesce(array_length(s.path, 1), 0) < 64
  )
  select id from subtree;
$$;

-- Every office id the CURRENT authenticated user may access (role → scope kind):
--   admin → all offices of the user's tenant; master/finance/supervisor → own subtree;
--   regular → exact office; null office (non-admin) / unknown role → empty set.
create or replace function private.auth_accessible_office_ids()
returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select o.id from public.office o
  where private.auth_role() = 'admin' and o.tenant_id = private.auth_tenant_id()
  union
  select t.id from private.office_subtree_ids(private.auth_office_id()) as t(id)
  where private.auth_role() = any (array['master','finance','supervisor'])
  union
  select private.auth_office_id()
  where private.auth_role() = 'regular' and private.auth_office_id() is not null;
$$;

-- ─────────────── 3. Canonical rewrite of the two chokepoint helpers (BODIES only) ───────────────
-- Same names/signatures → every consuming policy predicate stays byte-identical.
-- Role never comes from a client argument — always resolved via auth.uid() → profile.
create or replace function private.auth_can_see_office(target uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select
    private.auth_role() = 'admin'
    or (private.auth_role() = any (array['master','finance','supervisor','regular'])
        and target = private.auth_office_id())
    or (private.auth_role() = any (array['master','finance','supervisor'])
        and target in (select * from private.office_subtree_ids(private.auth_office_id())));
$$;

create or replace function private.auth_can_manage_office(target uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select
    private.auth_role() = 'admin'
    or (private.auth_role() = any (array['master','finance','supervisor','regular'])
        and target = private.auth_office_id())
    or (private.auth_role() = any (array['master','supervisor'])
        and target in (select * from private.office_subtree_ids(private.auth_office_id())));
$$;

-- ─────────────── 4. The two contradictory foundational policies (exactly 2) ───────────────
-- INF-003: org-wide structure is Admin-only (the /offices server action already enforces this).
drop policy if exists office_write on public.office;
create policy office_write on public.office for all
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = 'admin')
  with check (tenant_id = private.auth_tenant_id() and private.auth_role() = 'admin');

-- ROLE-002/003: master/finance read profiles of their office TREE only (was tenant-wide).
-- Self and admin(tenant) unchanged; supervisor/regular stay self-only (no widening).
drop policy if exists profile_self on public.profile;
create policy profile_self on public.profile for select
  using (id = auth.uid()
     or (tenant_id = private.auth_tenant_id()
         and (private.auth_role() = 'admin'
              or (private.auth_role() = any (array['master','finance'])
                  and private.auth_can_see_office(office_id)))));

-- ─────────────── 5. Least-privilege EXECUTE hardening (internal-only functions) ───────────────
-- Schema non-exposure is not a substitute for least privilege. The three NEW functions are
-- internal-only: policies reach the tree ONLY through the auth_can_see/manage helpers, which
-- run as their DEFINER (owner), so they keep calling office_subtree_ids without any client
-- EXECUTE privilege. auth_accessible_office_ids has NO direct application consumer (verified:
-- zero call sites in src/ — the TS mirror accessibleOfficeIds is pure in-memory); a future
-- consumer slice must add its own explicit minimal grant. office_parent_guard is trigger-only
-- (EXECUTE is checked once at CREATE TRIGGER time, by the migration role — never per-DML).
-- The PRE-EXISTING helpers auth_can_see_office / auth_can_manage_office keep their existing
-- ACLs untouched: RLS policy expressions execute as the CALLING role, so authenticated must
-- retain EXECUTE on them (CREATE OR REPLACE above preserves ACLs by design).
revoke all on function private.office_subtree_ids(uuid) from public, anon, authenticated;
revoke all on function private.auth_accessible_office_ids() from public, anon, authenticated;
revoke all on function private.office_parent_guard() from public, anon, authenticated;

commit;
