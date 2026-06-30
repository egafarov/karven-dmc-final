# Karven — Alpha Smoke-Test Checklist (owner, real data)
_For your personal alpha testing with a small controlled dataset. Tick each box; note anything that
looks wrong and send it back — fixes are on me. Do this in **staging first**, then production._

**Before you start**
- [ ] Sign in as your **admin** account.
- [ ] You have a small real dataset ready: 1–2 partners, 1–2 hotels with rates, one real group to model.
- [ ] Decide the **sale currency** (USD or EUR) for the test booking.

> Tip: the system records every sensitive change in an **audit log**, locks **sent invoices** and
> **archived** reservations, and asks for a **reason** on any change made after the tour start date.
> Several steps below exercise exactly those guardrails.

---

## A. Setup & catalogue
1. **Settings / brand** — set brand name, contacts, bank details, logo. _Expect:_ appears on documents.
   - [ ] Done and looks right on a printed doc later.
2. **Create partner** — add a real B2B partner (code, name, country, currency, commission, terms).
   - [ ] Partner saved; appears in the partners list and the quote partner-picker.
3. **Hotels & rates** — add a real hotel + a group rate (single / double-twin / extra bed, validity).
   - [ ] Rate saved; the rate-resolve tester returns it for in-range dates.

## B. Quotation → Sales Itinerary
4. **Create quotation** — build an offer for the partner: dates, pax tier(s), hotels, services.
   - [ ] Totals and per-person prices look correct for the pax tier.
5. **Program template (reuse)** — save the quotation as a template, then start a NEW quotation from it.
   - [ ] Template loads the structure/pricing into the new quote.
6. **Recalculate** — on the template/quote, recalculate with **new dates**; confirm a new version is
   created and the old one is kept.
   - [ ] New version saved; history shows the previous version.
7. **Sales Itinerary** — generate the commercial quotation document; Print / Save as PDF.
   - [ ] Hotels show as "or similar", includes/excludes, price table, validity, child policy present.

## C. Convert → operations
8. **Convert quotation to reservation** — confirm the offer.
   - [ ] Quotation status becomes **Won**; a reservation is created in **Option / Waiting**.
9. **Passenger list** — add a few travelers (some no-name placeholders are fine).
   - [ ] Travelers saved.
10. **Rooming** — assign room numbers / room types.
    - [ ] Rooming List document generates correctly.
11. **Suppliers & actual costs** — add cost lines (hotel, transport, guide, entrance…); set actual
    amounts and a variance reason where actual ≠ expected.
    - [ ] Cost lines saved; cost-sheet reconciliation shows expected vs actual + variance.
12. **Final Itinerary** — generate the day-by-day operational document (real hotels, guide, transport).
    - [ ] Document generates; details correct.

## D. Invoicing — incl. Cancel + Re-issue (new)
13. **Generate Invoice** — create the invoice from the reservation; edit lines while it is a **draft**.
    - [ ] Invoice number is **INV-00001** style (sequential); editing a draft works.
14. **Send the invoice** — mark it **Sent**.
    - [ ] After sending, the lines are **locked** (cannot be edited).
15. **Cancel + Re-issue** — on the sent invoice, click **Cancel…**; it should **require a reason**.
    Enter one. Then click **Re-issue invoice**.
    - [ ] Cancel is rejected if you leave the reason blank.
    - [ ] Cancelled invoice stays in history with the reason; a **new** invoice (next number,
      e.g. INV-00002) is created for the same reservation.

## E. Payments & finance
16. **Client partial payment** — record a partial client payment on the live invoice.
    - [ ] Balance updates; status moves toward paid as expected.
17. **Supplier payment** — record a supplier payment (against a supplier).
    - [ ] Supplier AP balance updates.
18. **Check AR / AP** — open the reservation finance panel.
    - [ ] Receivable (partner balance) and payable (supplier balances) look correct.
19. **Reservation P&L** — review profit/loss.
    - [ ] Revenue − costs (in USD) + commissions − penalties matches your expectation.
20. **Add commission** — add a restaurant/shop commission.
    - [ ] Appears in the reservation P&L and in commission reporting.

## F. Cancellations & penalties
21. **Cancel a test reservation with penalties** — on a separate test reservation, record a **supplier
    cancellation penalty** (cost, category penalty) and a **partner penalty** (commission source
    partner_penalty), then set the reservation to **Cancelled**.
    - [ ] Reservation is **kept** (not deleted); both penalties show in its P&L.

## G. Completion, archive & corrections (new guardrails)
22. **Complete & archive** — set a test reservation to **Completed**. (Auto-archive happens 14 days
    after the end date; to test the lock now, an admin can set it to **Archived**.)
    - [ ] Status changes as expected.
23. **Post-start correction needs a reason** — on an **in-operation/completed** reservation, edit a
    cost amount as Master/Finance.
    - [ ] You are **prompted for a reason**; the edit saves only with a reason.
24. **Archived adjustment** — on the **archived** reservation, try to edit an existing cost (should be
    **blocked**), then add a **new adjustment entry** with a reason (should be **allowed**).
    - [ ] Direct edit blocked with a clear message; adjustment entry accepted.

## H. Visibility & audit
25. **Audit log** — (admin) review the audit log after the above.
    - [ ] Your cost/price/invoice/payment/cancellation changes appear with actor, time, before/after,
      and the **reason** for corrections/cancellations.
26. **Regular / Supervisor visibility** — sign in as a Regular or Supervisor in one office.
    - [ ] They see only **their office**, and **no profit/P&L** figures.
27. **Finance / Master / Admin visibility** — sign in as each.
    - [ ] Finance/Master see their office **+ sub-offices**; Admin sees **all**; all three see P&L.
28. **Reports** — open Reports (P&L / AR / AP) for a date range; try the office/entity filter.
    - [ ] Numbers reconcile with the reservation-level figures; entity breakdown looks right.

---

### If anything is wrong
Note the step number + what you saw vs expected. Do not try to "fix" data around it — the point of
alpha is to find these. Send the list back and I'll correct the software, not just the record.

_Reference: RLS behaviour proven in `RLS_PART_B_RESULTS.md`; safety scope in `ALPHA_READINESS_REPORT.md`._
