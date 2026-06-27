-- 0011 audit fixes (security/integrity):
-- C1: prevent privilege escalation — a user may only change their own full_name.
--     Column-level privileges are used because a WITH CHECK with a SECURITY DEFINER
--     helper would see the in-transaction NEW row and tautologically pass.
revoke update on public.profile from authenticated, anon;
grant update (full_name) on public.profile to authenticated;

-- C2: give every office-less profile (the admin) a real HQ office so server actions
--     never have to guess one (AZ = Baku HQ).
update public.profile p set office_id = o.id
  from public.office o
  where p.office_id is null and o.tenant_id = p.tenant_id and o.code = 'AZ';

-- H3: one reservation per quotation — blocks the double-convert race at the DB.
create unique index if not exists reservation_one_per_quotation
  on public.reservation(quotation_id) where quotation_id is not null;
