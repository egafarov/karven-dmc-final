-- 0007 harden: handle_new_user() is a trigger function only; it must NOT be callable
-- via the REST RPC API. Triggers run as the function owner regardless of role EXECUTE
-- grants, so revoking EXECUTE is safe and clears the security advisor WARN.
revoke execute on function public.handle_new_user() from anon, authenticated, public;
