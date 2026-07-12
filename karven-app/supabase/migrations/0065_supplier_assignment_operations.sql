-- 0065: CORE-3A B2 — Supplier assignment persistence: atomic RPCs + capability guards (AQA-030).
-- Security model (chosen; documented in the B2 report): the repo's native transactional pattern is
-- SECURITY INVOKER RPCs + RLS (see 0039 correct_reservation_*). We follow it:
--   * atomic writes go through SECURITY INVOKER RPCs in public (granted to authenticated, revoked from
--     public/anon) — RLS from 0064 still enforces tenant + managing-office + Finance-no-write;
--   * ROLE-transition capability (only master/admin may confirm/unconfirm, mark complete/na, reopen,
--     edit a confirmed row, cancel a confirmed row; nobody may reactivate a cancelled row; new rows
--     start 'assigned') is enforced by BEFORE INSERT/UPDATE TRIGGERS so it CANNOT be bypassed by a
--     direct PostgREST table write — this is the §4 "acceptable alternative" (triggers prove the matrix);
--   * hard delete is removed by REVOKE DELETE (the model cancels, never deletes).
-- This deliberately avoids public SECURITY DEFINER RPCs (which would add new
-- authenticated_security_definer_function_executable advisor findings, forbidden by §15).
-- Additive; text + CHECK; staging-first. Does NOT modify 0064.
--
-- ============================== ROLLBACK BLOCK ==============================
-- To reverse on staging, run:
--   drop function if exists public.core3a_assign_supplier(uuid,text,uuid,uuid,uuid,uuid,uuid,text);
--   drop function if exists public.core3a_update_assignment(uuid,uuid,uuid,uuid,uuid,uuid,text);
--   drop function if exists public.core3a_confirm_assignment(uuid);
--   drop function if exists public.core3a_unconfirm_assignment(uuid);
--   drop function if exists public.core3a_cancel_assignment(uuid);
--   drop function if exists public.core3a_mark_category_complete(uuid,text);
--   drop function if exists public.core3a_mark_category_na(uuid,text);
--   drop function if exists public.core3a_reopen_category(uuid,text);
--   drop function if exists public.core3a_update_category_note(uuid,text,text);
--   drop trigger if exists core3a_assignment_capability on public.reservation_supplier_assignment;
--   drop trigger if exists core3a_category_capability on public.reservation_supplier_category;
--   drop function if exists private.core3a_assignment_capability();
--   drop function if exists private.core3a_category_capability();
--   grant delete on public.reservation_supplier_category to authenticated;   -- restore prior grant
--   grant delete on public.reservation_supplier_assignment to authenticated;
-- ============================================================================

-- no hard delete of operational assignment rows via the authenticated API (model cancels, never deletes)
revoke delete on public.reservation_supplier_category from authenticated, anon;
revoke delete on public.reservation_supplier_assignment from authenticated, anon;

-- ─────────────── capability guards (private, SECURITY DEFINER, search_path pinned) ───────────────
-- These fire on EVERY write (RPC or direct PostgREST), so the role-transition matrix cannot be bypassed.
create or replace function private.core3a_assignment_capability()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_role text := private.auth_role();
begin
  if tg_op = 'INSERT' then
    if new.status <> 'assigned' then raise exception 'INVALID_CATEGORY_STATE' using errcode = 'check_violation'; end if;
    return new;
  end if;
  -- a cancelled row can never be reactivated
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'ASSIGNMENT_ALREADY_CANCELLED' using errcode = 'check_violation';
  end if;
  if old.status = 'assigned' and new.status = 'confirmed' then
    if v_role not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED' using errcode = 'check_violation'; end if;
    if new.confirmed_by is distinct from auth.uid() then raise exception 'INVALID_CATEGORY_STATE' using errcode = 'check_violation'; end if;
  elsif old.status = 'confirmed' and new.status = 'assigned' then
    if v_role not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED' using errcode = 'check_violation'; end if;
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    if old.status = 'confirmed' and v_role not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED' using errcode = 'check_violation'; end if;
  elsif old.status = 'confirmed' and new.status = 'confirmed' then
    if (new.hotel_supplier_id, new.restaurant_id, new.restaurant_menu_id, new.guide_id, new.transport_company_id, new.note)
       is distinct from
       (old.hotel_supplier_id, old.restaurant_id, old.restaurant_menu_id, old.guide_id, old.transport_company_id, old.note)
    then raise exception 'INVALID_CATEGORY_STATE' using errcode = 'check_violation'; end if;
  end if;
  return new;
end $$;

create or replace function private.core3a_category_capability()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_role text := private.auth_role();
begin
  if tg_op = 'INSERT' then
    if new.status in ('complete','na') and v_role not in ('master','admin') then
      raise exception 'ROLE_NOT_ALLOWED' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if (new.status in ('complete','na') and new.status is distinct from old.status)
     or (old.status = 'na' and new.status <> 'na') then
    if v_role not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED' using errcode = 'check_violation'; end if;
  end if;
  if new.status in ('complete','na') and new.status is distinct from old.status
     and new.completed_by is distinct from auth.uid() then
    raise exception 'INVALID_CATEGORY_STATE' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger core3a_assignment_capability before insert or update on public.reservation_supplier_assignment
  for each row execute function private.core3a_assignment_capability();
create trigger core3a_category_capability before insert or update on public.reservation_supplier_category
  for each row execute function private.core3a_category_capability();

-- ─────────────── atomic RPCs (SECURITY INVOKER → RLS from 0064 applies; granted to authenticated) ───────────────

-- 8.1 assign: upsert category (locked) + insert assignment, in one transaction.
create or replace function public.core3a_assign_supplier(
  p_reservation_id uuid, p_category text,
  p_hotel_supplier_id uuid, p_restaurant_id uuid, p_restaurant_menu_id uuid,
  p_guide_id uuid, p_transport_company_id uuid, p_note text) returns uuid
language plpgsql set search_path to 'public' as $$
declare v_arch text; v_office uuid; v_cat_status text; v_id uuid; v_target uuid;
begin
  if p_category not in ('hotel','transport','guide','restaurant') then raise exception 'INVALID_TARGET'; end if;
  if private.auth_role() not in ('regular','supervisor','master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select status, office_id into v_arch, v_office from public.reservation where id = p_reservation_id;
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if v_arch = 'archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  select status into v_cat_status from public.reservation_supplier_category
    where reservation_id = p_reservation_id and category = p_category for update;
  if not found then
    insert into public.reservation_supplier_category (reservation_id, category, status, created_by)
      values (p_reservation_id, p_category, 'in_progress', auth.uid());
  elsif v_cat_status = 'na' then
    raise exception 'CATEGORY_IS_NA';
  elsif v_cat_status = 'complete' then
    update public.reservation_supplier_category
      set status='in_progress', completed_by=null, completed_at=null, updated_by=auth.uid(), updated_at=now()
      where reservation_id=p_reservation_id and category=p_category;
  elsif v_cat_status = 'not_started' then
    update public.reservation_supplier_category set status='in_progress', updated_by=auth.uid(), updated_at=now()
      where reservation_id=p_reservation_id and category=p_category;
  end if;
  v_target := coalesce(p_hotel_supplier_id, p_restaurant_id, p_guide_id, p_transport_company_id);
  if v_target is not null and exists (select 1 from public.reservation_supplier_assignment
      where reservation_id=p_reservation_id and category=p_category and status<>'cancelled'
        and coalesce(hotel_supplier_id,restaurant_id,guide_id,transport_company_id) = v_target) then
    raise exception 'DUPLICATE_ACTIVE_TARGET';
  end if;
  insert into public.reservation_supplier_assignment
    (reservation_id, category, hotel_supplier_id, restaurant_id, restaurant_menu_id, guide_id, transport_company_id, status, note, created_by)
    values (p_reservation_id, p_category, p_hotel_supplier_id, p_restaurant_id, p_restaurant_menu_id, p_guide_id, p_transport_company_id, 'assigned', p_note, auth.uid())
    returning id into v_id;
  return v_id;
end $$;

-- 8.2 update an UNCONFIRMED assignment's target/menu/note (category & reservation immutable).
create or replace function public.core3a_update_assignment(
  p_assignment_id uuid, p_hotel_supplier_id uuid, p_restaurant_id uuid, p_restaurant_menu_id uuid,
  p_guide_id uuid, p_transport_company_id uuid, p_note text) returns void
language plpgsql set search_path to 'public' as $$
declare v_res uuid; v_cat text; v_status text; v_office uuid; v_target uuid;
begin
  select a.reservation_id, a.category, a.status into v_res, v_cat, v_status
    from public.reservation_supplier_assignment a where a.id = p_assignment_id for update;
  if not found then raise exception 'ASSIGNMENT_NOT_FOUND'; end if;
  if private.auth_role() not in ('regular','supervisor','master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id = v_res;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id = v_res) = 'archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  if v_status = 'cancelled' then raise exception 'ASSIGNMENT_ALREADY_CANCELLED'; end if;
  if v_status = 'confirmed' then raise exception 'ASSIGNMENT_ALREADY_CONFIRMED'; end if;
  v_target := coalesce(p_hotel_supplier_id, p_restaurant_id, p_guide_id, p_transport_company_id);
  if v_target is not null and exists (select 1 from public.reservation_supplier_assignment
      where reservation_id=v_res and category=v_cat and id<>p_assignment_id and status<>'cancelled'
        and coalesce(hotel_supplier_id,restaurant_id,guide_id,transport_company_id) = v_target) then
    raise exception 'DUPLICATE_ACTIVE_TARGET';
  end if;
  update public.reservation_supplier_assignment set
    hotel_supplier_id=p_hotel_supplier_id, restaurant_id=p_restaurant_id, restaurant_menu_id=p_restaurant_menu_id,
    guide_id=p_guide_id, transport_company_id=p_transport_company_id, note=p_note, updated_by=auth.uid()
  where id=p_assignment_id;
  if not found then raise exception 'OFFICE_NOT_ALLOWED'; end if;
end $$;

-- 8.3 confirm (master/admin): assigned -> confirmed, audit = self.
create or replace function public.core3a_confirm_assignment(p_assignment_id uuid) returns void
language plpgsql set search_path to 'public' as $$
declare v_res uuid; v_status text; v_office uuid;
begin
  select a.reservation_id, a.status into v_res, v_status
    from public.reservation_supplier_assignment a where a.id=p_assignment_id for update;
  if not found then raise exception 'ASSIGNMENT_NOT_FOUND'; end if;
  if private.auth_role() not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id=v_res;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id=v_res)='archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  if v_status='cancelled' then raise exception 'ASSIGNMENT_ALREADY_CANCELLED'; end if;
  if v_status='confirmed' then raise exception 'ASSIGNMENT_ALREADY_CONFIRMED'; end if;
  update public.reservation_supplier_assignment
    set status='confirmed', confirmed_by=auth.uid(), confirmed_at=now(), updated_by=auth.uid() where id=p_assignment_id;
end $$;

-- 8.4 unconfirm (master/admin): confirmed -> assigned, clear audit, revert a complete category.
create or replace function public.core3a_unconfirm_assignment(p_assignment_id uuid) returns void
language plpgsql set search_path to 'public' as $$
declare v_res uuid; v_cat text; v_status text; v_office uuid;
begin
  select a.reservation_id, a.category, a.status into v_res, v_cat, v_status
    from public.reservation_supplier_assignment a where a.id=p_assignment_id for update;
  if not found then raise exception 'ASSIGNMENT_NOT_FOUND'; end if;
  if private.auth_role() not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id=v_res;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id=v_res)='archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  if v_status='cancelled' then raise exception 'ASSIGNMENT_ALREADY_CANCELLED'; end if;
  if v_status<>'confirmed' then raise exception 'ASSIGNMENT_NOT_CONFIRMED'; end if;
  update public.reservation_supplier_assignment
    set status='assigned', confirmed_by=null, confirmed_at=null, updated_by=auth.uid() where id=p_assignment_id;
  update public.reservation_supplier_category
    set status='in_progress', completed_by=null, completed_at=null, updated_by=auth.uid(), updated_at=now()
    where reservation_id=v_res and category=v_cat and status='complete';
end $$;

-- 8.5 cancel: assigned by anyone (office); confirmed by master/admin. Recompute a complete category.
create or replace function public.core3a_cancel_assignment(p_assignment_id uuid) returns void
language plpgsql set search_path to 'public' as $$
declare v_res uuid; v_cat text; v_status text; v_office uuid; v_cat_status text; v_ok boolean;
begin
  select a.reservation_id, a.category, a.status into v_res, v_cat, v_status
    from public.reservation_supplier_assignment a where a.id=p_assignment_id for update;
  if not found then raise exception 'ASSIGNMENT_NOT_FOUND'; end if;
  if v_status='cancelled' then raise exception 'ASSIGNMENT_ALREADY_CANCELLED'; end if;
  if private.auth_role() not in ('regular','supervisor','master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  if v_status='confirmed' and private.auth_role() not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id=v_res;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id=v_res)='archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  update public.reservation_supplier_assignment set status='cancelled', confirmed_by=null, confirmed_at=null, updated_by=auth.uid() where id=p_assignment_id;
  select status into v_cat_status from public.reservation_supplier_category
    where reservation_id=v_res and category=v_cat for update;
  if v_cat_status='complete' then
    select (count(*) filter (where status<>'cancelled') >= 1
            and count(*) filter (where status not in ('cancelled','confirmed')) = 0) into v_ok
      from public.reservation_supplier_assignment where reservation_id=v_res and category=v_cat;
    if not v_ok then
      update public.reservation_supplier_category
        set status='in_progress', completed_by=null, completed_at=null, updated_by=auth.uid(), updated_at=now()
        where reservation_id=v_res and category=v_cat;
    end if;
  end if;
end $$;

-- 8.6 mark Complete (master/admin): require >=1 active AND all active confirmed.
create or replace function public.core3a_mark_category_complete(p_reservation_id uuid, p_category text) returns void
language plpgsql set search_path to 'public' as $$
declare v_office uuid; v_cat_status text; v_ok boolean;
begin
  if p_category not in ('hotel','transport','guide','restaurant') then raise exception 'INVALID_TARGET'; end if;
  if private.auth_role() not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id=p_reservation_id;
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id=p_reservation_id)='archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  select status into v_cat_status from public.reservation_supplier_category
    where reservation_id=p_reservation_id and category=p_category for update;
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  if v_cat_status='na' then raise exception 'CATEGORY_IS_NA'; end if;
  if (select count(*) from public.reservation_supplier_assignment
        where reservation_id=p_reservation_id and category=p_category and status<>'cancelled')=0 then
    raise exception 'NO_ACTIVE_ASSIGNMENTS';
  end if;
  select count(*) filter (where status not in ('cancelled','confirmed'))=0 into v_ok
    from public.reservation_supplier_assignment where reservation_id=p_reservation_id and category=p_category;
  if not v_ok then raise exception 'UNCONFIRMED_ASSIGNMENTS_EXIST'; end if;
  update public.reservation_supplier_category
    set status='complete', completed_by=auth.uid(), completed_at=now(), updated_by=auth.uid(), updated_at=now()
    where reservation_id=p_reservation_id and category=p_category;
end $$;

-- 8.7 mark N/A (master/admin): require zero active; upsert category -> na.
create or replace function public.core3a_mark_category_na(p_reservation_id uuid, p_category text) returns void
language plpgsql set search_path to 'public' as $$
declare v_office uuid;
begin
  if p_category not in ('hotel','transport','guide','restaurant') then raise exception 'INVALID_TARGET'; end if;
  if private.auth_role() not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id=p_reservation_id;
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id=p_reservation_id)='archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  if (select count(*) from public.reservation_supplier_assignment
        where reservation_id=p_reservation_id and category=p_category and status<>'cancelled') > 0 then
    raise exception 'ACTIVE_ASSIGNMENTS_EXIST';
  end if;
  insert into public.reservation_supplier_category (reservation_id, category, status, completed_by, completed_at, created_by)
    values (p_reservation_id, p_category, 'na', auth.uid(), now(), auth.uid())
  on conflict (reservation_id, category) do update
    set status='na', completed_by=auth.uid(), completed_at=now(), updated_by=auth.uid(), updated_at=now();
end $$;

-- 8.8 reopen (master/admin): complete -> in_progress; na (no active) -> not_started; clear audit.
create or replace function public.core3a_reopen_category(p_reservation_id uuid, p_category text) returns void
language plpgsql set search_path to 'public' as $$
declare v_office uuid; v_cat_status text;
begin
  if p_category not in ('hotel','transport','guide','restaurant') then raise exception 'INVALID_TARGET'; end if;
  if private.auth_role() not in ('master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id=p_reservation_id;
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id=p_reservation_id)='archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  select status into v_cat_status from public.reservation_supplier_category
    where reservation_id=p_reservation_id and category=p_category for update;
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  if v_cat_status='complete' then
    update public.reservation_supplier_category set status='in_progress', completed_by=null, completed_at=null, updated_by=auth.uid(), updated_at=now()
      where reservation_id=p_reservation_id and category=p_category;
  elsif v_cat_status='na' then
    update public.reservation_supplier_category set status='not_started', completed_by=null, completed_at=null, updated_by=auth.uid(), updated_at=now()
      where reservation_id=p_reservation_id and category=p_category;
  else
    raise exception 'INVALID_CATEGORY_STATE';
  end if;
end $$;

-- 8.9 update category note (regular+): create as not_started if absent; never changes readiness status.
create or replace function public.core3a_update_category_note(p_reservation_id uuid, p_category text, p_note text) returns void
language plpgsql set search_path to 'public' as $$
declare v_office uuid;
begin
  if p_category not in ('hotel','transport','guide','restaurant') then raise exception 'INVALID_TARGET'; end if;
  if private.auth_role() not in ('regular','supervisor','master','admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  select office_id into v_office from public.reservation where id=p_reservation_id;
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  if not private.auth_can_manage_office(v_office) then raise exception 'OFFICE_NOT_ALLOWED'; end if;
  if (select status from public.reservation where id=p_reservation_id)='archived' then raise exception 'RESERVATION_ARCHIVED'; end if;
  insert into public.reservation_supplier_category (reservation_id, category, status, note, created_by)
    values (p_reservation_id, p_category, 'not_started', p_note, auth.uid())
  on conflict (reservation_id, category) do update set note=excluded.note, updated_by=auth.uid(), updated_at=now();
end $$;

-- ─────────────── execute grants: authenticated only (never anon/public) ───────────────
revoke all on function public.core3a_assign_supplier(uuid,text,uuid,uuid,uuid,uuid,uuid,text) from public, anon;
revoke all on function public.core3a_update_assignment(uuid,uuid,uuid,uuid,uuid,uuid,text) from public, anon;
revoke all on function public.core3a_confirm_assignment(uuid) from public, anon;
revoke all on function public.core3a_unconfirm_assignment(uuid) from public, anon;
revoke all on function public.core3a_cancel_assignment(uuid) from public, anon;
revoke all on function public.core3a_mark_category_complete(uuid,text) from public, anon;
revoke all on function public.core3a_mark_category_na(uuid,text) from public, anon;
revoke all on function public.core3a_reopen_category(uuid,text) from public, anon;
revoke all on function public.core3a_update_category_note(uuid,text,text) from public, anon;

grant execute on function public.core3a_assign_supplier(uuid,text,uuid,uuid,uuid,uuid,uuid,text) to authenticated;
grant execute on function public.core3a_update_assignment(uuid,uuid,uuid,uuid,uuid,uuid,text) to authenticated;
grant execute on function public.core3a_confirm_assignment(uuid) to authenticated;
grant execute on function public.core3a_unconfirm_assignment(uuid) to authenticated;
grant execute on function public.core3a_cancel_assignment(uuid) to authenticated;
grant execute on function public.core3a_mark_category_complete(uuid,text) to authenticated;
grant execute on function public.core3a_mark_category_na(uuid,text) to authenticated;
grant execute on function public.core3a_reopen_category(uuid,text) to authenticated;
grant execute on function public.core3a_update_category_note(uuid,text,text) to authenticated;
