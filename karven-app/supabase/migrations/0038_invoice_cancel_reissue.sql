-- 0038: invoice Cancel + Reissue (Option A, approved for alpha — no credit notes yet).
-- * Sent invoices stay immutable (0013 + server lock).
-- * A wrong sent invoice is CANCELLED with a required reason; the cancelled invoice is kept.
-- * After cancellation a NEW invoice can be issued for the same reservation → drop the
--   one-invoice-per-reservation unique constraint.
-- * Every invoice gets a real per-tenant sequence number (INV-00001) via a BEFORE INSERT trigger.
-- * The cancellation reason is written to audit_log.reason (the cancel RPC sets the audit.reason
--   GUC inside the same transaction the audit trigger reads).

-- per-tenant invoice counter (locked behind a SECURITY DEFINER function; no client access)
create table if not exists public.invoice_counter (
  tenant_id uuid primary key references public.tenant(id) on delete cascade,
  next_no   bigint not null default 1
);
alter table public.invoice_counter enable row level security;  -- no policy = no client access; definer fn bypasses

create or replace function private.next_invoice_number(p_tenant uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
declare v bigint;
begin
  insert into public.invoice_counter(tenant_id, next_no) values (p_tenant, 1)
    on conflict (tenant_id) do nothing;
  update public.invoice_counter set next_no = next_no + 1 where tenant_id = p_tenant
    returning next_no - 1 into v;
  return 'INV-' || lpad(v::text, 5, '0');
end $$;

create or replace function private.set_invoice_number() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.number is null or new.number = '' then
    new.number := private.next_invoice_number(new.tenant_id);
  end if;
  return new;
end $$;
drop trigger if exists invoice_set_number on public.invoice;
create trigger invoice_set_number before insert on public.invoice
  for each row execute function private.set_invoice_number();

-- cancellation reason kept on the invoice itself (also audited)
alter table public.invoice add column if not exists cancel_reason text;

-- allow re-issue: drop the single-column unique on reservation_id (whatever its name)
do $$
declare cname text;
begin
  select conname into cname from pg_constraint
   where conrelid = 'public.invoice'::regclass and contype = 'u'
     and conkey = (select array_agg(attnum)
                   from pg_attribute
                   where attrelid = 'public.invoice'::regclass and attname = 'reservation_id');
  if cname is not null then execute format('alter table public.invoice drop constraint %I', cname); end if;
end $$;

-- cancel-with-reason RPC. SECURITY INVOKER → RLS applies (caller must be able to write the invoice).
-- Sets audit.reason so the audit trigger records WHY in audit_log.reason.
create or replace function public.cancel_invoice(p_invoice_id uuid, p_reason text) returns void
language plpgsql as $$
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A cancellation reason is required.';
  end if;
  perform set_config('audit.reason', p_reason, true);
  update public.invoice
     set status = 'cancelled', cancel_reason = p_reason, updated_at = now()
   where id = p_invoice_id and status in ('draft', 'sent');
  if not found then
    raise exception 'Invoice not found, not permitted, or not cancellable (must be draft or sent).';
  end if;
end $$;
revoke all on function public.cancel_invoice(uuid, text) from public;
grant execute on function public.cancel_invoice(uuid, text) to authenticated;
