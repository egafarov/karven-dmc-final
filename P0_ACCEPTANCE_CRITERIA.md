# P0 — Acceptance Criteria & Owner Smoke Tests

**Date:** 1 July 2026 · Pass/fail per P0 item + the exact steps the owner runs to sign off. An item is **done** only when every box is checked **and** the owner smoke-test passes. Evidence = a paired screenshot vs the item's prototype.

---

## P0-4 — Users: staging service-role config
**Pass/fail**
- [ ] `/users` (as Admin) no longer shows "Service role key not configured".
- [ ] The **"Create user"** form and **"Team (N)"** table render.
- [ ] Role dropdown lists Admin/Master/Supervisor/Regular/Finance; Office dropdown lists the tenant's offices.
- [ ] Changing a user's role or office **persists** after refresh.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is present **only** in `.env.local` (server-only), not `NEXT_PUBLIC`, not committed, not in any report/screenshot.
- [ ] `npm test` + `npm run build` green.

**Owner smoke test**
1. Open `/users` as Admin → confirm the team list appears.
2. Create a throwaway test user (e.g. `test-regular`), role Regular, office AZ → it appears in the list.
3. Change that user's office to GE → refresh → the change stuck.
4. Confirm the key is not visible anywhere in the UI or files you'd commit.

## P0-3 — Reports: CSV / Excel export
**Pass/fail**
- [ ] `/reports` shows **Export CSV** and **Export Excel** controls.
- [ ] Exported rows/columns **match the on-screen** management report for the same filters.
- [ ] The **Total** row in the file equals the on-screen total (Revenue/AR, and — finance roles only — Cost/Op.income/Profit/Margin/AP).
- [ ] As a **Regular/Supervisor** user, the export contains **no** Cost/Op.income/Profit/Margin/AP columns (same gating as the screen).
- [ ] Office + Entity + date filters are reflected in the export.
- [ ] Excel opens cleanly (currency-formatted); CSV opens cleanly (correct escaping).
- [ ] `npm test` (incl. a serializer test + a `canP=false` gating test) + `npm run build` green.

**Owner smoke test**
1. As Admin, set a date range + an office → **Export CSV** → open in Excel → figures + total match the screen.
2. **Export Excel** → same figures; the "By office/entity" sheet matches the on-screen breakdown.
3. Log in as a Regular test user → export → confirm **no profit/cost/margin/AP** columns.

## P0-2 — Reservation Card: operational summary header
**Pass/fail** (on `AUDIT-VISUAL-001`)
- [ ] A summary header appears **above** the P&L block showing: **dates, route, PAX (+FOC), offices, owner office, source quote (linked), arrival/departure flights, service-confirm count (e.g. 5/6), payment status, invoice status, archive countdown**.
- [ ] **Flights** are visible and editable (typed on the card, or carried from the quote).
- [ ] **Blackout** and **hold/release** warnings surface in the header when applicable (test with the blackout fixture + an `option`-status hold).
- [ ] **All existing blocks are intact** — P&L, cost lines, cost-sheet reconciliation, supplier AP/payments, commissions, guide cash, co-work segments, day plan, travelers, notes/activity — nothing removed or reordered destructively.
- [ ] Source-quote link opens the originating quotation.
- [ ] `npm test` (header-derivation unit tests) + `npm run build` green.

**Owner smoke test**
1. Open `AUDIT-VISUAL-001` → confirm every header field is correct (dates 08→11 Nov, PAX 8, owner office AZ, invoice sent, archive countdown, etc.).
2. Type arrival/departure flights → refresh → they persist.
3. Confirm the P&L (Profit 7,597.66 / 65.5%) and all finance blocks are unchanged below the header.
4. Set the reservation to `option` (or use a held fixture) → the release-deadline warning shows in the header; the blackout note shows.

## P0-1 — Quotation: 1–3 hotel options / "or similar"
**Pass/fail**
- [ ] The quote builder supports **up to 3 hotel options per stay** with a **"+ option"** control and a **lead** designation.
- [ ] A stay with only a lead option **prices identically** to today's single-hotel quote (regression guard — the verified engine is unchanged).
- [ ] The **Sales Itinerary** renders the option names + **"or similar"** (e.g. "Wyndham Baku / Hilton Baku / Marriott Baku — or similar").
- [ ] Pricing tiers (custom labels, margin, override, multi-currency) are **unchanged**; the lead option drives the price.
- [ ] **Convert to reservation** lets the operator **pick the confirmed hotel** from each stay's options; the chosen hotel appears on the **Final Itinerary** + as the supplier cost line.
- [ ] The saved quotation snapshot **retains all options** (history preserved); back-compatible (old single-hotel quotes still open).
- [ ] `npm test` (snapshot round-trip + lead-prices-quote + convert-picks-hotel) — **all 245+ existing tests stay green** — + `npm run build` green.

**Owner smoke test**
1. Build a quote; on one stay add 3 hotel options (lead + 2 alternatives) → live price equals the lead-only price.
2. Generate the Sales Itinerary → the accommodation row lists all three + "or similar".
3. Convert the quote to a reservation → pick the confirmed hotel for that stay → open the Final Itinerary → the picked hotel is shown.
4. Open an **old** single-hotel quotation → it still renders and prices correctly (no regression).

---

**Global gate:** no P0 item is accepted until its checklist passes, its paired-screenshot recheck vs the prototype passes, and the owner smoke test is signed off. Do not begin any P0 coding until the owner approves leaving READ-ONLY mode.
