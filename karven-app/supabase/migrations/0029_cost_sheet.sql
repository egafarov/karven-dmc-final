-- 0029: cost-sheet reconciliation. Each cost line gains an EXPECTED amount (from the sold calc)
-- alongside the ACTUAL amount; variance = actual − expected, explained by a reason code.
alter table public.reservation_cost add column if not exists expected_amount numeric(14,2) not null default 0;
alter table public.reservation_cost add column if not exists variance_reason text;

-- existing lines: treat the current amount as both expected and actual (zero variance) until reconciled
update public.reservation_cost set expected_amount = amount where expected_amount = 0 and amount <> 0;
