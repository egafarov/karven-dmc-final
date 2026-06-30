-- 0037: archived reservations are financially immutable.
-- Once a reservation is ARCHIVED, its financial child rows (costs, commissions, segment prices,
-- invoice) cannot be UPDATEd or DELETEd by anyone — corrections must be made as NEW adjustment
-- entries (INSERT stays allowed). This is enforced at the DB so no role and no code path can
-- silently edit a closed reservation's numbers. Every change is also recorded in audit_log (0036).
create or replace function private.block_archived_edit()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_status text;
begin
  select status into v_status from public.reservation
   where id = coalesce(new.reservation_id, old.reservation_id);
  if v_status = 'archived' then
    raise exception 'Reservation is archived — its financial values are locked. Add an adjustment/correction entry instead of editing.'
      using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$ declare t text; begin
  foreach t in array array['reservation_cost','reservation_commission','reservation_segment','invoice'] loop
    execute format('drop trigger if exists block_archived_%1$s on public.%1$s', t);
    execute format('create trigger block_archived_%1$s before update or delete on public.%1$s for each row execute function private.block_archived_edit()', t);
  end loop;
end $$;
