# TEST_SCENARIOS.md
**Purpose:** realistic end-to-end test cases for real DMC office usage. Use them TWICE:
(1) now — to walk through the clickable **alpha demo** and sign off the flows; (2) later — as **acceptance tests** for the custom build (each must pass before a milestone is paid).
**Date:** 27 Jun 2026 · Alpha Stabilization PHASE 3 (no code changed).
**Status legend per scenario:** 🟢 demo shows it · 🟡 partially shown / across separate screens · 🔴 not demonstrable in current prototypes (build-only).
**Reminder:** prototypes don't persist (refresh resets). In the build, every step must SAVE and survive refresh.

---

## A. Sales & quotation
**S1 — Create a B2B partner.** 🟢 Partners_CRM
Steps: open Partners → + Partner → enter name, country, brand, payment terms, owner office, contacts (role/channel), credit limit → Save.
Expected: partner appears in list, scoped to its owner office; activity log records "Partner created".
Build-check: persists; office/role scoping enforced server-side; partner soft-deletable (never hard-deleted).

**S2 — Create a custom quotation for this partner.** 🟢 Quotation_Screen + Pricing_Engine_v4
Steps: new quotation → pick partner → set dates/pax → add service lines (hotels/meals/transport/guide/landmarks) → pricing engine computes per-pax tiers.
Expected: quote saved under partner history as status **Draft**; partner default brand applied (overridable).
Build-check: pricing comes from the ONE central engine; snapshot stored.

**S3 — Build a Sales Itinerary with the drag-and-drop constructor.** 🟢 Itinerary_Constructor → 🟢 Sales output
Steps: drag day blocks (hotel/meal/visit/transfer/free) into day-by-day order; country→city cascading filters; generate Sales Itinerary ("or similar" hotels, includes/excludes, validity).
Expected: manual ordering respected (Auto-Arrange-Day is V2).

**S4 — Save it as a reusable Program Template.** 🟢 Program_Templates
Expected: template stores itinerary structure + service logic + last pricing snapshot.

**S5 — Reuse the template for another partner.** 🟡 Program_Templates + new quote
Steps: open template → "use for partner" → pick a different partner/brand → produces a new quotation.
Build-check: template reuse keeps its own history; partner brand swaps correctly.

**S6 — Recalculate old program for new dates.** 🟢 Program_Templates (Recalculate)
Steps: open template → Recalculate → enter new dates → uses CURRENT rates → creates a NEW version, keeps the old snapshot.
Expected: warn if rates missing/expired; old version preserved (never overwritten).

**S7 — Flexible pax ranges incl. 23+1 FOC.** 🟢 Pricing_Engine_v4
Expected: editable tiers + custom labels; FOC/TL cost spread over paying pax; capacity warning includes leaders.

**S8 — Two options for the same pax range (Sprinter & coach).** 🟡 Pricing_Engine_v4
Steps: add two tier rows at the same pax with different vehicle (Sprinter vs coach) → compare prices.
Build-check: make this a first-class "Option A / Option B" the partner can choose (UX to confirm).

## B. Reservation & operations
**S9 — Convert quotation → reservation; quote auto-marked Won.** 🟢 Quotation_Pipeline → Reservations
Expected: new reservation (status Option/Waiting); the source quotation status becomes **Won**; reservation code generated.

**S10 — Add passengers and assign to rooms.** 🟡 Reservation_Card (pax + rooming)
Expected: passengers can be **NO-NAME** (optional named data); rooming assigns pax→rooms; warn if rooming incomplete near departure.
Build-check: pax fields exist but NOT mandatory (per decision); rooming list reads from this.

**S11 — Assign hotels, restaurants, guides, transport, landmarks.** 🟢 Reservation_Card services + supplier modules
Expected: each service line gets a real supplier + cost + date; confirm only when supplier+cost+date present; Master/Admin only may edit a service cost/price.

**S12 — Supplier costs & sales prices in different currencies.** 🟢 Finance / Cost_Sheet
Expected: supplier cost in local currency; management P/L consolidates to USD via ONE dated FX snapshot.

## C. Documents
**S13 — Generate Final Itinerary.** 🟢 Final_Itinerary
Expected: real hotels/guides/transport/menus; unconfirmed items flagged [TBC]/[TBA]; museum closed-day check suggests another day.

**S14 — Generate editable Invoice.** 🟢 Invoice
Expected: default lines, editable before sending; "Caucasus Tour" masking only for MICE&Travel + Armenia + invoices; stamp/signature when brand requires; export PDF/Word/Excel.

**S15 — Generate one general Voucher.** 🟢 Voucher
Expected: one voucher for the whole tour; real route (no masking).

## D. Finance
**S16 — Register client partial payments.** 🟢 Finance
Expected: deposit + part + balance tracked; balance/overdue shown; within bank tolerance (5%/$50) → Full.

**S17 — Register supplier payments.** 🟢 Finance / Cost_Sheet
Expected: per-supplier, per-office; balances → AP; cash float per guide reconciled.

**S18 — Cancel a reservation; register supplier & partner penalties.** 🟢 Finance ⑤
Expected: supplier-side and partner-side penalties entered INDEPENDENTLY (supplier may be waived=0 while partner is charged); free-rooms received-vs-granted; reservation NOT deleted (full history kept); operational P/L = partner − supplier.

**S19 — Add restaurant/shop commission; check reservation P/L.** 🟢 Finance + Card
Expected: commission counts as reservation operational profit; the SAME net shows in Card, Finance, Reports (now reconciled = $9,390 on the demo group).

## E. Roles, lifecycle, edge cases
**S20 — Role permissions & private cost visibility.** 🟡 (prototype: "View as" dropdown)
Expected: Regular/Supervisor see NO profit/cost; office users see only their office's rows; child-office (Armenia) visible to Master/Finance/Admin; CRM only Admin/Master.
Build-check (CRITICAL): enforced SERVER-SIDE; private data never sent to unentitled clients (today it's only CSS-hidden — must change in build).

**S21 — Complete a reservation; auto-archive after 14 days.** 🔴 build-only
Expected: 14 days after tour end, status → Archived automatically (today it's a setting/label only — needs a scheduled job).

**S22 — Empty states, missing prices, expired rates, manual overrides.** 🟡
Expected: clear warnings for missing rate / **expired rate (newest-rate-wins shown)** / conflicting markup (% AND $) / missing supplier / missing cost / missing rooming / incomplete reservation; manual price override flagged when sell<cost; empty lists show a friendly empty state.

## F. Added scenarios (cover the later features)
**S23 — Group option holds & release deadline.** 🟢 Reservation_Card + Work_Queue
Expected: no-name room holds per hotel; reservation free-cancel deadline = nearest CONFIRMED hotel release date; reminder 4 days before; reduce/increase ≠ cancellation; below 10 rooms → group-rate warning.

**S24 — Stop-sale / allotment (MVP).** 🔴 build-only (decision: in MVP)
Expected: hotel allotment block with held vs sold vs released; stop-sale flag blocks new holds; ties to S23 release logic.

**S25 — Cost Sheet reconciliation (Expected vs Actual).** 🟢 Cost_Sheet
Expected: Expected (from sold calc) vs Actual (invoice/paid) per supplier; variance + reason codes (incl. Calc error); FX dual-rate (sale vs current) and sell currency (USD/EUR); cash float; feeds the variance report.

**S26 — Hotel rate auto-selection (newest-wins).** 🔴 build-only (decision)
Expected: when several rates match all parameters, the system auto-picks the NEWEST-created rate; group/individual auto + manual override.

**S27 — Refund / credit-note (recommended MVP).** 🔴 build-only
Expected: issue a partner refund / negative invoice / credit note that keeps full history and posts correctly to reservation P/L.
