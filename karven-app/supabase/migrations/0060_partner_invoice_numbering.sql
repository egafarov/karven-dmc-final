-- 0060: P2.1C — partner invoice numbering (PARTNER_CODE-DDMM-SEQ, e.g. WGN-2706-03).
-- Owner-approved format (spec merged in PR #12):
--   * PARTNER_CODE = partner.code, validated ^[A-Z0-9]{2,5}$ at issue time;
--   * DDMM = invoice issue/create date (fallback: current date at Asia/Baku when null);
--   * SEQ  = per (tenant_id, partner_id) running number, minimum 2 digits (03),
--            continuing naturally after 99 (100, 101, …); NO annual reset;
--            not partner × legal entity.
-- Machinery (same pattern as 0038/0040):
--   * partner_invoice_counter: RLS enabled, ZERO policies = deny-all to API clients;
--     only the SECURITY DEFINER numbering function touches it.
--   * private.next_partner_invoice_number(): atomic upsert+increment, returns the full number.
--   * invoice_set_number trigger re-pointed to set_invoice_number_v2(): partner-linked
--     reservations get partner numbers; partner-less inserts keep the EXACT 0038 behavior
--     (private.next_invoice_number → INV-xxxxx) for internal drafts.
--   * invoice_block_generic_send trigger: generic INV-% numbers can never transition to 'sent'.
-- Explicitly NOT done here: no renumbering of existing invoices; invoice_counter (0038)
-- untouched; quotation/reservation numbering (P1-A3) untouched. Additive only — safe on the
-- data-empty production DB (applied to staging first per P2.1C-B2; NOT applied anywhere by
-- this file's mere existence).

-- per (tenant, partner) invoice counter — deny-all (no policies on purpose)
create table if not exists public.partner_invoice_counter (
  tenant_id  uuid not null references public.tenant(id)  on delete cascade,
  partner_id uuid not null references public.partner(id) on delete cascade,
  next_no    bigint not null default 1,
  primary key (tenant_id, partner_id)
);
alter table public.partner_invoice_counter enable row level security;

-- atomic partner-number generator (SECURITY DEFINER bypasses the deny-all counter; search_path pinned)
create or replace function private.next_partner_invoice_number(p_tenant uuid, p_partner uuid, p_issue_date date default null)
returns text
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_code text;
  v_no   bigint;
  v_date date;
  v_seq  text;
begin
  select upper(btrim(code)) into v_code
    from public.partner
   where id = p_partner and tenant_id = p_tenant;
  if v_code is null then
    raise exception 'PARTNER_NOT_FOUND: partner does not exist in this tenant';
  end if;
  if v_code !~ '^[A-Z0-9]{2,5}$' then
    raise exception 'INVALID_PARTNER_CODE: partner code must be 2-5 characters A-Z/0-9 to be used as the invoice prefix';
  end if;

  v_date := coalesce(p_issue_date, (now() at time zone 'Asia/Baku')::date);

  insert into public.partner_invoice_counter(tenant_id, partner_id)
       values (p_tenant, p_partner)
  on conflict (tenant_id, partner_id) do nothing;

  update public.partner_invoice_counter
     set next_no = next_no + 1
   where tenant_id = p_tenant and partner_id = p_partner
   returning next_no - 1 into v_no;

  -- minimum 2 digits, natural growth after 99 (greatest() prevents lpad truncation: 100 stays 100)
  v_seq := lpad(v_no::text, greatest(2, length(v_no::text)), '0');
  return v_code || '-' || to_char(v_date, 'DDMM') || '-' || v_seq;
end $$;

-- v2 number filler: keeps the 0038 contract (fills ONLY empty numbers; app-supplied numbers pass
-- through untouched) and adds the partner-aware path. 0038's next_invoice_number stays as-is.
create or replace function private.set_invoice_number_v2() returns trigger
language plpgsql security definer set search_path to 'public'
as $$
declare v_partner uuid;
begin
  if new.number is null or new.number = '' then
    select partner_id into v_partner from public.reservation where id = new.reservation_id;
    if v_partner is not null then
      new.number := private.next_partner_invoice_number(new.tenant_id, v_partner, new.issue_date);
    else
      new.number := private.next_invoice_number(new.tenant_id); -- 0038 fallback, unchanged
    end if;
  end if;
  return new;
end $$;

drop trigger if exists invoice_set_number on public.invoice;
create trigger invoice_set_number before insert on public.invoice
  for each row execute function private.set_invoice_number_v2();

-- DB-level send guard: a generic internal INV-% number can never go live. The server action
-- mirrors this with a friendlier message; this trigger is the belt-and-braces layer.
create or replace function private.block_generic_invoice_send() returns trigger
language plpgsql set search_path to 'public'
as $$
begin
  if new.status = 'sent' and old.status is distinct from 'sent' and new.number like 'INV-%' then
    raise exception 'GENERIC_NUMBER_NOT_SENDABLE: internal INV- numbers cannot be sent; link a partner with a valid 2-5 character code and re-issue the invoice';
  end if;
  return new;
end $$;

drop trigger if exists invoice_block_generic_send on public.invoice;
create trigger invoice_block_generic_send before update of status on public.invoice
  for each row execute function private.block_generic_invoice_send();
