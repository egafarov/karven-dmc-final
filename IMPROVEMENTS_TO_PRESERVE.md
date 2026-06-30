# Karven — Improvements to PRESERVE during the port
_2026-06-30 · compiled by 3 review agents reading the live `karven-app`. These are things the PRODUCTION app does **better than / beyond** the HTML prototypes. When porting the missing modules, **do not break or regress any of these.** File paths are under `karven-app/`._

> Rule of thumb: many protections are **double-enforced** (DB trigger/constraint + app action). Both layers are intentional. Porting one without the other weakens it.

## 1. Pricing & quotation engine (the crown jewels — tested)
- **Pure rules-brain, tests-first.** All pricing math is DOM/DB-free pure functions with co-located `.test.ts` regression suites encoding real cases (MOTUL F1, WG 3-country). `src/lib/pricing/engine.ts`, `multi.ts`, `src/lib/rates/resolve.ts`, `src/lib/quote/build.ts`, `status.ts`, `snapshot.ts`. **Port the tests with the logic.**
- **Locked formulas:** Single Supplement = `single − DBL pp` (never configurable); DBL pp = `(single+suppl)/2`; triple **sold** at DBL pp but **cost** = DBL + extra bed (two different numbers).
- **Sale currency drives everything:** costs→sale ccy, markup added in sale ccy, profit in sale ccy; USD is management/P&L only. `sell()` USD uses **round2** (do NOT switch to ceil — breaks MOTUL reconciliation); sale price uses **ceilCents** (round up to cent, with `-1e-9` epsilon).
- **Markup precedence:** manual override > % > fixed $/pp > cost; warn when a tier has BOTH % and $/pp.
- **FOC/TL spread over PAYING pax** (not total); computed-default leader cost path.
- **Guards:** vehicle caps (sedan4/sprinter14/midi32/bus55) + capacity warning; pax≤0 divide-by-zero guard; currency-missing-from-FX warning; non-USD/EUR sale-ccy warning.
- **Multi-country combine:** each segment priced in its OWN cost ccy + OWN markup, summed in the single sale ccy; **missing pax tiers flagged (`missing[]`,`complete=false`) — never silently summed as 0** (the real Excel bug).
- **Rate resolution:** newest `created_at` wins (id tiebreaker + tie warning); **per-night** resolution; catalogue→manual→none fallback with warnings; mapping `single=sgl, suppl=dbl_twin−sgl, exb=exb`.
- **Stop-sale is a hard blocker:** convert-to-reservation is refused if any snapshot night is stop-sold.
- **Snapshot discipline:** quotations freeze the full calc as jsonb; reservation inherits it verbatim; tolerant `parseSnapshot` coerces/clamps every element (NaN firewall); **Recalculate = NEW version** (old kept), office/tenant **inherited from the source row, not the actor**.
- **Convert race** guarded by unique index `reservation_one_per_quotation` + conditional status update; cross-office partner-attach blocked.

## 2. Finance, invoice, payments
- **Invoice Cancel + Reissue (Option A):** sent-invoice immutable (server-side status check, not just UI); `cancel_invoice` RPC requires a reason → `audit_log.reason` + `invoice.cancel_reason`; cancelled kept in history; **per-tenant sequential number INV-00001** via BEFORE-INSERT trigger + deny-all `invoice_counter`; reissue creates a new invoice (one-per-reservation constraint dropped); office/tenant/currency inherited from the reservation+snapshot, not the actor. Cancellation deliberately NOT in `setInvoiceStatus` — must go through the reason RPC.
- **Void-not-delete payments:** `voidPayment` sets `voided=true`; excluded from all sums; invoice paid-status auto re-syncs both ways (paid↔sent).
- **USD management P&L + per-office AP:** `reservationPL` (profit = revenue − cost + commission), `apByOffice` (supplier payables per operating office; null office → lead office); cancelled costs / voided payments excluded; commission is income (+), not cost.
- **Auto-archive cron:** completed reservations auto-archive 14 days after end (private SECURITY DEFINER `archive_due_reservations`, pg_cron 02:00 UTC). This is what triggers the archived lock.

## 3. Audit, locks, corrections (safety — hard-won)
- **Append-only `audit_log` (migration 0036):** SECURITY DEFINER trigger on reservation/cost/commission/payment/invoice/segment/optional/guide_cash/profile records actor/time/table/row/action/before/after/reason. **Trigger-based — app cannot bypass.** No client write policy (append-only); SELECT = admin/master/finance only. Keep the `audit.reason` GUC read, the `- 'snapshot'` strip, and the no-op-update skip.
- **Archived financial lock (0037):** BEFORE UPDATE/DELETE trigger blocks edits to cost/commission/segment/invoice when the parent reservation is archived; INSERT (adjustment) allowed and requires a reason (`assertAdjustmentReason`). DB-level — no role/code path bypasses.
- **Post-start correction reason (0039):** edits after tour start route through SECURITY INVOKER RPCs (`correct_reservation_cost/_commission/_segment`) that set `audit.reason` + UPDATE in one transaction. Phase gate in `lib/reservation/phase.ts`: `PRIVILEGED = {master, admin, finance}`; Regular/Supervisor blocked post-start.

## 4. Security / RLS (tenant + office isolation — proven by RLS Part B)
- **No self-escalation:** `authenticated` can UPDATE only `profile.full_name` (column-level GRANT, migration 0011) — cannot change own role/office. Keep the grant approach (not a policy/check).
- **Office-scoped SELECT (0032)** + **WRITE (0033):** only Admin sees/writes all offices; Master/Finance own office + sub-offices (via `parent_office_id`); Supervisor/Regular own office only. Two helpers: `auth_can_see_office` (incl. finance) and `auth_can_manage_office` (master-only). **When porting any new financial/operational table, ADD it to these policy loops — a forgotten table = a leak.**
- **Segment lead-office visibility:** lead office (owner of parent reservation) keeps select/write on segments for settlement.
- **Service-role isolation:** ordinary actions use the cookie-bound caller JWT; only `createAdminClient` (service role) bypasses RLS and is `import "server-only"`, used only by the Users admin module.
- **Function search_path pinned** (0040) on the invoke/definer RPCs; `invoice_counter` "RLS on, no policy" deny-all is intentional.
- **Regression baseline:** `RLS_PART_B_RESULTS.md` — re-run the 2-tenant fixture after any RLS change.

## 5. Reservation card extras the prototype lacked
- **Cost-sheet reconciliation:** `expected_amount` (sold/calc) vs `amount` (actual) per line + by-supplier variance + "needs a reason" flag (`lib/reservation/costsheet.ts`). Keep `expected_amount` as a separate column.
- **Guide cash-float ledger** (`guidecash.ts`) — advance/collection (+), expense/return (−); kept **out of P&L**.
- **Co-work segments + settlement** (`segments.ts`) — exactly one lead (action + partial unique index); per-office costs/margins private; gated by `showProfit`.
- **Supplier AP by office** (`apByOffice`) — virtual office sees its own AP in a shared reservation.
- **Derived option-release deadline** from earliest confirmed hold (`holds.ts`); `recomputeOptionRelease` returns early when no holds (don't wipe a manual date); group threshold 10 rooms.
- **Optional-tour economics** (`optionals.ts`) — min-pax gate, guide/TL %, channel (on_site vs operator_sold) decides invoice placement not profit; net folds into P&L + reports.
- **Blackout overlap banner** (`lib/blackout.ts`) — shared by card + Final Itinerary + Sales Itinerary.
- **Per-reservation brand override** (override → partner default → tenant default; override doesn't change the partner default).
- **Profit/margin hidden from Supervisor/Regular** (`canSeeProfit`, server-computed) across card, optionals, settlement, AP, reports.
- **Idempotent auto-draft** of cost lines / holds / day plan from the frozen snapshot ("only if none yet").

## 6. Documents, dashboard, reports
- **White-label brand wiring** on every doc via `loadBrandForReservation` (override→partner→tenant). Never hard-code MICE&Travel. KARVEN stays the app-shell brand.
- **Sale currency on client docs** (Sales Itinerary + Invoice show USD/EUR sale price, not USD-only).
- **Rooming List hides the partner/agency name** (hotel-facing) — shows group ref; "(no name)" placeholders.
- **Voucher = one general voucher** for the whole tour (MVP decision — don't split per supplier).
- **Guide Operation Sheet** marked internal/not-for-client + roll-call.
- **Dashboard** ops KPIs + option-deadline & unpaid-invoice panels (derived, same rules as the card).
- **Reports** P&L/AR/AP by start date, **per-reservation snapshot FX** (not a global rate), co-work entity filter (office + sub-offices via `parent_office_id`, 3 modes), profit columns hidden from non-finance.

## 7. Cross-cutting
- **Server-side input validation** (`lib/validate.ts`: `nonNeg`, `clampPct`, `cap`, `saleCcy`, `oneOf`) on every write — keep server-side.
- **Server re-check on every write** (actions re-select the row) so tighter RLS SELECT also blocks cross-office edits.
- **Integrity CHECK constraints** (0035): non-negative money; single lead segment per reservation; `guide_cash` deliberately unconstrained (signed by `kind`).
- **FK covering indexes** (0034) — index new FK columns when porting.
- **`revalidatePath`** after mutations (detail + list where it affects dashboard alerts).

---
**Bottom line for porting:** the money/audit/security/pricing core is correct and tested — rebuild the missing *screens and catalogues* AROUND it, wiring into these libs and RLS patterns. Do not rewrite the pricing engine, the RLS helpers, the audit/lock triggers, or the snapshot discipline. Add new tables to the RLS policy loops and integrity checks. Re-run the test suite + RLS Part B after each module.
