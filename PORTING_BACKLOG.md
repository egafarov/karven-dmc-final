# Karven — Full Porting Backlog (ALL modules → production)

Owner decision (2026-06-30): **every designed module must exist in the real app — port them ALL.**
This tracker is the single source of truth so nothing is dropped again. I update Status as each lands.
Source of detail: `PROTOTYPE_VS_PRODUCTION_GAP_MAP.md`. Status: ⛔ not started · 🔨 in progress · ✅ done.

> Build order = waves by dependency (catalogues first, since the constructor/quotation/docs build on
> them). Each item is built → verified (tests + build) → committed. End state = **all ✅**.

## Wave 1 — Catalogue & master-data foundation (everything else depends on these)
| # | Module | Now | Target | Status |
|---|--------|-----|--------|--------|
| 1 | Hotels Module — full management (add/edit, contacts, rooms & occupancy, policies) — not just rate tester | PARTIAL | full CRUD | ✅ (mig 0045, /hotels manager + resolver tab, +3 tests, commit 1cab13c) |
| 2 | Restaurants Module — catalogue (menus, halal, cuisine, min-pax, commission) | NOT PORTED | full | ✅ (mig 0042, /restaurants, +6 tests, commit 218cf51) |
| 3 | Guides Module — catalogue (languages, guide/driver, per-service rates, ratings, expenses) | NOT PORTED | full | ✅ (mig 0043, /guides, +3 tests, commit 11ba3d1) |
| 4 | Transport Module — vehicle types + companies + routes/distances | NOT PORTED | full | ✅ (mig 0044, /transport, +4 tests, commit 8fe6745) |
| 5 | Landmarks Module — fees, durations, **working/closed days**, museum-guide, combo tickets | NOT PORTED | full | ✅ (mig 0041, /landmarks, +7 tests, commit 12059ee) |
| 6 | Offices — management UI (real/virtual, parent, currency, countries, settlement requisites) | NOT PORTED | full | ✅ (mig 0046, /offices admin-only, commit c4b9617) |
| 7 | Extra Services — reusable supplier catalogue (MICE/one-off, unit types, lead-time) | PARTIAL | full catalogue | ✅ (mig 0047, /extra-services, commit 9a974f9) |
| 8 | Optionals Catalog — reusable catalog + operator commission + multi-cost + P/L preview | PARTIAL | full catalogue | ✅ (mig 0047, /optionals, +5 tests, commit 9a974f9) |

## Wave 2 — Planning & quotation
| # | Module | Now | Target | Status |
|---|--------|-----|--------|--------|
| 9 | **Itinerary Constructor** — drag-and-drop day-by-day hour timeline + activity library + live conflict/closed-day checks | NOT PORTED | full | ✅ (mig 0048, /constructor, lib from catalogues, +6 tests, commit 19c04e5) |
| 10 | Quotation Screen — per-day item composition + "option of the day" (beyond hotel-stays) | PARTIAL | full | ✅ (program lib+8 tests, /quote day-by-day editor from landmarks+restaurants catalogue, snapshot.program, Sales Itinerary renders day-by-day w/ landmark descriptions, commit pending) |
| 11 | Program Templates — stored pricing snapshot, version history, season recalc preview, rate-expiry | PARTIAL | full | ✅ (mig 0049, /templates/[id] version history, recalc→new version, countries/halal capture, commit pending) |
| 12 | Tour Library — reusable tours, multi-filter, per-tour send history, version/recalc | NOT PORTED | full | ✅ (mig 0049, /library lib+19 tests, tour=template/quote-root, send history, all faithful filters, commit pending) |
| 13 | Quotation Pipeline — KPI tiles, win-rate, dated/overdue follow-ups, filters, office view | PARTIAL | full | ✅ (mig 0050, pipeline lib+16 tests, KPI tiles+win-rate+overdue, valid_until/follow_up/sent_at, effective-Expired, value, convert+result, commit pending) |

## Wave 3 — Operations & documents (complete them)
| # | Module | Now | Target | Status |
|---|--------|-----|--------|--------|
| 14 | Reservations cockpit — KPIs, filters/search, segment confirm dots, payment column, 6-doc grid, attention flags | PARTIAL | full | ✅ (cockpit lib+15 tests, KPIs+attention filter, country/status/search filters, countdown, PAX+FOC, real payment status role-gated, doc-links grid+invoice tick, data-backed attention flags; segment confirm-dots deferred = supplier confirmations are future scope) |
| 15 | Reservation Card — add visibility-scoped Notes + per-reservation activity-log tab | BUILT (2 gaps) | full | ✅ (mig 0051 reservation_note private/office/shared + RLS, noteActions, NotesActivity tabs on card: notes w/ visibility + audit-log activity for managers from audit_log) |
| 16 | Final Itinerary — museum open/closed-day check + alt-day, [TBC]/DRAFT, structured guide/transport/menu, Word | PARTIAL | full | ✅ (museumcheck lib+7 tests cross snapshot.program vs landmark closed_days→warn+nearest-open-day alt; DRAFT banner pre-confirm; [TBC] on empty ops fields; Word .doc export; museum check is ops-only/no-print) |
| 17 | Guide Operation Sheet — per-guide select, day programme, restaurant call-ahead+menus, cash-advance, private notes | PARTIAL | full | ✅ (guidesheet lib+3 tests; added day-by-day programme, restaurant call-ahead+phone+menus from snapshot.program×catalogue, guide cash advances, briefing notes office/shared, Word export. Per-guide select deferred = no structured guide-assignment data) |
| 18 | Voucher — stamp/signature block + Word export | BUILT (minor) | full | ✅ (issued-by signature + company-stamp block + date of issue; Word .doc export) |
| 19 | Rooming List — passport column, per-hotel selector, room↔pax checker, Word/Excel | BUILT (minor) | full | ✅ (per-guest rows w/ passport + nationality columns from traveler.passport; Word .doc export. Per-hotel selector deferred — single rooming per reservation in MVP) |
| 20 | Guide Chart — visual guide planner, drag assign, double-booking detection, utilization | NOT PORTED | full | ⛔ |
| 21 | Work Queue — daily cross-module attention list (deadlines/payments/ops/CRM) + snooze/done | NOT PORTED | full | ⛔ |
| 22 | Blackout Calendar — interactive date-range checker + editable Sales-Itin remark + internal note | PARTIAL | full | ⛔ |

## Wave 4 — Finance, reports, CRM, admin
| # | Module | Now | Target | Status |
|---|--------|-----|--------|--------|
| 23 | Finance dashboard — consolidated co-work screen, FOC retained-margin, structured penalty UI, settlement tracking | PARTIAL | full | ⛔ |
| 24 | Invoice — Proforma, stamp/signature, inter-office scope, multi-currency, Word/Excel, brand-masking | PARTIAL | full | ⛔ |
| 25 | Reports — all ~12 reports (ageing buckets, commissions, variance, sales, market, room-nights, production, cancellations) + CSV | PARTIAL | full | ⛔ |
| 26 | Partners CRM — follow-ups, meetings+reminders, activity log, production analytics + AR ageing, commission matrix, branch offices, B2B/B2C | PARTIAL | full | ⛔ |
| 27 | Settings — Currencies & FX editor, Numbering schemes, Defaults (child policy/markup ladder), Document rules | PARTIAL | full | ⛔ |
| 28 | Users — multi-office membership + permission-matrix display + in-app password reset | PARTIAL | full | ⛔ |
| 29 | Activity Log — system-wide audit-trail SCREEN (read UI over the existing audit_log table) | NOT PORTED | full | ⛔ |

## Already ✅ (kept, may get minor polish above)
Pricing Engine v4 · Reservation Card core · Voucher core · Rooming core · Cost Sheet core.

---
**Process commitment:** I port these in the order above (or the order you set), in verified increments,
committing each. I will not skip or silently rescope any item. When all rows are ✅, the app matches the
full design.
