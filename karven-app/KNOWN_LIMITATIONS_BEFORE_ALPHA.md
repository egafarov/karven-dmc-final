# Karven — Known Limitations Before Alpha

> **HISTORICAL NOTE (added 2026-07-04, X3.2)** — This document reflects an earlier planning state (pre-P1). Several listed gaps are now built (P1-A settings, B1 users, B2 RLS hardening, D1 reports/exports). For the current canonical plan/status, see `P1_MASTER_PLAN.md`, `P1_X1_HYPER_AUDIT_POST_D1_REPORT.md`, `P1_X2_PRODUCTION_MIGRATION_PACK_0052_0058_PLAN.md`, and `P1_E0_NEXT_STAGE_E_DISCOVERY_AND_PLAN.md`.

These are **known and accepted** for the alpha. They are by design or intentionally deferred — **do not
log them as bugs** unless the behaviour is **worse than described here** (e.g. it errors, loses data,
or contradicts the expected result). If in doubt, note it in the Issues Log as **NEEDS REVIEW** rather
than FAIL.

## Documents & output
- **PDF = browser print.** All six documents (Sales Itinerary, Final Itinerary, Invoice, Voucher,
  Rooming List, Guide Operation Sheet) are produced via the browser's **Print → Save as PDF**, not a
  server-generated PDF. _Report only if a document is wrong, missing data, or won't print._
- **Final Itinerary detail fields** (flights, menus, emergency contacts) are **free-text**, not yet
  structured fields. Free-text entry working = expected.
- **No per-museum opening-day validation** yet (no museum catalogue). Not a bug if absent.

## Data entry
- **No bulk CSV/Excel import.** Hotels, rates, partners, etc. are entered **manually** for alpha.
- The staging database already contains **demo data** (offices AZ/GE/AM, a few demo hotels). That is
  expected — you can ignore or reuse it.

## Pricing & finance scope
- **No VAT / tax accounting.** Finance is **operational only** (client payments, supplier payments,
  balances, penalties, commissions, P&L). Absence of tax/VAT is expected.
- **Management P&L and all reports are in USD.** Supplier costs can be multi-currency, but profit is
  shown in USD at the quotation's FX snapshot. Expected.
- **Transport is priced manually** (no automatic per-kilometre calculation). Expected.
- **FOC "received vs granted"** is not tracked separately yet. Expected.
- **Multi-country "from costs" engine mode assumes USD;** for an EUR sale, enter the selling price
  manually. Not a bug.

## Corrections, audit & locks (new this cycle — expected behaviour)
- **Post-start correction reason is asked ONCE per session and reused.** After a tour starts, the first
  financial correction prompts for a reason; the same reason is reused for further edits in that browser
  session (so you aren't prompted repeatedly). This is intentional. Every change is still individually
  recorded in the audit log with actor, time and before/after.
- **Archived reservations are hard-locked.** You **cannot** edit existing cost/commission/segment/
  invoice rows on an archived reservation — that is the intended behaviour. Corrections are made by
  **adding a new adjustment entry with a reason**. A blocked edit here is a PASS, not a bug.
- **Payments are corrected by VOID + re-enter**, not by editing. A voided payment stays visible
  (struck-through). This is the intended "safe correction" path.
- **Invoice numbering is a continuous per-tenant sequence** (INV-00001, INV-00002, …); it does not reset
  per year in alpha. Expected.

## Roles & visibility (expected, confirmed by RLS Part B)
- **Regular and Supervisor CAN see supplier cost amounts for their own office** (they need them to
  operate) but **cannot see profit / margin / P&L**, and cannot see other offices or other tenants.
  Seeing cost lines but no profit is the **expected** rule — not a leak.

## Operational / environment
- **Auto-archive runs daily at 02:00 UTC** (14 days after tour end). To test archiving immediately, an
  admin sets the reservation status to **Archived** manually. Expected.
- **The Users admin screen needs the service-role key**, which is **not set** for the owner test. So
  creating new users in-app won't work during this test — use the **existing staging logins**. Expected.
- **Leaked-password protection and "disable signup"** are production dashboard settings, not applied to
  staging. Not relevant to the smoke test.

## Deferred (future milestones — not in scope for alpha)
Email integration, AI name-list reader, supplier portals, automated supplier confirmations, full tax
accounting, per-km transport pricing, and server-side PDF generation. Their **absence** is expected.

## Tooling advisories (non-blocking)
- One moderate `postcss` advisory inside Next's toolchain (waiting on a Next patch). Does not affect the
  running app.
