# Karven — Prototype → Production Gap Map
_2026-06-30 · verified by 4 parallel review agents reading every `DMC_*.html` prototype against the live `karven-app` source. Factual, no guesses. **You decide what to port — this is the full picture so the choice is yours, not mine.**_

## How to read this
- **BUILT** = exists in the real app with the core function (some have minor cosmetic gaps).
- **PARTIAL** = something exists, but notable designed features are missing.
- **NOT PORTED** = the prototype has no equivalent in the real app at all.
- **Size** = rough build effort to close the gap: **S** ≈ ≤1 day · **M** ≈ 2–4 days · **L** ≈ a week+.

## Summary
Of ~30 prototype modules: **5 fully BUILT**, **~15 PARTIAL**, **~10 NOT PORTED**.
The production app implemented the **money + operations pipeline** thoroughly (pricing engine, reservation card, quotation→reservation→invoice→payments→P&L→reports, the 6 documents, co-work finance, audit/locks). What was **largely not carried over** is the **catalogue / planning / CRM-engagement layer**: the visual itinerary constructor, the per-type supplier catalogues (restaurants, guides, transport, landmarks), office management UI, the tour library, the work queue, the activity-log screen, and the guide scheduling chart.

---

## ❌ NOT PORTED (no equivalent in the live app)

| Prototype | What it does | Size |
|-----------|--------------|------|
| **Itinerary Constructor** | Drag-and-drop **day-by-day hour timeline**: drag activities/museums/meals/transfers from a filtered library onto each day; block height = duration; **live conflict checks** (overlaps, museum closed-on-weekday, $0/no-duration, over-packed day). The visual program builder. | **L** |
| **Tour Library** | "Every tour ever calculated" reusable library: rich multi-filter (country/nights/halal/market/meal/optionals/partner/freshness), **per-tour send-history** (re-sending to a new partner is recorded), version history, recalc. | **L** |
| **Restaurants Module** | Restaurant catalogue: menus (set/buffet), min-pax, halal, cuisine, capacity, commission, guide-free policy. | **M** |
| **Guides Module** | Guide catalogue: languages, guide/driver, per-service rates, ratings (admin), expenses policy. | **M** |
| **Transport Module** | Vehicle types (capacity→auto-suggest), transport companies + fleet, routes/distances (km reference). | **M** |
| **Landmarks Module** | Landmark/museum catalogue: fee, duration, **working/closed days**, museum-guide requirement, itinerary description, combo tickets. (Feeds the open-day checks.) | **M** |
| **Offices** | Office management UI: real vs **virtual** office, parent (operated-by), per-office currency, countries, legal/bank/settlement requisites. _(Offices currently only creatable via DB.)_ | **M** |
| **Work Queue** | Daily cross-module attention list: release deadlines, payments due, operations, CRM follow-ups, with due countdowns + snooze/done. _(Dashboard covers a small slice.)_ | **M** |
| **Activity Log** | System-wide audit-trail **screen** (admin), filterable by user/module/action/office. _(The `audit_log` table exists and is being written — but there is no screen to read it.)_ | **S–M** |
| **Guide Chart** | Visual guide planner: month timeline per country, drag groups onto guides, **double-booking conflict detection**, utilization. | **L** |

---

## ⚠️ PARTIAL (exists, but missing designed features)

| Prototype | Built today | Missing vs prototype | Size |
|-----------|-------------|----------------------|------|
| **Quotation Screen** | `/quote` builder + printable Sales Itinerary | Itinerary is **hotel-stays only** — no per-day item composition / "option of the day" blocks (that's the Constructor) | M |
| **Quotation Pipeline** | `/quotations` list + status lifecycle + Convert→reservation | No KPI tiles, **win-rate %**, dated/overdue follow-ups, status/partner/search filters, office "view as" | M |
| **Program Templates** | `/templates` save + "Use→recalc at current rates" | No stored **pricing snapshot per template**, **version history**, season-factor preview, rate-expiry warnings | M |
| **Optionals Catalog** | Optional-tour economics per reservation (channel, min-pax, guide/TL %, profit) | Not a **reusable catalog**; no operator-commission, multi-cost-lines, live pax/channel P/L preview | M |
| **Hotels Module** | `/hotels` rate-resolve / stop-sale / allotment **tester** | **Read-only** — no Add/Edit hotel forms, Contacts, Rooms & occupancy, Policies tabs (data entered via SQL today) | M |
| **Settings** | Brand requisites + multi-brand manager + Blackout calendar | Missing tabs: **Currencies & FX editor**, Numbering schemes, Defaults (child policy / markup ladder), Document rules | M |
| **Users** | 5 roles + create user + set role/office | No **multi-office membership**, no permission-matrix display, no in-app password reset | S–M |
| **Reservations (list)** | Plain list + status-advance + 2 doc links + option-release badges | No KPI tiles, filters/search, per-segment confirmation dots, payment/balance column, **6-doc issued grid**, attention-flag column | M |
| **Final Itinerary** | Branded day-by-day doc + blackout notes + emergency + print | **Museum open/closed-day check + alternative-day suggestion**, [TBC]/DRAFT pending logic, confirmed-hotels table, structured guide/transport/menu sections, Word export | M |
| **Guide Operation Sheet** | Branded internal sheet + roll-call + ops notes | Per-guide/segment selection, day-by-day programme with **restaurant call-ahead + menus**, cash-advance + receipt line, 🔒 private guide-only instructions | M |
| **Blackout Calendar** | CRUD + hard/warning severity + auto-warn on quote/itinerary/card | Interactive **"check tour dates" tool**, editable Sales-Itinerary remark, internal note, severity-blocks-quoting w/ Master override | S |
| **Finance** | P&L + co-work segments/settlement + supplier AP-by-office + penalties-as-lines (on the card + reports) | **No consolidated Finance dashboard screen**; **FOC received-vs-granted retained-margin** table; structured supplier-vs-partner penalty UI (waived/charged); inter-office settled/outstanding tracking | M–L |
| **Invoice** | Editable lines, draft→sent lock, brand/bank, **Cancel+Reissue with audit (better than prototype)** | **Proforma** mode, **stamp/signature** block, inter-office segment scope, multi-currency selector, Word/Excel export, brand-masking ("Caucasus Tour") | M |
| **Reports** | One combined P&L / AR / AP report + office/entity filter + profit gating | **~11 other reports**: AR/AP **ageing buckets**, commissions, cost-variance, payment-method, sales/conversion, market, room-nights, production by type/country, cancellations; report sidebar; **CSV export** | M–L |
| **Extra Services** | Per-reservation optional tours + price-phase lock | Not a **reusable supplier catalogue** (masterclass/gala/yacht/AV/permits); no unit types (PP/PG/item/day), active/passive, lead-time, pickable into a quote | M |
| **Partners CRM** | Mini-CRM: profile, tier, markets, languages, terms, credit, default commission, contacts (flags), quote/booking history, default brand | **Follow-up tasks, meetings + reminders, per-partner activity/change log, production analytics + AR ageing, commission-by-destination matrix, branch offices, B2B/B2C, contact employer-history** | M–L |

---

## ✅ BUILT (fully, or beyond the prototype)

| Prototype | Status | Tiny gaps (cosmetic) |
|-----------|--------|----------------------|
| **Pricing Engine v4** | BUILT 1:1 (header says "ported from approved prototype"): vehicle caps, FOC/TL distribution, markup %/$pp + conflict warning, single-suppl, triple, child policy, margin + warnings | client-vs-internal toggle was a demo nicety |
| **Reservation Card** | BUILT and **exceeds** the prototype (adds cost-sheet reconciliation, guide cash float, co-work settlement, post-start lock + correction reason) | missing: visibility-scoped **Notes** panel + per-reservation **activity-log** tab |
| **Voucher** | BUILT (branded, accommodation table, included services, emergency, voucher No., print) | no stamp/signature block, no Word export |
| **Rooming List** | BUILT (rooms/types/occupants, no-name placeholders, totals) | no passport column, per-hotel selector, room↔pax checker, Word/Excel |
| **Cost Sheet** | BUILT functionally (expected vs actual, variance + reason, supplier balances, guide cash) | no per-guide/bus sub-sheets, category grouping, FX-basis toggle |

_(The two big files `DMC_App.html` / `DMC_Login.html` are the combined navigable master mockup + login shell — they contain the above modules, not separate features.)_

---

## My honest read (for your decision)
The app is **strong where money and operations live** and **thin on catalogues, visual planning, and CRM engagement**. The single biggest designed-but-missing piece is the **Itinerary Constructor** (the drag-and-drop day builder) — and it's connected to several "PARTIAL" items (Landmarks open-days, Final-Itinerary museum checks, per-day quotation composition).

**Nothing here is decided.** Tell me which rows matter for your real workflow and in what order, and I'll turn the chosen ones into a proper build plan for your approval. I will not port anything on my own.
