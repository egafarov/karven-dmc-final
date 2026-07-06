# BATCH 3C — Likely-missing operational planning modules · Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production. No fixtures created.
**HARD STOP after this batch. No Phase 6–11, no fixes.**

> Both modules were searched across routes, `lib/`, components, dashboard nav and the reservations cockpit before concluding.

---

## 1. Modules checked (2) · exact prototype filenames (PROTOTYPE_INVENTORY_VERIFIED.md)
| # | Prototype file | Standalone route | Verdict |
|---|---|---|---|
| Guide Chart (P08) | `DMC_Guide_Chart.html` | **none** (`/guide-chart` absent) | **NOT PORTED** |
| Work Queue (P33) | `DMC_Work_Queue.html` | **none** (`/work-queue` absent) | **EMBEDDED PARTIAL ONLY** |

## 2. App search performed
- **Routes:** `ls src/app` → no `guide-chart`, `work-queue`, `queue`, or `chart` route; neither appears in the dashboard's 19 nav cards.
- **grep (ts/tsx):** `guide.?chart | guide assignment | assign.*guide | unassigned guide | double.?book | guide availab | guide workload` → **0 hits** (only unrelated supplier/rooming "unassigned"). `work.?queue | snooze | task queue` → **0 hits**; `attention / needsAttention` → hits in `lib/reservation/cockpit.ts`, `app/reservations/ReservationsClient.tsx`, `app/dashboard/page.tsx`.
- **lib:** `lib/reservation/cockpit.ts` (`attentionFlags` / `needsAttention`) exists (Work-Queue signal engine). No guide-scheduling lib.
- **Components/nav:** dashboard has a "Needs attention" section; cockpit has an "Attention" column. No guide-chart component anywhere.

## 3. Screenshots created (`prototype_audit/screenshots/`)
Prototypes: `prototypes/DMC_Guide_Chart.png`, `prototypes/DMC_Work_Queue.png`.
App embeds (Work Queue): `app/dashboard_AUDIT.png` (Option-deadlines + Unpaid-invoices + KPIs), `app/reservations_cockpit_AUDIT.png` (Need-attention KPI + Attention column). Guide-Chart footprint: `app/guides_AUDIT.png` (Batch 2B — the guides *catalogue*, not a chart).

## 4. Guide Chart (P08) → NOT PORTED
**Prototype intended scope:** guide × day (1–30) allocation planner — per-office tabs (AZ/GE/AM/TR), month selector, **drag-assign** a "needs-a-guide" TBA chip onto a guide, drag-to-reassign, click-to-unassign; **conflict (double-booked) detection**; free/weekend/unavailable day shading; KPIs (Needs-a-guide, Guides-w/-conflicts, **Utilization %**, Guides count); per-guide booked/free counts; ties to reservations, the Guide Operation Sheet and Reservation-Card guide assignment; virtual-office (Armenia) handling.
**App reality:** **none of it.** No route, no lib, no component, no guide-availability/assignment/conflict/utilization logic.
- **Only related footprint (EMBEDDED MINIMAL):** the `/guides` **catalogue** (languages/rates/expenses — a different module, already MATCHES) and **guide names entered as free text** on `itinerary_day.guide` (Guide Sheet / Reservation Card) + `guide_cash.guide_name`. This is data entry, **not** a scheduling chart.
- **Classification:** **NOT PORTED** (the planner is entirely absent); the minimal footprint above is noted for completeness. Owner backlog #20.

## 5. Work Queue (P33) → EMBEDDED PARTIAL ONLY
**Prototype intended scope:** one **daily aggregated task queue** across reservations + finance + CRM — KPIs (Open/Overdue/Due-today/Next-7-days); **filter tabs** (Release deadlines / Payments / Operations / CRM follow-ups); **task cards** with icon + priority + due-date + **Open / Snooze / ✓ Done**; task types = client balance overdue, follow-up overdue, meeting reminder, group-hotel release deadline, follow-up due, supplier payment due, unconfirmed services before departure, final-itinerary-still-draft, contract expiring.
**App reality — signals embedded, no central queue:**
- **Dashboard** (`app/dashboard_AUDIT.png`): "Option deadlines" panel (release-deadline alerts) + "Unpaid invoices" panel (client balances) + KPIs (Open quotations, Active reservations, **AR outstanding**, Follow-ups due).
- **Reservations cockpit** (`app/reservations_cockpit_AUDIT.png`): "**Need attention**" KPI + per-reservation **Attention** flags (`attentionFlags`): departs-in-Nd, balance-due, no-invoice-raised, awaiting-confirmation, option-release overdue/due-soon; plus Departures<30d / Awaiting-confirmation / Balance-due KPIs.
- **Reservation card:** group-hold release-deadline banner + blackout warning + cost-sheet variance.
- **Classification:** **EMBEDDED PARTIAL ONLY** — several signals are surfaced, but there is **no central Work Queue screen**, no task objects (priority / due-date / status / assigned-to / owner), **no Snooze/Done actions**, and no module filter tabs. Owner backlog #21.

## 6. Missing function blocks (classified)
**Guide Chart (all missing → NOT PORTED):** guide×day calendar; drag-assign / reassign / unassign; **double-booked conflict** detection; guide availability & unavailable/weekend days; **utilization** + needs-a-guide TBA queue; per-office/language/guide-driver filtering; link to Guide Operation Sheet; export/print. → **missing visual/function blocks** (whole module).
**Work Queue (missing):** central aggregated queue screen; task objects with **priority / due-date / status**; **Snooze / Done**; module filter tabs (Release/Payments/Operations/CRM); task types not surfaced — **meetings/reminders**, **CRM follow-ups** (only a count KPI), **supplier-payment-due** as a task, **unconfirmed-services** (supplier-confirmation is future), **draft-itinerary [TBC]**, **contract-expiring**. → **missing function blocks**.

## 7. Different without approval
**None.** Guide Chart is a clean gap (not built); Work Queue differences are missing blocks / embedded-signal adaptations.

## 8. Standalone vs embedded vs not-ported (summary)
- **Guide Chart:** standalone ❌ · embedded ❌ (only unrelated catalogue + name text) · **NOT PORTED**.
- **Work Queue:** standalone ❌ · **embedded partial ✓** (dashboard + cockpit + card signals) · **EMBEDDED PARTIAL ONLY**.

## 9. Questions for the owner
1. **Guide Chart:** confirm it stays a **future build** (backlog #20) — a guide×day drag-assign planner with conflict detection + utilization — feeding the Guide Operation Sheet and reservation guide assignment?
2. **Work Queue:** build a **central Work Queue screen** (aggregating release deadlines + payments + operations + CRM follow-ups, with priority/due/status + Snooze/Done + filters), or keep the embedded dashboard/cockpit signals for alpha? Note the CRM-dependent task types (meetings, follow-ups, contract expiry) also depend on the Partners CRM-v2 work.

## 10. Notes
- Capture harness `prototype_audit/_capture/` (incl. `cookies.json`) remains **untracked, uncommitted, not in `.gitignore`** — flagged only; final cleanup at end of Phase 4. No token values in any report.
- With Batch 3C, **Phase 4 has visually covered all 33 prototypes** (the only remaining item is a paired prototype shot for the Dashboard/home shell, `DMC_App.html` — app side already captured).
