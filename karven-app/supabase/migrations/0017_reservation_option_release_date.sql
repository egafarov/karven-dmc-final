-- 0017: option / waiting-confirmation release deadline on the reservation.
alter table public.reservation add column if not exists option_release_date date;
