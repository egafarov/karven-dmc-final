-- 0082: SEC-02 — `anon` MUST NOT BE ABLE TO EXECUTE THE FOUR PRE-0065 WRITE RPCs.
--
-- WHAT IS WRONG. Four public RPCs still carry the closing pattern that predates 0065:
--     revoke all on function <sig> from public;
--     grant  execute on function <sig> to authenticated;
-- `from public` removes only the PUBLIC pseudo-role's ACL entry. It does not remove the separate,
-- EXPLICIT entry that Supabase's project-level
--     alter default privileges in schema public grant execute on functions to anon, authenticated,
--     service_role
-- writes for every function created in `public`. So `anon` — the role behind the publishable key
-- that any browser holds — kept EXECUTE on all four, and they stayed callable without a session at
-- POST /rest/v1/rpc/<name>. This is the same defect 0081 closed for get_itinerary_readview; these
-- are the remaining four, and after this file the pre-0065 pattern is gone from the project.
--
--   public.cancel_invoice(uuid, text)                          0038, writes public.invoice
--   public.correct_reservation_cost(uuid, jsonb, text)         0039, writes public.reservation_cost
--   public.correct_reservation_commission(uuid, jsonb, text)   0039, writes public.reservation_commission
--   public.correct_reservation_segment(uuid, jsonb, text)      0039, writes public.reservation_segment
--
-- WHY THESE ARE LOWER RISK THAN 0081 — and why that is a reason to be precise, not to skip them.
-- All four are SECURITY INVOKER: none of them declares `security definer`, so the UPDATE inside
-- runs as the CALLER and row-level security applies to it. RLS is enabled on all four target
-- tables (0013 invoice, 0015 reservation_cost, 0020 reservation_commission, 0031
-- reservation_segment) and is never disabled anywhere in the chain. Every policy resolves through
-- private.auth_tenant_id(), which is `select tenant_id from public.profile where id = auth.uid()`
-- and returns NULL for `anon`. So an anonymous caller matches no row, `update ... where id = p_id`
-- touches nothing, `if not found` fires, and the function raises its own refusal. No write is
-- reachable today, and the refusal text is a fixed sentence, so it is not an existence oracle
-- either. What remains — and what this file removes — is an unnecessary unauthenticated execution
-- surface on four functions whose entire purpose is to WRITE money rows. Hygiene, not an incident.
--
-- WHO STILL NEEDS THEM. Each has exactly one caller, all "use server" modules on the client from
-- actionContext(), which throws "Not signed in." when auth.getUser() yields no user:
--   src/app/invoices/actions.ts        -> cancel_invoice
--   src/app/reservations/costActions.ts -> correct_reservation_cost, correct_reservation_commission
--                                          (via saveContext(), a thin actionContext() wrapper)
--   src/app/reservations/segmentActions.ts -> correct_reservation_segment
-- That is the `authenticated` role, and its grant is RE-AFFIRMED below rather than merely left
-- alone. There is no route handler anywhere under src/app; the one edge entry point, src/proxy.ts,
-- builds a client on the publishable (anon) key per request but issues no RPC. `service_role` is
-- never named in this file: it keeps the default-privileges grant it already has.
--
-- SCOPE. Four exact signatures. No `all functions in schema`. No default-privileges change. The
-- function bodies, their output, and every invoice / cost / commission / segment behaviour are
-- untouched — this file contains no CREATE, no REPLACE, no DROP, no ALTER, and no DML. The
-- read-view public.get_itinerary_readview is named in this header only: 0081 already closed it,
-- and no statement below mentions or alters it.
--
-- ============================== ROLLBACK BLOCK ==============================
-- grant execute on function public.cancel_invoice(uuid, text) to anon;
-- grant execute on function public.correct_reservation_cost(uuid, jsonb, text) to anon;
-- grant execute on function public.correct_reservation_commission(uuid, jsonb, text) to anon;
-- grant execute on function public.correct_reservation_segment(uuid, jsonb, text) to anon;
-- Restores the pre-0082 state exactly. Nothing else in this file changes any object.
-- ============================================================================

begin;

revoke execute on function public.cancel_invoice(uuid, text) from anon;
revoke execute on function public.correct_reservation_cost(uuid, jsonb, text) from anon;
revoke execute on function public.correct_reservation_commission(uuid, jsonb, text) from anon;
revoke execute on function public.correct_reservation_segment(uuid, jsonb, text) from anon;

-- Re-affirmed, not assumed: every caller of these four runs as `authenticated`.
grant execute on function public.cancel_invoice(uuid, text) to authenticated;
grant execute on function public.correct_reservation_cost(uuid, jsonb, text) to authenticated;
grant execute on function public.correct_reservation_commission(uuid, jsonb, text) to authenticated;
grant execute on function public.correct_reservation_segment(uuid, jsonb, text) to authenticated;

commit;
