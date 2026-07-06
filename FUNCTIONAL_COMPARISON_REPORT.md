# FUNCTIONAL_COMPARISON_REPORT — Phase 5

**Audit:** Prototype-to-Production Verification (READ-ONLY)
**Generated:** 1 July 2026
**Evidence basis:** code inspection (routes, server actions, lib, components) + prototype source structure (Phase 1). Grep evidence cited inline. Live-behaviour (click) testing pending owner login; where behaviour can only be confirmed by clicking, it is marked *needs live check*.

Gap severity: **CRITICAL** (blocks "ported") · **HIGH** (important business function missing) · **MEDIUM** (useful, non-blocking for alpha) · **LOW** (cosmetic/minor) · **DEF** (owner-approved deferral).

---

## A. Modules NOT built (whole-module gaps)

### P08 Guide_Chart → **CRITICAL/HIGH** (module absent)
Prototype = visual guide planner with drag-assign + double-booking detection. App has **no `/guide-chart` route, no `lib`, no table**. Not ported. (Owner backlog #20 — approved to build, not deferred.)

### P33 Work_Queue → **HIGH** (module absent)
Prototype = daily cross-module attention list (deadlines/payments/ops/CRM) with Snooze/Done. App has **no `/work-queue` route, no lib**. Some signals surface on dashboard/cockpit but not the aggregated queue. (Backlog #21.)

---

## B. Modules PARTIALLY ported (functional gaps)

### P01 Activity_Log → **MEDIUM**
Prototype = system-wide audit-trail screen (When/User/Module/Action/Entity/before→after). App has the `audit_log` table (mig 0036) and a **per-reservation** "Activity" tab (`NotesActivity`), but **no system-wide Activity Log screen/route**. (Backlog #29.)

### P03 Blackout_Calendar → **MEDIUM**
Prototype = interactive date-range **Check** tool + full CRUD calendar + editable Sales-Itinerary remark. App has `lib/blackout.ts`, `settings/blackoutActions.ts`, and auto-warnings rendered in Sales Itinerary / Final Itinerary / reservation. **Missing: the standalone interactive checker screen.** (Backlog #22.)

### P04 Cost_Sheet → **MEDIUM**
Prototype = standalone Expected-vs-Actual reconciliation with reason codes + cash settlement. App has `lib/reservation/costsheet.ts`(+test) and reconciliation UI **inside the reservation card**; **no standalone Cost Sheet screen**.

### P07 Finance → **HIGH**
Prototype = consolidated co-work Finance screen (partner billing, inter-office settlement, supplier payments, penalties, free-room retained margin, P/L in USD). App has the pieces (`lib/finance/visibility`, `lib/reservation/pl`, `segments`, payments, penalties, commissions) but **no consolidated Finance dashboard screen**. (Backlog #23.)

### P18 Partners_CRM → **MEDIUM/HIGH**
Prototype buttons: **+ Follow-up, + Contact, commission rules (+rule), Move to another firm**, quotation history, brands, payment terms. App `/partners` + `/partners/[id]` has directory, terms, history (grep shows `commission` present once) but **follow-ups, meetings/reminders, activity log, and the destination×segment commission matrix are not implemented**. (Backlog #26.)

### P23 Reports → **HIGH**
Prototype = full management/operational report catalogue + CSV/Excel. App `/reports` (grep evidence) has **profit / P&L, commission, receivable, CSV export**. **Missing vs prototype:** payables ageing buckets, sales-by-market, room-nights, production, cancellations, variance — i.e. most of the ~12-report catalogue. (Backlog #25.)

### P28 Settings → **MEDIUM**
Prototype sections: **Brands, FX/currency editor, Numbering schemes, Defaults (child policy / markup ladder), Document rules**. App `/settings` (grep) shows **only Brands** (+ blackout mgmt). **Missing: FX editor, numbering schemes, default markup/child-policy configuration.** (Backlog #27.)

### P31 Users → **MEDIUM**
Prototype: user accounts + **permission matrix (Capability × Admin/Master/Finance/Supervisor/Regular)** + multi-office membership. App `/users` (grep) manages accounts/roles/offices but shows **no permission-matrix display and no multi-office membership UI**. (Backlog #28.)

---

## C. Ported modules — functional parity checks & smaller gaps

### P12 Invoice → **MEDIUM** (export parity)
Prototype exports **PDF + Word + Excel** and has editable lines + Save + Add line. App `/invoices/[id]` — grep found **no `WordExportButton`/Excel/`PrintButton`** in the page. **Finding:** Word and Excel export appear **absent**; PDF/print mechanism and line-editing need a live check. *(Flag to confirm; if only browser-print exists, Word/Excel are gaps.)*

### P27 Rooming_List → **LOW/MEDIUM** (export parity)
Prototype exports **PDF + Word + Excel**. App has **PrintButton (PDF) + WordExport**, **no Excel** (grep confirms). Passport/nationality columns present (improvement). **Gap: Excel export missing.**

### P24 Reservation_Card → **MEDIUM**
Prototype tabs: Services & confirmations, Passengers & rooming, Optionals, Finance/P&L, Documents, **Notes & audit**, plus **Import Excel** (pax) and **Release whole group**. App `ReservationDetailClient` (grep) shows finance, notes, audit, optionals, rooming, documents. **Gaps:** the **"Import Excel"** passenger-import button was **not found**; "Services & confirmations" per-segment confirmation UI is limited (see P25). *Needs live check for tab completeness.*

### P25 Reservations (cockpit) → **DEF + needs live check**
App cockpit adds KPIs/attention/payment/docs (improvements). **Prototype "Confirmations (per segment)" dot column is deferred** — supplier confirmations are explicitly future scope (owner-aware). Classify **DEF (owner-approved deferral)**; re-confirm owner still accepts.

### P06 Final_Itinerary / P09 Guide_Sheet / P32 Voucher → **LOW** (confirm exports)
App adds museum-check / call-ahead / stamp + **WordExport + PrintButton (PDF)**. Prototype asks PDF + Word — **met** (PDF via print). Marked improvements; confirm print layout in the visual pass.

### Catalogues (P05, P10, P11, P14, P16, P17, P26, P30) → parity expected
Routes + server actions + tables + tests all present (Phase 2/3). No functional gaps identified from code; **confirm form fields/columns in the visual pass** (e.g. hotel rate model, restaurant call-ahead flag, transport routes/km, landmark working-days, guide rates, optional cost lines + commissions).

### Planning (P13 Constructor, P19 Pricing, P20 Templates, P21 Pipeline, P22 Quotation, P29 Library) → parity + improvements
All present with tests. Improvements (versions, pipeline KPIs, day programme, tour library) are owner-directed. **Confirm live**: Constructor drag-timeline, Pipeline KPIs/win-rate, Tour Library multi-filter.

---

## D. Functional gap register (summary)

| Severity | Items |
|---|---|
| **CRITICAL** | (none that block the *existing* ported set; the two absent whole modules are tracked as HIGH below) |
| **HIGH** | Guide Chart absent (P08); Work Queue absent (P33); Finance consolidated screen absent (P07); Reports catalogue mostly missing (P23); Partners CRM follow-ups/commission-matrix (P18) |
| **MEDIUM** | Activity Log screen (P01); Blackout checker screen (P03); Cost Sheet screen (P04); Settings FX/numbering/defaults (P28); Users permission-matrix + multi-office (P31); Invoice Word/Excel export (P12); Reservation card "Import Excel" (P24) |
| **LOW** | Rooming Excel export (P27); document print-layout confirmations (P06/P09/P32) |
| **DEF (owner-approved)** | Reservations per-segment confirmation dots (P25); Guide-sheet per-guide selector (P09); Rooming per-hotel selector (P27) — all pending supplier-confirmation / assignment data that is future scope |

> These findings **independently corroborate the porting backlog's open items** (#20–#29) — the tracker is not hiding completed-but-missing work; the open items are genuinely the gaps. Full confirmation of the "ported" set requires the Phase 4 visual pass (owner login).
