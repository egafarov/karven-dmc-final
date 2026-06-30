-- 0039: post-start financial corrections must carry a reason, recorded in audit_log.reason.
-- These RPCs set the `audit.reason` GUC and perform the UPDATE in ONE transaction, so the audit
-- trigger (0036) writes the reason. SECURITY INVOKER → RLS still applies (caller must be allowed to
-- write the row). Used by the server actions only when the tour has STARTED (before start, edits go
-- through the normal path with no reason required). Archived reservations remain hard-locked (0037).

create or replace function public.correct_reservation_cost(p_id uuid, p_patch jsonb, p_reason text) returns void
language plpgsql as $$
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'A correction reason is required after the tour has started.'; end if;
  perform set_config('audit.reason', p_reason, true);
  update public.reservation_cost set
    amount          = coalesce((p_patch->>'amount')::numeric, amount),
    expected_amount = coalesce((p_patch->>'expected_amount')::numeric, expected_amount),
    description     = coalesce(p_patch->>'description', description),
    category        = coalesce(p_patch->>'category', category),
    currency        = coalesce(p_patch->>'currency', currency),
    status          = coalesce(p_patch->>'status', status),
    cost_date       = coalesce(nullif(p_patch->>'cost_date','')::date, cost_date),
    supplier_id     = coalesce((p_patch->>'supplier_id')::uuid, supplier_id),
    office_id       = coalesce((p_patch->>'office_id')::uuid, office_id),
    variance_reason = coalesce(p_patch->>'variance_reason', variance_reason),
    note            = coalesce(p_patch->>'note', note)
  where id = p_id;
  if not found then raise exception 'Not found or not permitted.'; end if;
end $$;

create or replace function public.correct_reservation_commission(p_id uuid, p_patch jsonb, p_reason text) returns void
language plpgsql as $$
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'A correction reason is required after the tour has started.'; end if;
  perform set_config('audit.reason', p_reason, true);
  update public.reservation_commission set
    amount      = coalesce((p_patch->>'amount')::numeric, amount),
    description = coalesce(p_patch->>'description', description),
    source      = coalesce(p_patch->>'source', source),
    currency    = coalesce(p_patch->>'currency', currency),
    status      = coalesce(p_patch->>'status', status),
    note        = coalesce(p_patch->>'note', note)
  where id = p_id;
  if not found then raise exception 'Not found or not permitted.'; end if;
end $$;

create or replace function public.correct_reservation_segment(p_id uuid, p_patch jsonb, p_reason text) returns void
language plpgsql as $$
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'A correction reason is required after the tour has started.'; end if;
  perform set_config('audit.reason', p_reason, true);
  update public.reservation_segment set
    segment_sell = coalesce((p_patch->>'segment_sell')::numeric, segment_sell),
    currency     = coalesce(p_patch->>'currency', currency),
    label        = coalesce(p_patch->>'label', label),
    country      = coalesce(p_patch->>'country', country),
    note         = coalesce(p_patch->>'note', note)
  where id = p_id;
  if not found then raise exception 'Not found or not permitted.'; end if;
end $$;

revoke all on function public.correct_reservation_cost(uuid, jsonb, text) from public;
revoke all on function public.correct_reservation_commission(uuid, jsonb, text) from public;
revoke all on function public.correct_reservation_segment(uuid, jsonb, text) from public;
grant execute on function public.correct_reservation_cost(uuid, jsonb, text) to authenticated;
grant execute on function public.correct_reservation_commission(uuid, jsonb, text) to authenticated;
grant execute on function public.correct_reservation_segment(uuid, jsonb, text) to authenticated;
