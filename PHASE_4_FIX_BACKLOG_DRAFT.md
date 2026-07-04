# PHASE 4 — Fix Backlog (DRAFT)

**Date:** 1 July 2026 · **DRAFT ONLY — nothing implemented; audit stays READ-ONLY.**
Derived from the Phase 4 visual audit evidence (batch summaries + `MODULE_TRACEABILITY_MATRIX.md` final table). Priorities are recommendations for the owner to confirm in `PHASE_4_OWNER_DECISIONS_NEEDED.md`. Tiers: **P0** alpha blockers · **P1** before wider pilot · **P2** after pilot · **P3** future.

> Ordering follows the owner's stated implementation priority (quotation → reservation/documents → reports → settings → users → finance → partners → work queue → cost sheet → activity log → blackout → guide chart → catalogue refinements).

---

## P0 — Alpha blockers (confirm in D1)
| Module | Gap | Why it matters | Dependency | Suggested test after fix |
|---|---|---|---|---|
| Quotation (P22) | **1–3 hotel options / "+option" / "or similar"** per stay | Core DMC sales workflow — partners expect alternative hotels in one offer | pricing engine (multi-option tiers already exist) | Build a quote with 3 hotel options; verify each prices independently and "or similar" flows to the Sales Itinerary |
| Reservation Card (P24) | **Operational summary header** (dates/route/PAX/offices/owner-office/source-quote/flights/**6·6 service-confirm**/payment/invoice/archive) | The "operational heart" needs at-a-glance status; today it opens on P&L | needs a flights field (new) | Open a populated reservation; confirm the header shows all fields incl. flights + service-confirm count |
| Reports (P23) | **CSV / Excel export** | Operators/finance export to spreadsheets daily | reports data layer (exists) | Export the P&L/AR/AP report; open in Excel; totals match the on-screen totals |
| Users (P31) | **Staging `SUPABASE_SERVICE_ROLE_KEY` not configured** (config, not code) | User management screen can't render/create users on staging | env config only | Set key server-only; confirm team list + create-user render; confirm role/office edits persist |

## P1 — Before wider pilot
| Module | Gap | Why it matters | Dependency | Suggested test after fix |
|---|---|---|---|---|
| Quotation (P22) | **"Generate Sales Itinerary" builder button** | Make the quote→document flow obvious | sales-itinerary route (exists) | From the builder, one click opens the Sales Itinerary for the saved quote |
| Quotation (P22) | **Operational header fields:** tour code, order type, in/out airports | DMC ops need these; pax tiers don't replace them | schema fields | Create a quote with tour code + order type + in/out; verify they persist and print |
| Reservation Card (P24) | **Flow-stage pills** (Partner→Quotation(Won)→Sales→Reservation→Final→Invoice) | Navigation/flow visibility across the booking lifecycle | existing routes | Click each pill; lands on the correct linked record |
| Reservation Card (P24) | **Passenger Excel import** | Fast name-list entry (AI reader is future; simple import stays in scope) | traveler table | Import an .xlsx name list; travelers appear with room/passport/nationality |
| Final Itinerary (P06) | **Structured sections:** confirmed-hotels table, restaurant & menu programme, transport info, guide info, flights block | Operational document completeness | itinerary_day / snapshot data | Populated reservation renders each block; DRAFT/[TBC] behave correctly |
| Guide Sheet (P09) | **Guide-only blocks:** cash-advance sign-off, other-guide contacts, guide/driver/vehicle header, print-on-sheet private notes | Guide operations completeness; private notes need a "print on guide sheet" note type | reservation_note type + guide data | Generate a guide sheet; sign-off + contacts + header present; a guide-only note prints, ordinary private note does not |
| Reports (P23) | **Report catalogue:** AR/AP ageing, commissions, cost-variance, payment-method, sales-&-conversion, market-stats, room-nights, production ×2, cancellations | Management reporting depth | reservation/finance data | Each report renders with correct filters; a sample figure traces to a reservation |
| Settings (P28) | **FX editor, numbering schemes, default markup ladder, child-policy defaults, document rules, per-brand stamp flag** | Production readiness; consistency across quotes/docs | tenant_settings schema | Set an FX rate + a numbering pattern + a default markup; confirm a new quote/invoice uses them |
| Users (P31) | **Permission matrix display + multi-office membership + active/inactive** | Ops clarity on who-can-do-what and which offices | profile/office schema (multi-office = new) | Assign a user to 2 offices; matrix shows role capabilities; deactivate hides access |
| Finance (P07) | **Consolidated finance dashboard** (per reservation and/or office/entity) | One clear finance view (billing + payments + settlement + penalties + FOC + P/L) | existing finance blocks | Open the dashboard for the fixture; totals reconcile with the reservation card + reports |

## P2 — After pilot
| Module | Gap | Why it matters | Dependency | Suggested test after fix |
|---|---|---|---|---|
| Partners CRM (P18) | **CRM v2:** follow-up/next-action, meetings/reminders, activity log, destination×segment commission matrix, move-to-firm, list Quotes/Conv% columns | Every request stays actionable; conversion visible | audit_log + partner schema | Add a follow-up + a commission rule; move a contact; list shows conversion % |
| Work Queue (P33) | **Central Work Queue screen** (KPIs, filters, task cards, priority/due/status, Snooze/Done) | One daily operational to-do across modules | cockpit signals + CRM tasks | Overdue balance, release deadline and a follow-up all appear as tasks; Snooze/Done work |
| Cost Sheet (P04) | **Standalone screen** + per-bus sub-sheets + category grouping + savings/still-owed/paid KPIs + currency toggle | Deeper reconciliation for multi-bus tours | reservation_cost + guide_cash | Open standalone sheet; sub-sheets sum to the group; currency toggle recomputes |
| Activity Log (P01) | **System-wide Activity Log UI** (user/module/action/office/severity filters + before→after) | Audit visibility beyond one reservation | audit_log (exists) | Filter by user + module; before→after shown; access limited by role |
| Blackout (P03) | **Standalone checker/calendar** + "Check tour dates" + Sales-Itinerary-remark column + upcoming/current filter | Proactive date checks at quote time | blackout table (exists) | Enter dates; checker flags an overlapping blackout; remark flows to the Sales Itinerary |
| Rooming/Invoice (P27/P12) | **Excel export** (+ Rooming Notes column) | Some partners require .xlsx | doc components | Export rooming/invoice to Excel; columns/values correct |

## P3 — Future
| Module | Gap | Why it matters | Dependency | Suggested test after fix |
|---|---|---|---|---|
| Guide Chart (P08) | **Full module** (guide×day planner, drag-assign, conflict detection, utilization, needs-a-guide queue, filters, links to Guide Sheet + reservation) | Guide scheduling at scale | guide catalogue + reservations | Drag a TBA group onto a guide; double-book flags; assignment flows to the Guide Sheet |
| Transport (P30) | **Auto km×rate pricing** | Faster transport costing | routes km (exists as reference) | A route + rate auto-computes a transport cost line |
| Finance (P07) | **VAT/ƏDV accounting** | Full tax accounting (post-MVP) | finance schema | VAT lines compute on invoices/reports |
| Constructor (P13) | **Dev-tools (Segment Explorer) render bug** | Developer convenience (works in production) | Next.js version | `/constructor` renders in `next dev` without the overlay |
| Catalogues (2B/2C) | **List refinements:** Hotels Code/Rooms/Market columns + Contract/Rates/Market filters; Optionals commissions column + Country filter; Restaurants "Typical meal types" management surface | Operator convenience | catalogue clients | Columns/filters appear and work; typical-meal placeholder → real restaurant/menu flow preserved |

---

**Notes**
- Every item above is backed by a screenshot + a batch summary reference; see `MODULE_TRACEABILITY_MATRIX.md` "FINAL VISUAL STATUS" for the per-prototype evidence.
- **Do not implement** any of this until the owner explicitly leaves READ-ONLY audit mode. Priorities are a draft for discussion, not a commitment.
