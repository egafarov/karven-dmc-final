-- 0016: attribute supplier payments to a supplier (AP per supplier).
alter table public.payment add column if not exists supplier_id uuid references public.supplier(id);
create index if not exists payment_supplier_idx on public.payment (supplier_id);
