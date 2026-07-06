# BATCH 2A — Planning & quotation core · Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production. Staging fixture data only.
**HARD STOP after this batch. No Batch 2B, no Phase 6, no fixes.**

---

## 1. Screens checked (4)
| # | App route | Prototype |
|---|---|---|
| 1 | `/constructor?plan=…c1` (production mode) | `DMC_Itinerary_Constructor.html` (P13) |
| 2 | `/quote` (production mode) | `DMC_Quotation_Screen.html` (P22) |
| 3 | `/templates` + `/templates/…d1` (production) | `DMC_Program_Templates.html` (P20) |
| 4 | `/library` (production mode) | `DMC_Tour_Library.html` (P29) |

## 2. Fixture data created (staging only, documented, kept)
All planning tables were empty (0 quotations/templates/versions/plans), so I created:
- **`itinerary_plan`** "AUDIT 4N Baku plan" (id `…c1`, office AZ, 08–11 Nov 2026) + **6 `itinerary_plan_item`s** — Day 1: Airport→hotel transfer, **Gobustan** + **Mud Volcanoes (deliberately overlapping → conflict test)**, **Old City Fortress Museum (AUDIT) closed_days=[Sun] → closed-day test** (Day 1 = Sunday); Day 2: Ateshgah, Novbahar.
- **`program_template`** "Azerbaijan 4N Classic (AUDIT)" (id `…d1`, v2, AZ, halal) + **2 `program_template_version`s** (v1 $1,150 "Initial 2026 pricing"; v2 $1,200 "Recalculated at current rates" = LIVE).
- **`quotation`** "Azerbaijan 4N Classic" (id `…e1`, status **sent**, partner **WINGON**, template-linked) → gives the Library a real tour with send history. No financial data on any real reservation touched.

## 3. Screenshots created (`prototype_audit/screenshots/`)
App (production): `app/constructor_builder_AUDIT.png`, `app/quote_AUDIT.png` (1440×3423), `app/templates_list_AUDIT.png`, `app/templates_detail_AUDIT.png`, `app/library_AUDIT.png`. Dev-error evidence: `app/constructor_builder_devtest.png` (the Next dev-tools overlay).
Prototypes: `prototypes/DMC_Itinerary_Constructor.png`, `DMC_Quotation_Screen.png`, `DMC_Program_Templates.png`, `DMC_Tour_Library.png`.

## 4. Verdicts
| Module | Verdict |
|---|---|
| Itinerary Constructor (P13) | **PARTIALLY MATCHES** |
| Quotation Screen (P22) | **PARTIALLY MATCHES** |
| Program Templates (P20) | **MATCHES WITH APPROVED IMPROVEMENTS** |
| Tour Library (P29) | **MATCHES WITH APPROVED IMPROVEMENTS** |

## 5. Matched (verified with the fixture)
- **Constructor (deep-check now done):** day tabs; **Library panel** with Type/City/Search filters + cards showing duration + fee + "closed Mon"; **06:00–20:00 timeline**; **duration → block height**; type-coloured blocks; **overlap conflict** (Gobustan + Mud Volcanoes red-outlined + Checks "2 overlapping blocks"); **closed-day flag** ("Old City… CLOSED Sun" + Checks "closed on this day — move it"); drag affordance ("Drag a card onto the day timeline →", draggable blocks).
- **Quote:** Start/Market/Sale-currency; per-night hotel resolution chips (catalogue/manual/stopped); **live price per pax tier** (custom labels e.g. "23+1 FOC", multiple options per range, markup %/fixed, **margin**, override, sale-ccy + USD); services & FX; **day-by-day programme** + add-from-catalogue; save (partner/title/**status**/countries/halal/valid-until); "a quotation is not a reservation" rule.
- **Templates:** list (name/countries/market/ver/stays/from-pp/Use/history/delete) + **detail with Version history** (v2 **LIVE**, v1 preserved) + **↻ Recalculate (current rates)** + **Use for a partner →**.
- **Library:** all filters — Search, **Countries (+exact), Nights, Halal, Prices (current/needs-recalc), Partner, Status, Optionals, Market, Meal**, Reset; columns Tour/Countries/Nights/Halal/Meal/From-pp/**Sent**/Prices/Status/Updated; detail with **send history**, tags, versions, **Recalculate**, **Reuse for a new partner →**.

## 6. Matched with approved improvements
- **Quote:** the whole pricing model is the owner-directed **engine/catalogue** upgrade (per-night newest-wins rate resolution + live margin + multi-option pax tiers) — richer than the prototype's simple "Live price · DBL PP".
- **Templates & Library:** dedicated **detail pages** (version-history table; send-history + tags + source-markets + versions) beyond the prototype's single rows.
- **Constructor:** renders correctly in **production** (the dev error is a separate tooling issue, below).

## 7. Partial
- **Constructor — PARTIALLY MATCHES:** core drag-timeline/library/conflict/closed-day all match, but (a) **no "Use in quotation →"** button (the app constructor is a standalone planner, not wired to feed `/quote`); (b) the builder **does not render in dev mode** (Next dev-tools glitch) — production only.
- **Quote — PARTIALLY MATCHES:** engine improvements are strong, but several prototype elements are missing (see §8).

## 8. Missing buttons / sections (classified)
**Constructor (P13):**
- **"Use in quotation →"** button/flow → **missing function block**.
- Dev-mode render blocked by Next dev-tools (Segment Explorer) → tooling issue (already logged; not prototype drift).

**Quote (P22):**
- **1–3 hotel options / "or similar" / "+ option"** per stay → **missing function block** (owner-flagged; app builds a single hotel sequence).
- **"Generate Sales Itinerary →"** button on the builder → missing on builder; Sales Itinerary is generated from the **saved quotation** → **necessary technical adaptation**.
- **Order type** (Cultural/MICE/…), **Tour code**, **In/Out airports**, and the simple **Adults/FOC/Children** header → replaced by pax **tiers** + save card → **necessary technical adaptation** (pax-tier model), but Order-type has no equivalent → **missing (minor)**.
- **Flow tabs** (Partner → Quotation → Sales Itinerary → Reservation) → **missing** (same pattern as the reservation-card flow-pills gap).

**Templates (P20):**
- List row omits the prototype's inline **hotel-options count / pax-tiers / snapshot validity / prices-current** status → **missing (minor) visual detail** (the detail page covers versions; freshness lives in the Library). Tied to the hotel-options gap.

**Tour Library (P29):**
- No missing blocks — near-exact parity.

## 9. Different without approval
**None.** All differences are approved improvements, necessary technical adaptations, or logged missing blocks.

## 10. Questions for the owner
1. **Constructor "Use in quotation →":** build the flow to push a constructed plan into `/quote` (the prototype's headline action)? Currently the constructor is a standalone planner.
2. **Constructor dev-mode glitch:** the builder only renders in production because of a Next 16 dev-tools (Segment Explorer) error. Worth investigating/upgrading Next (or disabling that dev-tool) so it's usable during development? (Not a prototype-parity gap.)
3. **Quote 1–3 hotel options / "or similar":** confirm this is a real gap to build (already flagged in M5/Batch 1A)?
4. **Quote:** add a **"Generate Sales Itinerary"** action on the builder + **Order type / Tour code / In-Out** header fields, or keep the pax-tier + save-card model?
5. **Templates list:** add inline **prices-current** + **hotel-options/pax-tiers/validity** columns like the prototype, or is the leaner list + detail page enough?

## 11. Notes
- Capture harness `prototype_audit/_capture/` (incl. `cookies.json`) remains **untracked, uncommitted, not in `.gitignore`** — flagged only; final cleanup at end of Phase 4 per your instruction. No token values in any report.
- `/constructor` required stopping dev → `npm run build` → `npm run start` for capture; **dev server was restored** afterward.
