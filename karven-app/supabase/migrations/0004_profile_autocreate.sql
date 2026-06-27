-- 0004: auto-create a profile row when a new auth user signs up.
-- Single-tenant MVP: attach to the seeded MICE&Travel tenant. First user becomes admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, auth
as $$
declare v_count int;
begin
  select count(*) into v_count from public.profile;
  insert into public.profile (id, tenant_id, role, full_name)
  values (
    new.id,
    '00000000-0000-0000-0000-000000000001',
    case when v_count = 0 then 'admin' else 'regular' end,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1))
  );
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
