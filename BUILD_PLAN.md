# BUILD_PLAN.md — Track 2 (production rebuild)
**Stack:** Next.js + TypeScript + Tailwind + Supabase (Postgres + Auth + RLS). **Repo:** this folder, branch `alpha-stabilization`. **Spec = the HTML prototypes.**
**Golden rules:** one shared data model · one central rules "brain" (pricing/markup/FX/status/permissions) · money as integer minor units · server-side role+office+tenant enforcement · RLS for tenant isolation · tests-FIRST for money logic · never deploy straight to prod · `tenant_id` from day 1.

## Milestones (each = a Git commit + acceptance tests from TEST_SCENARIOS.md)
- **M0 — Scaffold** (NOW): `karven-app/` = Next.js+TS+Tailwind skeleton + Supabase client wired + test setup (Vitest). Runs `npm run dev`. ✔ when the skeleton boots.
- **M1 — Data model & migrations:** core tables (tenant, office, user_role, partner, contact, quotation+version, reservation, segment, service_line, supplier, rate, payment, penalty, commission, brand, snapshot, audit_log) with `tenant_id` + RLS policies (Supabase migrations).
- **M2 — Rules brain (pure, unit-tested FIRST):** pricing engine (Single+Suppl+ExtraBed, FOC/TL, TRPL=DBL+EXB, children, markup ladder + conflict/expired warnings), FX (one dated snapshot, minor units), statuses, permissions. Port the prototype math; tests assert exact numbers from the prototype.
- **M3 — Auth & roles:** Supabase Auth; org = tenant→office; server-side role/office/tenant guards; audit log.
- **M4 — Suppliers + hotel rate engine (newest-rate-wins) + stop-sale/allotments.**
- **M5 — Quotation → templates → recalculate (snapshots preserved).**
- **M6 — Reservation → pax(optional)/rooming → operations → confirmations.**
- **M7 — Finance:** payments, penalties (supplier/partner independent), commissions, co-work settlement, Cost-Sheet reconciliation. (Refunds/credit-notes = V2.)
- **M8 — Documents** from snapshots (Sales/Final/Invoice/Voucher/Rooming/Guide/Cost-Sheet) + PDF/Word/Excel.
- **M9 — Reports (+date-range), Work Queue + scheduled jobs (auto-archive 14d, release reminder); staging UAT → prod.**
- **V2:** full white-label tooling, ROH/market rates, accounting (QuickBooks/Xero), email, AI name reader, auto-arrange-day, refunds/credit-notes.

## Workflow
Branch per milestone → tests pass → commit → (later) deploy to staging first. Each money change reviewed against the prototype + sample calcs.
