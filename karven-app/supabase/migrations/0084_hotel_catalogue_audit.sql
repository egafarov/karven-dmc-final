-- 0084: HOTEL-AUDIT-01 - hotel catalogue changes leave a trail.
--
-- WHY. PR #190 decided WHO may edit the hotel catalogue. PR #191 enforced that decision at RLS.
-- Neither recorded WHAT was edited. During the PR #191 production smoke two hotel_rate UPDATEs
-- were made and restored and `audit_log` did not move: 770 rows before, 770 rows after, max id 773
-- both times. A live check confirms the cause - there is no trigger of any kind on supplier,
-- hotel_rate, stop_sale, supplier_contact, allotment or allotment_movement, and hotelActions.ts
-- contains no audit call. Someone with the right role can therefore rewrite a room rate and leave
-- nothing behind but the new number.
--
-- WHY A TRIGGER AND NOT APP CODE. This is not a style preference; the repo already answered it.
-- 0036 created audit_log with RLS on and exactly ONE policy - audit_log_select, for admin, master
-- and finance - and says so in its own words: "intentionally NO insert/update/delete policy:
-- append-only, written only by the definer trigger", and "Trigger-based so application code cannot
-- bypass it". An app-layer insert from a user session would be REFUSED by that RLS, and the only
-- ways to make it succeed are to add an insert policy (which would let any PostgREST client forge
-- audit rows) or to route it through a definer RPC (a trigger with a bypassable call site). Either
-- one would hand back the hole PR #191 just closed. So this file follows 0036, and follows the two
-- later slices that needed a table-shaped payload - private.city_audit_capture (0041-era) and
-- private.partner_audit_capture / partner_audit_redact - by adding ONE capture function of the
-- same family rather than a second audit vocabulary.
--
-- WHAT THE GENERIC 0036 FUNCTION COULD NOT DO, AND WHY THIS ONE EXISTS. private.audit_capture()
-- already records actor, tenant, table, row id, operation, before and after. Attached to the three
-- CHILD tables it would write `supplier_id` and stop there: a uuid, no hotel name. Nobody reading
-- the log could say which hotel was repriced without a second lookup, and once the hotel row is
-- gone nobody could say it at all. This function adds the two things a reader actually needs -
-- `hotel_label` (which hotel) and `entity_label` (which rate / stop-sale / contact) - alongside a
-- stable `audit_event` key, exactly the way city_audit_capture writes 'audit_event','city_created'.
--
-- SCOPE, AND THE ONE PLACE THIS FILE DELIBERATELY LEANS THE OPPOSITE WAY TO 0083.
--   * supplier is SHARED across six categories and the payable-supplier screen owns the other
--     five, so the three supplier triggers carry a WHEN clause and fire on hotel rows only. The
--     UPDATE trigger fires when EITHER side is a hotel, so re-categorising a hotel out of the
--     catalogue is recorded rather than lost.
--   * The three child tables are shared the same way (that is why 0083 probes the parent), but a
--     WHEN clause cannot contain a lookup, so the hotel test lives inside the function.
--   * DIRECTION. 0083 refuses a write unless the parent PROVES it is not a hotel - deny by
--     default, because a wrong answer there opens a door. An audit trail must lean the other way:
--     this function stays silent ONLY when the parent proves it is NOT a hotel, so an orphaned,
--     cascade-deleted or otherwise unresolvable parent is LOGGED rather than lost. Log by default.
--   * allotment and allotment_movement are NOT included. /hotels only READS them
--     (page.tsx: supabase.from("allotment").select("*")); no server action writes either table.
--     Discovery did not prove they are written by /hotels, so this slice leaves them alone.
--
-- WHAT THIS FILE DOES NOT TOUCH: no policy, no role, no grant, no column, no data. audit_log's
-- 0036 schema is sufficient as it stands - office_id already travels inside the row payload - so
-- nothing about audit_log itself changes here.
--
-- IF THE AUDIT INSERT FAILS. It cannot fail "after" the business write: the trigger runs inside
-- the same transaction, so a failed audit insert aborts the write with it. 0036 installs no
-- exception handler and neither does this file. That is the repo's existing semantics, chosen
-- rather than guessed.
--
-- ROLLBACK BLOCK (comment only - nothing below this line inside the block is executed).
-- Removing the six triggers restores the pre-0084 behaviour exactly: hotel catalogue writes stop
-- being recorded and nothing else changes. Dropping the function is optional and safe once the
-- triggers are gone.
--
--   drop trigger if exists hotel_audit_supplier_insert on public.supplier;
--   drop trigger if exists hotel_audit_supplier_update on public.supplier;
--   drop trigger if exists hotel_audit_supplier_delete on public.supplier;
--   drop trigger if exists hotel_audit_hotel_rate on public.hotel_rate;
--   drop trigger if exists hotel_audit_stop_sale on public.stop_sale;
--   drop trigger if exists hotel_audit_supplier_contact on public.supplier_contact;
--   drop function if exists private.hotel_catalogue_audit_capture();
--
-- Rows already written to audit_log are left in place: audit_log is append-only by design and a
-- rollback of the recording mechanism is not a licence to erase what it recorded.

begin;

create or replace function private.hotel_catalogue_audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $fn$
declare
  v_before  jsonb;
  v_after   jsonb;
  v_live    jsonb;   -- whichever side survives: new on INSERT/UPDATE, old on DELETE
  v_meta    jsonb;
  v_reason  text;
  v_cat     text;
  v_hotel   text;
  v_entity  text;
  v_event   text;
begin
  if (tg_op = 'DELETE') then
    v_before := to_jsonb(old); v_after := null;
  elsif (tg_op = 'UPDATE') then
    if to_jsonb(old) = to_jsonb(new) then return new; end if;   -- nothing meaningful changed
    v_before := to_jsonb(old); v_after := to_jsonb(new);
  else
    v_before := null; v_after := to_jsonb(new);
  end if;
  v_live := coalesce(v_after, v_before);

  -- WHICH HOTEL. supplier carries its own name and category; the three child tables hang off one.
  -- Everything is read out of the jsonb payload rather than the row type, so one function serves
  -- four differently-shaped tables without ever touching a column the table does not have.
  if (tg_table_name = 'supplier') then
    if (coalesce(v_before ->> 'category', '') = 'hotel'
        or coalesce(v_after ->> 'category', '') = 'hotel') then
      v_cat := 'hotel';
    else
      v_cat := coalesce(v_after ->> 'category', v_before ->> 'category');
    end if;
    v_hotel := coalesce(v_after ->> 'name', v_before ->> 'name');
  else
    select s.category, s.name into v_cat, v_hotel
      from public.supplier s
     where s.id = (v_live ->> 'supplier_id')::uuid;
  end if;

  -- LOG BY DEFAULT: stay silent only when the parent PROVES it is not a hotel.
  if (v_cat is not null and v_cat <> 'hotel') then
    if (tg_op = 'DELETE') then return old; else return new; end if;
  end if;

  v_entity := case tg_table_name
    when 'supplier' then v_hotel
    when 'hotel_rate' then nullif(trim(concat_ws(' ',
      coalesce(v_live ->> 'market', ''), coalesce(v_live ->> 'board', ''),
      coalesce(v_live ->> 'currency', ''),
      coalesce(v_live ->> 'valid_from', ''), '..', coalesce(v_live ->> 'valid_to', ''))), '')
    when 'stop_sale' then nullif(trim(concat_ws(' ',
      coalesce(v_live ->> 'room_type', 'all rooms'), coalesce(v_live ->> 'market', ''),
      coalesce(v_live ->> 'date_from', ''), '..', coalesce(v_live ->> 'date_to', ''))), '')
    when 'supplier_contact' then nullif(trim(concat_ws(' ',
      coalesce(v_live ->> 'first_name', ''), coalesce(v_live ->> 'last_name', ''))), '')
    end;

  v_event := case tg_table_name
    when 'supplier' then 'hotel_profile'
    when 'hotel_rate' then 'hotel_rate'
    when 'stop_sale' then 'hotel_stop_sale'
    when 'supplier_contact' then 'hotel_contact'
    end
    || case tg_op when 'INSERT' then '_created' when 'UPDATE' then '_updated' else '_deleted' end;

  -- The label rides on the side that EXISTS, so a delete is described as well as a create.
  v_meta := jsonb_build_object('audit_event', v_event, 'hotel_label', v_hotel, 'entity_label', v_entity);
  if (v_after is not null) then v_after := v_after || v_meta; else v_before := v_before || v_meta; end if;

  v_reason := nullif(current_setting('audit.reason', true), '');
  insert into public.audit_log(tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
  values ((v_live ->> 'tenant_id')::uuid, auth.uid(), tg_table_name, (v_live ->> 'id')::uuid,
          tg_op, v_before, v_after, v_reason);

  if (tg_op = 'DELETE') then return old; else return new; end if;
end $fn$;

-- supplier: one trigger per operation, because a WHEN clause can only name the side that exists.
drop trigger if exists hotel_audit_supplier_insert on public.supplier;
create trigger hotel_audit_supplier_insert after insert on public.supplier
  for each row when (new.category = 'hotel')
  execute function private.hotel_catalogue_audit_capture();

drop trigger if exists hotel_audit_supplier_update on public.supplier;
create trigger hotel_audit_supplier_update after update on public.supplier
  for each row when (old.category = 'hotel' or new.category = 'hotel')
  execute function private.hotel_catalogue_audit_capture();

drop trigger if exists hotel_audit_supplier_delete on public.supplier;
create trigger hotel_audit_supplier_delete after delete on public.supplier
  for each row when (old.category = 'hotel')
  execute function private.hotel_catalogue_audit_capture();

-- the three child tables: all three operations each; the hotel test lives inside the function.
do $$ declare t text; begin
  foreach t in array array['hotel_rate','stop_sale','supplier_contact'] loop
    execute format('drop trigger if exists hotel_audit_%1$s on public.%1$s', t);
    execute format('create trigger hotel_audit_%1$s after insert or update or delete on public.%1$s for each row execute function private.hotel_catalogue_audit_capture()', t);
  end loop;
end $$;

commit;
