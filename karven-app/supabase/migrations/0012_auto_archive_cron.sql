-- 0012: auto-archive completed reservations 14 days after tour end (confirmed rule).
create extension if not exists pg_cron;

-- private (non-API) so the advisor stays clean; runs as definer to bypass RLS for the system job.
create or replace function private.archive_due_reservations()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.reservation
     set status = 'archived', updated_at = now()
   where status = 'completed'
     and end_date is not null
     and current_date >= end_date + interval '14 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function private.archive_due_reservations() from anon, authenticated, public;

-- (re)schedule daily at 02:00 UTC
do $$
begin
  if exists (select 1 from cron.job where jobname = 'archive-completed-reservations') then
    perform cron.unschedule('archive-completed-reservations');
  end if;
end $$;
select cron.schedule('archive-completed-reservations', '0 2 * * *', $$select private.archive_due_reservations();$$);
