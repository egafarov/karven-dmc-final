-- 0050: quotation operational dates for the Pipeline.
-- valid_until  = offer validity → drives the effective "Expired" flag (display-only; not Won/Lost).
-- follow_up_date = next follow-up → drives the "overdue" highlight on active offers.
-- sent_at      = date the offer was first sent (stamped when status first becomes 'sent').
alter table public.quotation add column if not exists valid_until    date;
alter table public.quotation add column if not exists follow_up_date date;
alter table public.quotation add column if not exists sent_at        date;
