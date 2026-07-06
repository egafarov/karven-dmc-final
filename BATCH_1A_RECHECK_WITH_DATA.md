# BATCH 1A — Recheck with a populated reservation (Phase 4, READ-ONLY audit)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit (no source/UI/schema changes, no migrations, nothing on production).
**Why:** Batch 1A verified only the document *shells* because every demo reservation was data-empty. The owner approved a dedicated **staging-only** audit fixture. This file documents the fixture and the re-run visual verdicts for the Reservation Card, Final Itinerary, and Guide Sheet.

> Data note: the fixture was created with **SQL INSERTs on staging only** (`gkdevhytpemrziqxzyeq`). No DDL, no migration, no production. INSERTs are data, not schema. All values respect the tables' CHECK constraints (verified before writing).

---

## 1. Fixture created — `AUDIT-VISUAL-001`

**Reservation** `id = aa000000-0000-4000-8000-000000000001`, code **AUDIT-VISUAL-001**, tenant A (`…000000000001`), office **AZ** (`fe0b8358…`), partner **WINGON**, brand **MICE&Travel**, market group, dates **2026-11-08 → 2026-11-11** (4 days / 3 nights), status **confirmed** (briefly toggled to `option` once to capture the holds section, then restored to `confirmed`). Kept for debugging — **not deleted**.

`snapshot` JSON carries: `fx` (USD/AZN/GEL), `results` `[{pax:8,sell:1450}]`, `stays` (Wyndham 2N BB, Macara 1N HB), `checkIns`, `lines` (5 included-services), and a 4-day `program` whose items drive the museum + call-ahead cross-checks.

Related rows inserted:

| Table | Rows | Notes |
|---|---|---|
| itinerary_day | 4 | Days 1–4 with title/summary/hotel/guide/transport/meals; **Day 4 hotel & guide left empty** → exercises `[TBC]` |
| traveler | 8 | 2×TWIN (101,102), 1×DBL (103), 2×SGL (104,105); Hong Kong; passports |
| reservation_cost | 6 | hotel×2, transport, guide, restaurant, entrance (AZN); one with expected≠actual + reason **rate_change** (variance) |
| reservation_hold | 2 | Wyndham (5 rooms, release 2026-10-25, waiting) + Macara (5 rooms, release 2026-10-28, confirmed) |
| reservation_commission | 2 | restaurant kickback (received) + shop commission (expected) |
| optional_tour | 1 | on-site "Old City evening walk" (price 20 / cost 8 / 8 pax / guide 10%) |
| guide_cash | 1 | advance USD 300 to guide Samaya Aliyeva |
| reservation_note | 3 | **shared** (flights), **office** (vegetarians), **private** (honeymoon) |
| invoice | 1 | INV-261101-AUD1, sent, USD, 8×1450 = 11,600 |
| payment | 2 | client 5,000 USD (partial) + supplier 1,000 AZN (Wyndham deposit) |

Supporting catalogue rows (tenant A, reused by the documents):
- **landmark** `Old City Fortress Museum (AUDIT)` — deliberately `closed_days = [Monday]`; scheduled on **Day 2 (Mon 09 Nov)** → fires the Final Itinerary museum warning.
- **restaurant_contact + restaurant_menu** added to existing **Khazar Fish** (call-ahead + a menu) so the Guide Sheet shows **two** call-ahead restaurants with menus (Khazar Fish + Novbahar).

Flights: there is **no flight field** in the data model, so arrival/departure flights were placed as free text in Day 1 summary + a shared note (this itself confirms the "no flights block / no operational summary header" gap).

---

## 2. Recheck verdicts

### P24 — Reservation Card `/reservations/aa000000-…` → **PARTIALLY MATCHES**
Screens: `app/reservation_card_AUDIT.png` (confirmed, 1440×4733), `app/reservation_card_AUDIT_option.png` (option, 1440×5044) vs `prototypes/DMC_Reservation_Card.png`.

**Now verified working with data:** P&L (Revenue 11,600 from invoice · Cost 4,352.93 · Commission 350.59 · **Profit 7,597.66 · 65.5%**); 6 supplier cost lines + **AP by office**; **cost-sheet reconciliation** (+117.65 "Rate change" variance); supplier payments (AP); editable **4-day plan**; commissions; optional (+80); **guide cash float** (holds 300 to settle); co-work segments (empty=single office); **8 travelers, 5 rooms, 2×TWIN/1×DBL/2×SGL**; **Notes** (all three, incl. private, shown to admin) + Activity log; and — in `option` status — **Hotel holds + Option release deadline** (auto-derived **2026-10-28**, "116 days left", **"5 confirmed rooms — below the 10-room group threshold"**).

**Confirmed real gaps (owner-logged, do not fix yet):**
- **Flow-stage pills** (Partner→Quotation(Won)→Sales→Reservation→Final→Invoice) — **absent** (owner decision 1).
- **Operational summary header** (dates/route/PAX/offices/owner-office/source-quote/**flights**/**6·6 service-confirm**/payment/invoice/**archive countdown**) — **absent**; card leads with P&L (owner decision 2). No flight field exists.
- **Import Excel** (pax import) — **absent** (owner decision 3).
- **"Release whole group"** bulk button — **absent** (only per-hold remove).
- **Holds/Release-deadline section only renders while `status='option'`** — hidden on confirmed/in-operation reservations (prototype showed holds on an in-operation group). New finding.
- Services & confirmations **supplier-assignment + per-office "6·6" confirm KPI** — not replicated (cost lines carry a per-line status only) → owner-approved supplier-confirmation deferral.
- Client payment lives on the Invoice, not the card (adaptation).

**Approved improvements to keep:** cost-sheet reconciliation, supplier AP by office, supplier payments, guide cash float, co-work segments/inter-office settlement, inline commissions/margin.

### P06 — Final Itinerary `…/final-itinerary` → **PARTIALLY MATCHES**
Screens: `app/final_itinerary_AUDIT.png` (1440×1037) vs `prototypes/DMC_Final_Itinerary.png`.

**Now verified working:** **Print/Save-as-PDF + Word**; brand header; dates/type; **day-by-day** (4 cards, hotel/meals/guide/transport per day); **operator-only museum warning** — *"Old City Fortress Museum (AUDIT) is closed on Mon (Day 2, 09 Nov) — consider moving to Day 1 … not printed on the client copy"*; **`[TBC]`** on Day 4's empty hotel & guide; Emergency 24-7; clean client-facing layout. (DRAFT banner is status-driven — shows only when not confirmed; verified in code.)

**Gaps / adaptations vs prototype:** the prototype's separate structured blocks are consolidated into compact inline day rows — **no** dedicated **Confirmed-hotels table** (rooms/night + status), **no** **Restaurant & menu** table (it lives on the Guide Sheet), **no** **Transport information** block, **no** **Guide information** block, **no** dedicated **flights** block (free-text only).

### P09 — Guide Operation Sheet `…/guide-sheet` → **PARTIALLY MATCHES**
Screens: `app/guide_sheet_AUDIT.png` (1440×1893) vs `prototypes/DMC_Guide_Operation_Sheet.png`.

**Now verified working:** **Word + Print/PDF**; internal "not for the client" framing; **Accommodation schedule**; **Included services**; **Day-by-day**; **Restaurants — call ahead** (Khazar Fish + Novbahar, phone + menu + "call ahead" badge); **Cash advances** (table); **Briefing notes** (shared + office; **private note correctly excluded**); **Roll-call (8 pax)**.

**Gaps vs prototype / owner decision 4:**
- **Received-by-guide / date** sign-off fields — absent (only a cash-advances data table).
- **Other guides on this tour — contacts** — absent.
- Consolidated **Guide / Driver / Vehicle / Rooming** header line — absent (guide/transport are inline per day).
- **Private guide-only notes block** — the sheet **excludes** private notes entirely (shows only office/shared), so the prototype's "PRIVATE — FOR THE GUIDE ONLY" block has no equivalent on the printed sheet.
- Per-guide/segment selector — absent (owner-approved deferral).

---

## 3. Screenshots created this recheck (`prototype_audit/screenshots/app/`)
`reservation_card_AUDIT.png`, `reservation_card_AUDIT_option.png`, `final_itinerary_AUDIT.png`, `guide_sheet_AUDIT.png`, `constructor_prod.png`. Prototype pairs unchanged in `…/prototypes/`.
