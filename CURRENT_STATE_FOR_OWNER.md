# Karven DMC Software — Current State (for the owner)

*Plain-language summary · 2 July 2026 (end of the P0 implementation phase)*

## Where we are
**All four P0 alpha-blockers are done, verified and committed** on branch `p0-implementation`:

- ✅ **P0-4 Users** — the `/users` screen works on staging (team list, create-user form, role/office dropdowns).
- ✅ **P0-3 Reports CSV export** — Export CSV + By-office CSV on `/reports`; Regular/Supervisor exports never contain profit/cost/margin/AP columns; totals match the screen exactly. *(commit `1340c96`)*
- ✅ **P0-2 Reservation Card header** — an operational summary header (dates, route, PAX+FOC, offices, source-quote link, editable flights, service-confirmation count, payment/invoice status, archive countdown, blackout/release/attention warnings) now sits at the top of every reservation card. Nothing below it changed. *(commit `2da42f0`)*
- ✅ **P0-1 Quotation hotel options** — each stay can offer a lead hotel + up to 2 alternates ("+ option", "make lead", per-stay "or similar" toggle); the Sales Itinerary prints "Hotel A / Hotel B / Hotel C or similar"; converting asks you to confirm the hotel; **the lead hotel still drives the price — the verified pricing engine was not touched**. *(commit `f37f3ae`)*

## What is safe
- **331 tests green, build green, lint green (0 errors).** Final integrated smoke across all modules passed.
- **Production untouched. No migrations. No schema changes. No new dependencies. No secrets committed.** All P0 data uses the existing snapshot storage.
- Old quotations, templates and reservations behave exactly as before (back-compat verified).
- Full detail: `P0_FINAL_WRAPUP_REPORT.md` + the four per-item verification reports.

## What remains for P1
- P0-derived polish: duplicate-alternate warning, blank alternate default, per-option pricing, true Excel export (needs your dependency approval), etc. — full list in `P1_BACKLOG_FROM_P0.md`.
- The bigger P1 items from the audit (Settings production gaps, Users permission matrix, quote header fields, report catalogue…) are still in `PHASE_4_FIX_BACKLOG_DRAFT.md`.

## Can alpha testing continue?
**Yes.** The operational core plus all four P0 fixes are live on staging. Test users: your admin + `test-regular-audit@karven.local` (Regular/AZ). Useful fixtures: `AUDIT-VISUAL-001` (reservation with header/warnings) and `AUDIT-P01 Hotel Options Test` (options quote → reservation `R-260702-ADF0`).

## What you should do next
1. Skim `P0_FINAL_WRAPUP_REPORT.md` and the screenshots.
2. Decide whether the wrap-up/verification markdown docs should be committed to the repo (they are currently untracked working files).
3. When ready, approve the **P1 planning round** — planning only, one item per batch, same safety rules (no production, no migrations without approval, stop after each batch).
