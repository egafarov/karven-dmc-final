# BATCH 2B — Supplier catalogues, part 1 · Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production.
**Fixtures:** none created — existing staging catalogue data was sufficient (suppliers/hotels 3 + 5 rates, restaurants 7 + contacts/menus, guides 6 + 7 rates, transport 5 vehicle types + 3 companies + 7 routes; stop_sales = 0, so the hotel Policies tab shows an empty stop-sale state).
**HARD STOP after this batch. No Batch 2C, no Phase 6, no fixes.**

---

## 1. Screens checked (4)
| # | App route | Prototype |
|---|---|---|
| 1 | `/hotels` | `DMC_Hotels_Module.html` (P11) |
| 2 | `/restaurants` | `DMC_Restaurants_Module.html` (P26) |
| 3 | `/guides` | `DMC_Guides_Module.html` (P10) |
| 4 | `/transport` | `DMC_Transport_Module.html` (P30) |

## 2. Screenshots created (8, `prototype_audit/screenshots/`)
App: `app/hotels_AUDIT.png`, `app/restaurants_AUDIT.png`, `app/guides_AUDIT.png`, `app/transport_AUDIT.png`.
Prototypes: `prototypes/DMC_Hotels_Module.png`, `DMC_Restaurants_Module.png`, `DMC_Guides_Module.png`, `DMC_Transport_Module.png`.
(Detail-tab structure confirmed from source, as edit-form tabs are not visible on a list screenshot.)

## 3. Verdicts
| Module | Verdict |
|---|---|
| Hotels (P11) | **MATCHES WITH APPROVED IMPROVEMENTS** |
| Restaurants (P26) | **MATCHES WITH APPROVED IMPROVEMENTS** |
| Guides (P10) | **MATCHES WITH APPROVED IMPROVEMENTS** |
| Transport (P30) | **MATCHES WITH APPROVED IMPROVEMENTS** |

## 4. Matched
- **Hotels:** detail tabs **Main · Contacts · Rooms & occupancy · Rates · Policies & stop-sale**; child policy; extra-bed; rate validity + currency; **add/edit** everywhere; hotel rates feed the quotation engine (per-night, newest-wins).
- **Restaurants:** list columns **Restaurant/City/Cuisine/Cap/Halal/Menus/From/Commission/Status** (exact); tabs **Main+commission · Contacts · Menus**; **call-ahead ★-default** contact; halal indicator; commission model; menus with group-min / under-min / free-guide rules; **menu data feeds Guide Sheet call-ahead + Final Itinerary** (verified in Batch 1A recheck).
- **Guides:** list columns **Guide/Languages/Guide-driver/Hometown/Rating/Full-day/License/Status** (exact); tabs **Profile · Rates · Expenses policy**; rates by service type; guide-driver support; rating (Admin-only) visibility; add/edit.
- **Transport:** tabs **Vehicle types · Transport companies · Routes / distances**; vehicle capacity + suggested pax range; company contacts + fleet; route **km (one-way) + drive time**; add/edit.

## 5. Matched with approved improvements
- **Hotels:** a dedicated **"Rate resolver (test)"** tab; rate model stored as **Single + Double-supplement + Extra bed** with a live DBL-pp / single-suppl / DBL+EXB preview; rate/contract status dots (active/expiring/expired/none).
- **Restaurants:** menu **group minimum / under-min price / free-guide-if-≥** rules; commissionable-vs-prepaid model feeding reservation P/L.
- **Guides:** auto-derived **Full-day** rate column; Rating gated to Admin; Expenses-policy arrangement (Allowance / Stays with group).
- **Transport:** **vehicle auto-suggestion** by pax + **over-capacity warning** ("Suggestion test"); routes explicitly **reference-only** (foundation for future km×rate auto-pricing, per spec).

## 6. Partial
None — all four are matches-with-improvements. The items in §8 are minor missing columns/sections, not enough to drop a module to PARTIALLY.

## 7. Different without approval
**None.** All differences are approved improvements, necessary technical adaptations, or the minor missing blocks below.

## 8. Missing columns / sections (classified)
- **Hotels list** omits the prototype's **Code**, **Rooms**, and **Market** columns, and the **Contract / Rates / Market** list filters → **missing (minor) visual blocks** (the app list has Search/City/★/Status + a rate-count `#`; Market/rooms live on the rate/room detail).
- **Restaurants:** the prototype's **"Typical meal types"** placeholder section (typical local/asian/buffet lunch used as *Sales-Itinerary* placeholders that become a real restaurant + menu at Final stage) is **not surfaced on the restaurants screen** → **necessary technical adaptation** (the app carries typical meals as **quotation service-lines**, seen in the Quote "Services & rates" table). Worth confirming the placeholder concept isn't lost.
- **Guides / Transport:** no missing blocks found.

## 9. Feeds (as requested)
- Hotels → **quotation pricing** ✓ (per-night resolution); multiple *commercial* hotel options = a Quote-side gap already logged in Batch 2A.
- Restaurants menus → **Guide Sheet call-ahead + Final Itinerary meals** ✓ (verified Batch 1A recheck).
- Guides → guide name flows to the Guide Sheet as text ✓; direct guide-selector / Guide Chart wiring is future (Guide Chart NOT built — logged earlier).
- Transport → **quotation** (vehicle type + manual cost) and **reservation** (company assigned for payment) ✓; km×rate auto-pricing is a future version (per spec).

## 10. Questions for the owner
1. **Hotels list columns:** add **Code**, **Rooms** and **Market** columns (and Contract/Rates/Market filters) to the list to match the prototype, or keep the leaner list + detail tabs?
2. **Restaurants "Typical meal types":** should these Sales-Itinerary meal placeholders be **managed on the restaurants screen** (as in the prototype), or is handling them as quotation service-lines sufficient? (Confirm the placeholder-→-real-restaurant-at-Final concept is preserved.)

## 11. Notes
- Capture harness `prototype_audit/_capture/` (incl. `cookies.json`) remains **untracked, uncommitted, not in `.gitignore`** — flagged only; final cleanup at end of Phase 4. No token values in any report.
- All four screens render normally in **dev mode** (no production build needed this batch).
