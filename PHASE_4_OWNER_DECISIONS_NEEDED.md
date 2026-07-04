# PHASE 4 — Owner Decisions Needed (before the implementation phase)

**Date:** 1 July 2026 · READ-ONLY audit. These are the decisions **only you can make** before any fixing starts. Nothing here is implemented. Each has a recommendation, but the call is yours.

---

### D1. Which gaps are true **alpha blockers** vs backlog?
The operational core (quote → reservation → documents → finance → reports) is functional and math-verified. My proposed split (confirm or adjust):
- **Likely alpha blockers (fix before wider testing):** Quotation **1–3 hotel options / "or similar"**; Reservation Card **operational summary header**; Reports **CSV/Excel export**; Users **staging `SUPABASE_SERVICE_ROLE_KEY`** so user management works.
- **Test-in-alpha, fix soon after:** flow-stage pills, Sales-Itinerary builder button, passenger Excel import, Final-Itinerary structured sections, Guide-Sheet guide-only blocks, Reports catalogue, Settings FX/numbering/markup/rules, Users permission matrix + multi-office.
> **Decision:** confirm the blocker list, or move items between the two tiers.

### D2. Does **Guide Chart** stay a future module?
It is **NOT PORTED** (no route/lib/component). Recommendation: **yes, keep future** (backlog #20) — not an alpha blocker.
> **Decision:** future ✔ / pull earlier?

### D3. Does **Work Queue** stay embedded for alpha?
Signals exist on dashboard + cockpit + card; there is no central queue. Recommendation: **keep embedded for alpha**; build the central Work Queue after the Partners CRM-v2 work (its CRM task types depend on it).
> **Decision:** embedded-for-alpha ✔ / prioritise the central screen?

### D4. Does **Finance** remain embedded for alpha?
All finance functions exist across the reservation card + invoice + reports; there is no consolidated finance dashboard. Recommendation: **embedded is acceptable for alpha IF the numbers are correct** (they reconcile in the fixture); schedule the consolidated dashboard as P1/P2.
> **Decision:** embedded-for-alpha ✔ / build consolidated dashboard before alpha?

### D5. Does **Cost Sheet** remain embedded for alpha?
Reconciliation (expected/actual/variance/reason + guide cash) lives in the reservation card; no standalone screen. Recommendation: **embedded is acceptable for alpha**; standalone screen is P2.
> **Decision:** embedded-for-alpha ✔ / standalone sooner?

### D6. Is the **Reports catalogue** needed **before or after** alpha?
Today = one P&L/AR/AP page (no AR/AP ageing, sales-by-market, room-nights, production, cancellations, variance) and **no CSV/Excel export**. Recommendation: **CSV/Excel export before alpha** (operators will want to export); **the rest of the catalogue after alpha**.
> **Decision:** export-before-alpha + catalogue-after ✔ / different split?

### D7. Do the **Settings gaps** block alpha?
Missing: FX editor, numbering schemes, default markup ladder, child-policy defaults, document rules, per-brand stamp flag. Recommendation: **do not block alpha** (FX + markup are entered per-quotation today; numbering is auto), but schedule as P1 for production readiness.
> **Decision:** don't block alpha ✔ / which of these must land first?

### D8. Do **Users multi-office + permission matrix** block alpha?
RLS is enforced server-side; the screen just doesn't display the matrix or multi-office membership, and needs the service-role key on staging. Recommendation: **not an alpha blocker for data safety**, but **set the staging service-role key now** so user management is testable; permission-matrix + multi-office UI = P1.
> **Decision:** set service-role key now ✔ / treat matrix+multi-office as blocker or backlog?

---

**After you answer D1–D8**, I can turn `PHASE_4_FIX_BACKLOG_DRAFT.md` into a sequenced implementation plan — but only once you explicitly move the project out of READ-ONLY audit mode.
