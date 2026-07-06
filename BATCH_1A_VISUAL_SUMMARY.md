# BATCH 1A — Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Audit branch:** `prototype-porting-verification-audit` · **Mode:** read-only (no source/UI/DB/schema changes).
**Reservation used for all three screens:** **AZ-001** (`017d0f68-0315-4305-9710-273454d206d9`).
**HARD STOP after this batch — awaiting owner review. Batch 1B not started.**

---

## 1. Screens checked (3)
| # | App route | Prototype |
|---|---|---|
| 1 | `/reservations/017d0f68-…` | `DMC_Reservation_Card.html` (P24) |
| 2 | `/reservations/017d0f68-…/final-itinerary` | `DMC_Final_Itinerary.html` (P06) |
| 3 | `/reservations/017d0f68-…/guide-sheet` | `DMC_Guide_Operation_Sheet.html` (P09) |

## 2. Screenshots created (6 full-page PNGs on disk)
Under `prototype_audit/screenshots/`:
- `app/reservation_card_AZ-001.png` (1440×2959)
- `app/final_itinerary_AZ-001.png` (1440×1000 — empty template)
- `app/guide_sheet_AZ-001.png` (1440×1000 — empty template)
- `prototypes/DMC_Reservation_Card.png` (1440×1262 — default tab)
- `prototypes/DMC_Final_Itinerary.png` (1440×2939)
- `prototypes/DMC_Guide_Operation_Sheet.png` (1440×1377)

*(Prototype `:8899` server was down and was restarted read-only. The Chrome extension can't save screenshots to disk this session, so a READ-ONLY headless capture harness — `prototype_audit/_capture/`, puppeteer-core + your installed Chrome + your reused login — produced the on-disk PNGs. App data comes from the **staging** DB; production is data-empty.)*

## 3. Verdicts
| Module | Verdict |
|---|---|
| Reservation Card (P24) | **PARTIALLY MATCHES** |
| Final Itinerary (P06) | **PARTIALLY MATCHES** (shell verified; content blocks not verifiable — data-empty) |
| Guide Operation Sheet (P09) | **PARTIALLY MATCHES** |

## 4. Matched (structure/behaviour confirmed present)
- **Reservation Card:** Passengers/rooming; Optionals; Notes & audit; supplier-payment action; inline cost editing.
- **Final Itinerary:** Print/Save-as-PDF **and** Word export; brand header; dates/type; Emergency 24-7; "confirmed operational itinerary" framing.
- **Guide Sheet:** Print/Save-as-PDF **and** Word export; internal / "not for the client" framing; accommodation schedule; roll-call; operational notes.

## 5. Matched with approved improvements
- **Reservation Card — Finance/P&L:** app is much richer than the prototype tab — P&L card + supplier cost lines + **cost-sheet reconciliation** + **supplier AP by office** + **supplier payments** + **commissions** + **guide cash float** + **co-work segments & inter-office settlement**. Keep all.
- **Reservation Card — Optionals:** adds Cost/pp, Guide%, TL% vs the prototype.
- **Documents / brand:** app uses the real **MICE&Travel** tenant brand (prototype "M&T").

## 6. Partial
- **Reservation Card — Services & confirmations:** app shows "Supplier cost lines" with a per-line **Status** (pending/confirmed/cancelled), but **not** the prototype's per-service **supplier assignment** + per-office confirm summary ("Joint AZ 3/3 · GE 2/2 · AM 1/1") + **6/6** service-confirm KPI → this is the owner-approved supplier-confirmation deferral.
- **Reservation Card — Documents:** header links to Voucher/Rooming/Guide-sheet/Final-itinerary only; **Invoice** and **Sales-Itinerary** are not surfaced on the card.
- **Reservation Card — payments:** supplier payment on the card; **client payment is on the Invoice** (design adaptation).
- **Guide Sheet — private notes:** app "Operational notes" box vs the prototype's explicit **"PRIVATE — FOR THE GUIDE ONLY"** highlighted block.

## 7. Different without approval
- **None confirmed as drift.** Two structural differences on the Reservation Card need an owner ruling (see Questions): the absent **flow-stage pills** and the absent **operational summary header**. Classifying these as *needs-decision* rather than *drift* until you rule.

## 8. Missing buttons / exports / sections
- **Reservation Card → "Import Excel"** (passenger import) — **not found** (confirms the Phase 5 code finding).
- **Reservation Card → flow-stage pills** (Partner → Quotation (Won) → Sales Itinerary → Reservation → Final Itinerary → Invoice) — **absent**.
- **Reservation Card → operational summary header** (Dates / Route / PAX / Offices / Owner office / Source quote / Arrival+Departure flights / **Service-confirm 6·6** / Payment / Invoice / Archive countdown) — **absent** (app leads with the P&L card).
- **Guide Sheet → cash-advance-to-guide** block (amount + "Received by guide __ Date __") — **absent on the printable doc** (a separate "Guide cash float" exists on the reservation card).
- **Guide Sheet → "Other guides on this tour — contacts"** and the Guide/Driver/Vehicle/Rooming header line — absent.
- **Not verifiable on current data (data-empty, not necessarily missing):** Reservation Card group-holds + **Release whole group** + blackout banner; Final Itinerary DRAFT/[TBC], day-by-day, hotels, restaurant/menu, flights, transport, operator-only **museum closed-day warning**; Guide Sheet day-by-day operations + **restaurant call-ahead**. All four demo reservations have **0 days / 0 travelers / 0 holds**.

## 9. Questions for the owner
1. **`/constructor` production-mode check — do it next?** It requires `npm run build` + `npm run start`, which occupies **port 3000** and would **stop the running dev server** you're logged into (the one I used for these captures). I did **not** run it, to avoid disrupting the app mid-batch. Want me to run it as the next isolated step (I'll stop the dev server, build, start, capture `/constructor`, record, then you can restart dev)?
2. **Reservation Card — flow-stage pills:** should the app add the Partner → Quotation (Won) → Sales Itinerary → Reservation → Final Itinerary → Invoice navigation, or is the current separate-routes + header-links approach fine?
3. **Reservation Card — operational summary header:** do you want the at-a-glance header (dates/route/PAX/offices/flights/**6·6 service-confirm**/payment/invoice/archive) added, or keep the P&L-first layout?
4. **Import Excel (pax import):** confirm this is a real gap to log (not deferred)?
5. **Document verification needs data:** to visually verify the Final Itinerary and Guide Sheet **content** (day-by-day, hotels, menus, flights, DRAFT/TBC, museum warnings, call-ahead), one reservation needs a **day plan + travelers**. Do you want to point me to (or create) a populated reservation so I can re-capture those two, or accept the template-shell verification for now?

## 10. Housekeeping note
- The capture harness folder `prototype_audit/_capture/` contains a `cookies.json` with your (staging/prod) **session tokens**. They expire, and it's on your own machine — but say the word and I'll delete `cookies.json` (and/or the whole `_capture` helper). I will **not** delete anything without your go-ahead.
- Left running for the next batch: the prototype static server on `:8899`. The cookie receiver has been stopped.
