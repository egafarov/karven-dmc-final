-- 0040: pin search_path on the new SECURITY INVOKER RPCs (security-advisor WARN
-- function_search_path_mutable). They already fully-qualify public.* objects, so this is hardening,
-- not a behaviour change. (invoice_counter's "RLS enabled, no policy" advisory is intentional —
-- the table is deny-all to clients and only the SECURITY DEFINER numbering function touches it.)
alter function public.cancel_invoice(uuid, text)                       set search_path to 'public';
alter function public.correct_reservation_cost(uuid, jsonb, text)      set search_path to 'public';
alter function public.correct_reservation_commission(uuid, jsonb, text) set search_path to 'public';
alter function public.correct_reservation_segment(uuid, jsonb, text)   set search_path to 'public';
