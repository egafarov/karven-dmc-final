-- 0036: minimal append-only audit log for sensitive mutations.
-- A DB trigger (SECURITY DEFINER) captures every INSERT/UPDATE/DELETE on the financial/sensitive
-- tables, recording: actor (auth.uid()), timestamp, table, row id, action, BEFORE json, AFTER json,
-- and an optional reason (set by a correction flow via the `audit.reason` GUC). Trigger-based so
-- application code cannot bypass it. Read-only to Admin/Master/Finance; no client writes at all.
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  tenant_id   uuid,
  actor       uuid,                       -- auth.uid() of whoever made the change (null = system/cron)
  table_name  text not null,
  row_id      uuid,
  action      text not null,              -- INSERT | UPDATE | DELETE
  before_json jsonb,                      -- row before change (null on INSERT)
  after_json  jsonb,                      -- row after change  (null on DELETE)
  reason      text,                       -- optional human reason for corrections
  created_at  timestamptz not null default now()
);
create index if not exists audit_log_tenant_idx on public.audit_log (tenant_id, created_at desc);
create index if not exists audit_log_row_idx    on public.audit_log (table_name, row_id);

alter table public.audit_log enable row level security;
drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select
  using (tenant_id = private.auth_tenant_id() and private.auth_role() = any (array['admin','master','finance']));
-- intentionally NO insert/update/delete policy: append-only, written only by the definer trigger.

create or replace function private.audit_capture()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_tenant uuid; v_row uuid; v_before jsonb; v_after jsonb; v_reason text;
begin
  if (tg_op = 'DELETE') then
    v_tenant := old.tenant_id; v_row := old.id;
    v_before := to_jsonb(old) - 'snapshot'; v_after := null;
  elsif (tg_op = 'UPDATE') then
    v_tenant := new.tenant_id; v_row := new.id;
    v_before := to_jsonb(old) - 'snapshot'; v_after := to_jsonb(new) - 'snapshot';
    if v_before = v_after then return new; end if;   -- nothing meaningful changed
  else -- INSERT
    v_tenant := new.tenant_id; v_row := new.id;
    v_before := null; v_after := to_jsonb(new) - 'snapshot';
  end if;
  -- optional reason, set by a correction RPC via: select set_config('audit.reason', '...', true)
  v_reason := nullif(current_setting('audit.reason', true), '');
  insert into public.audit_log(tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)
  values (v_tenant, auth.uid(), tg_table_name, v_row, tg_op, v_before, v_after, v_reason);
  if (tg_op = 'DELETE') then return old; else return new; end if;
end $$;

-- attach to the sensitive tables: costs+penalties, commissions, payments, invoice lines, segment
-- prices, optionals, guide cash, reservation (status), profile (role/office changes).
do $$ declare t text; begin
  foreach t in array array[
    'reservation','reservation_cost','reservation_commission','payment',
    'invoice','reservation_segment','optional_tour','guide_cash','profile'
  ] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function private.audit_capture()', t);
  end loop;
end $$;
