-- 0081: SEC-01 — `anon` MUST NOT BE ABLE TO EXECUTE THE ITINERARY READ-VIEW RPC.
--
-- WHAT IS WRONG. 0059 created public.get_itinerary_readview(text, uuid) as SECURITY DEFINER and
-- closed it with the pattern 0038/0039 used at the time:
--     revoke all on function public.get_itinerary_readview(text, uuid) from public;
--     grant execute on function public.get_itinerary_readview(text, uuid) to authenticated;
-- `from public` removes only the PUBLIC pseudo-role's ACL entry. It does not remove the separate,
-- EXPLICIT entry that Supabase's project-level
--     alter default privileges in schema public grant execute on functions to anon, authenticated,
--     service_role
-- writes for every function created in `public`. So `anon` — the role behind the publishable key
-- that any browser holds — kept EXECUTE, and the function stayed callable without a session at
-- POST /rest/v1/rpc/get_itinerary_readview.
--
-- This is a known-shape defect in the project, already corrected everywhere else: every public RPC
-- added from 0065 onward spells the anon role out — 0065, 0069, 0073, 0074 and 0079 all use
-- `revoke all on function ... from public, anon`. 0059 predates that convention. THIS FILE
-- CORRECTS 0059 AND 0059 ONLY. 0038's cancel_invoice and 0039's three correct_reservation_* RPCs
-- carry the same older pattern; they are OUT OF SCOPE here and are reported separately rather than
-- swept up, because a blanket revoke is exactly what this slice was told not to do.
--
-- WHAT IS *NOT* WRONG — stated so this fix is not mistaken for a breach report. The body's first
-- gate is
--     if not found or (obj.tenant_id is distinct from private.auth_tenant_id()) then return null;
-- and private.auth_tenant_id() (0003) is `select tenant_id from public.profile where id =
-- auth.uid()`. For `anon`, auth.uid() is null, no profile row matches, and the helper returns NULL.
-- Both public.quotation.tenant_id and public.reservation.tenant_id are NOT NULL (0009), so
-- `<not null> is distinct from NULL` is true and the function fails closed: an anonymous caller
-- receives `null`, never itinerary data. What is removed here is the PRIVILEGE, not an active
-- leak — an unauthenticated, unmetered execution surface on a SECURITY DEFINER function whose
-- fail-closed behaviour is one future edit, or one nullable tenant column, away from disclosing
-- traveller itineraries.
--
-- WHO STILL NEEDS IT. Exactly one caller exists in the entire repository:
-- src/app/itinerary-contributions/actions.ts — `supabase.rpc("get_itinerary_readview", ...)` inside
-- a "use server" module, on the client returned by actionContext(), which throws "Not signed in."
-- when auth.getUser() yields no user. That caller is the `authenticated` role, and its grant is
-- RE-AFFIRMED below rather than merely left alone. There is no route handler anywhere under
-- src/app, and src/app/itinerary-contributions/ contains actions.ts and nothing else. The single
-- edge entry point is src/proxy.ts — Next.js 16's rename of `middleware` — and it is worth naming
-- precisely because it builds a Supabase client on the PUBLISHABLE (anon) key for every request,
-- which is the identity this file closes. It only refreshes the session and redirects anonymous
-- visitors away from /dashboard; it issues no RPC at all, and neither does the helper it delegates
-- to (src/lib/supabase/middleware.ts). So no unauthenticated page or endpoint depends on this
-- function. `service_role` keeps the default-privileges grant it already has: this file neither
-- adds nor removes it, and no application path uses the service role for this RPC.
--
-- SCOPE. One signature. No other function's privileges are touched. The function body, its output
-- shape, its access rules, and every itinerary/document behaviour are untouched — this file
-- contains no CREATE, no REPLACE, no DROP, no ALTER, and no DML of any kind.
--
-- ============================== ROLLBACK BLOCK ==============================
-- grant execute on function public.get_itinerary_readview(text, uuid) to anon;
-- Restores the pre-0081 state exactly. Nothing else in this file changes any object.
-- ============================================================================

begin;

revoke execute on function public.get_itinerary_readview(text, uuid) from anon;

-- Re-affirmed, not assumed: the sole caller runs as `authenticated`.
grant execute on function public.get_itinerary_readview(text, uuid) to authenticated;

commit;
