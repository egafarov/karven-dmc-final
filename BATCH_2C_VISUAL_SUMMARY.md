# BATCH 2C — Supplier catalogues part 2 / operational catalogues · Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production.
**Fixtures:** none created — existing staging data was sufficient (landmarks 11 + 2 combos, optional_catalog 3, extra_service 8, offices 4 [3 in Tenant A + 1 in Tenant B, correctly RLS-hidden]).
**HARD STOP after this batch. No Batch 3A, no Phase 6, no fixes.**

---

## 1. Screens checked (4)
| # | App route | Prototype |
|---|---|---|
| 1 | `/landmarks` | `DMC_Landmarks_Module.html` (P14) |
| 2 | `/optionals` | `DMC_Optionals_Catalog.html` (P17) |
| 3 | `/extra-services` | `DMC_Extra_Services.html` (P05) |
| 4 | `/offices` | `DMC_Offices.html` (P16) |

## 2. Screenshots created (8, `prototype_audit/screenshots/`)
App: `app/landmarks_AUDIT.png`, `app/optionals_AUDIT.png`, `app/extra_services_AUDIT.png`, `app/offices_AUDIT.png`.
Prototypes: `prototypes/DMC_Landmarks_Module.png`, `DMC_Optionals_Catalog.png`, `DMC_Extra_Services.png`, `DMC_Offices.png`.
(Detail tabs / editors confirmed from source.)

## 3. Verdicts
| Module | Verdict |
|---|---|
| Landmarks (P14) | **MATCHES WITH APPROVED IMPROVEMENTS** |
| Optionals (P17) | **MATCHES WITH APPROVED IMPROVEMENTS** |
| Extra Services (P05) | **MATCHES WITH APPROVED IMPROVEMENTS** |
| Offices (P16) | **MATCHES WITH APPROVED IMPROVEMENTS** |

## 4. Matched
- **Landmarks:** list columns **Landmark / City / Type / Fee / Duration / Working days / Guide** + **Combined-tickets** tab; closed-days ("Closed: Mon" badge); duration; entrance fee (paid/free); guide requirement + **MG** museum-guide badge; combos with members + saving; add/edit.
- **Optionals:** list **Optional / City / Type / Price pp / Min / Cost pp\* / Margin pp\***; **channel on-site (cash) vs operator-sold**; cost lines (per-person/per-group + supplier); guide/TL/op commissions; "Option of the day" itinerary block; min-pax + P/L preview; add/edit/delete.
- **Extra Services:** list columns **Service / Supplier / Office / City / Type / Unit / Cost / Cur / Min / Lead / Comm. / Status** (exact); owning-office co-work attribution; unit (PP/PG/item/day); commission flag; add/edit/delete.
- **Offices:** list columns **Code / Office / Type / Currency (→USD) / Countries / Operated by / Status** (exact); **Real vs Virtual**; virtual → parent operator; per-office local currency; countries/segments; legal + bank + settlement details; Admin-only add/delete/save.

## 5. Matched with approved improvements
- **Landmarks:** description **auto-inserted into Sales / Final Itinerary text**; duration drives the **constructor block size**; closed-days drive the **Final-Itinerary museum warning** (both verified earlier).
- **Optionals:** built-in **P/L preview** (pax × channel × override) + Finance-gated cost/margin/commissions.
- **Extra Services:** KPI tiles (Active / Types / Commissionable / MICE-oriented); price-flexibility rule (any staff before tour start, Master+ after — **enforced on the reservation**).
- **Offices:** the full **co-work model** (segment split, lead invoices + settles, virtual office AP/segment P&L, USD consolidation) — and **office RLS scoping works** (owner sees only Tenant-A's 3 offices; the 4th DB office is Tenant B's).

## 6. Partial
None — all four are matches-with-improvements. Items in §8 are minor.

## 7. Different without approval
**None.** (App shows AZ/GE/AM offices; the prototype's **TR** office was intentionally removed from the app in migration 0005 — a deliberate change, not drift.)

## 8. Missing columns / sections (classified)
- **Optionals:** the prototype's **Commissions** column is on the **detail** card, not the list; and there's **no Country filter** on the list (City/Type only) → **missing (minor) visual blocks**.
- **Extra Services:** the prototype's **price-edit-permission simulator** (Role × Tour-phase → "price editable") is not on the catalogue → **necessary technical adaptation** (the real permission is enforced on the reservation, not the catalogue).
- **Landmarks / Offices:** no missing blocks.

## 9. Feeds (as requested)
- **Landmarks →** Itinerary Constructor (duration → block size; closed-days → closed-day flag) ✓; Final Itinerary museum warnings ✓ (verified 1A); Sales Itinerary (description auto-insert) ✓; Quotation day-by-day add-from-catalogue ✓ (verified 2A).
- **Optionals →** Reservation Card "Optional tours & extras" + reservation P&L + guide-cash (on-site) ✓ (verified 1A recheck). **Open question:** the reservation-level optional appears to be **entered manually** — the catalogue→reservation *picker* isn't evident.
- **Extra Services →** Quotation (editable extra-service line) + Invoice ✓ (per design; MICE handled here per spec).
- **Offices →** the multi-office / co-work RLS rules already tested ✓ (owner sees Tenant-A offices only).

## 10. Questions for the owner
1. **Optionals catalogue → reservation:** is there a way to **pick a catalogue optional onto a reservation** (pulling its price/cost/commissions), or are reservation optionals entered manually? If manual only, should catalogue-pick be a later enhancement?
2. **Extra Services price-edit permission:** confirm the role/phase price-edit rule living **on the reservation** (not simulated on the catalogue) is the intended design.

## 11. Notes
- Capture harness `prototype_audit/_capture/` (incl. `cookies.json`) remains **untracked, uncommitted, not in `.gitignore`** — flagged only; final cleanup at end of Phase 4. No token values in any report.
- All four screens render normally in **dev mode** (no production build needed this batch).
