# BATCH 1A — Recheck + `/constructor` Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production. Staging fixture data only.
**HARD STOP after this. Batch 1B NOT started. No fixes implemented.**

---

## 1. Data fixture used
Created a dedicated **staging-only** reservation **`AUDIT-VISUAL-001`** (id `aa000000-0000-4000-8000-000000000001`, tenant A, office AZ, partner WINGON, 08–11 Nov 2026, status `confirmed`). Kept for debugging — **not deleted**. Built with SQL INSERTs on staging (`gkdevhytpemrziqxzyeq`) only; all values respect table CHECK constraints. Contents: 4 itinerary days (Day 4 hotel+guide left blank to exercise `[TBC]`), 8 travelers (2×TWIN/1×DBL/2×SGL), 6 cost lines (one with a variance + reason), 2 hotel holds (1 waiting/1 confirmed, with release dates), 2 commissions, 1 optional, 1 guide-cash advance, 3 notes (shared/office/**private**), 1 invoice + 2 payments; plus a landmark **deliberately closed on its scheduled day** (fires the museum warning) and a call-ahead contact+menu on Khazar Fish. Full data map: **`BATCH_1A_RECHECK_WITH_DATA.md`**.

## 2. Screenshots created (`prototype_audit/screenshots/app/`)
- `reservation_card_AUDIT.png` (confirmed state, 1440×4733)
- `reservation_card_AUDIT_option.png` (option state → shows hotel holds, 1440×5044)
- `final_itinerary_AUDIT.png` (1440×1037)
- `guide_sheet_AUDIT.png` (1440×1893)
- `constructor_prod.png` (production-mode `/constructor`, 1440×1000)

Prototype pairs (unchanged): `prototypes/DMC_Reservation_Card.png`, `DMC_Final_Itinerary.png`, `DMC_Guide_Operation_Sheet.png`.

## 3. Reservation Card verdict → **PARTIALLY MATCHES**
Now verified **with data**: P&L (profit 7,597.66 / 65.5%), cost lines + AP-by-office, cost-sheet variance, supplier payments, 4-day plan, commissions, optional, guide cash, 8 travelers with room mix, notes+audit, and — in `option` status — hotel holds + auto-derived release deadline (2026-10-28) + "below 10-room group threshold" warning. Strong finance/co-work improvements confirmed (keep).

## 4. Final Itinerary verdict → **PARTIALLY MATCHES**
Now verified: day-by-day, **operator-only museum closed-day warning** (fires correctly, not printed on client copy), **`[TBC]`** on empty fields, Word + Print/PDF, emergency, clean client copy.

## 5. Guide Sheet verdict → **PARTIALLY MATCHES**
Now verified: accommodation schedule, included services, day-by-day, **restaurant call-ahead** (2 restaurants w/ phone+menu), **cash advances**, briefing notes (private correctly excluded), roll-call (8 pax), Word + Print/PDF, internal framing.

## 6. `/constructor` production-mode verdict → **WORKS IN PRODUCTION**
`npm run build` passed (`/constructor` compiled as a dynamic route); `npm run start` served it; the page **renders correctly** (heading, New-plan form, empty "0 plans" state) with **no runtime error and no login redirect**. → The earlier dev-mode "Cannot read properties of undefined (page.tsx)" is a **Next dev-tools (Segment Explorer) glitch — a dev-only visual-audit blocker, NOT a route regression.** Dev server was restored afterward. (Deeper prototype drag-timeline-library parity is a separate visual check, not done here.)

## 7. Confirmed gaps (logged, NOT fixed)
**Reservation Card:** flow-stage pills; operational summary header (dates/route/PAX/offices/owner-office/source-quote/**flights**/**6·6 service-confirm**/payment/invoice/**archive countdown**); **Import Excel** (pax); **"Release whole group"** button; **holds/release-deadline section only shows while `status='option'`** (hidden once confirmed) — *new finding*; supplier-assignment + per-office "6·6" confirm KPI (deferred). No flight field exists in the data model.
**Final Itinerary:** no separate Confirmed-hotels table (rooms/status), Restaurant-&-menu table, Transport-info block, Guide-info block, or dedicated flights block (all consolidated into inline day rows).
**Guide Sheet:** no received-by-guide/date sign-off; no other-guides-on-tour contacts; no guide/driver/vehicle/rooming header line; private guide-notes are **not** surfaced on the sheet.

## 8. Owner decisions needed
1. **Holds visibility:** should hotel holds + release deadline also be visible on **confirmed/in-operation** reservations (currently option-only)? And add a **"Release whole group"** action?
2. **Final Itinerary structure:** keep the compact inline day rows, or restore the prototype's separate **Confirmed-hotels / Restaurant-menu / Transport / Guide / Flights** blocks?
3. **Guide Sheet:** confirm the 4 items to add later (cash-advance sign-off, other-guide contacts, guide/driver/vehicle header, private-notes-on-sheet) — all logged; any to drop?
4. **Flights & operational summary header:** confirm these become a build item (needs a new flights field + header) — already logged from Batch 1A decisions 1–2.
5. **Fixture housekeeping:** keep `AUDIT-VISUAL-001` on staging (recommended for future visual batches), and keep/remove the `prototype_audit/_capture/` harness (contains `cookies.json` with your session tokens — say the word to delete).

## 9. Can Batch 1B begin?
**Yes — from the audit's side, Batch 1A is now fully visually verified (with data) and `/constructor` is cleared as a dev-only glitch.** No blockers remain for moving on. But per your rules this is a **HARD STOP** — Batch 1B (next screen group) will not start until you approve. No fixes will be implemented until you switch the audit out of read-only mode.
