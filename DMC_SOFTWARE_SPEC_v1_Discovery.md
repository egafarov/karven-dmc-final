# DMC Software — Discovery, Analysis & Plan (v1, draft for review)

**Prepared:** 23 June 2026
**Status:** Discovery complete. This document captures what I learned from your 5 source files, the decoded pricing engine, a refined data model, the edge cases I found, my suggested improvements, and a numbered list of open questions to resolve **before** we build the prototype.

> How to read this: anything marked **[CONFIRMED]** is already fixed by your brief. **[DECISION NEEDED]** needs your answer. **[SUGGESTION]** is my recommendation, clearly separated from your requirements — nothing here is invented as a rule until you approve it.

---

## 1. What I studied

| File | What it gave me |
|---|---|
| `DMC_MASTER_REQUIREMENTS.md` | The full, very complete business brief (32 sections). This is the backbone. |
| `DMC soft brief.docx` | Source brief (same logic, narrative form). |
| `CALCULATOR_v7.xlsx` | The real pricing logic — **fully reverse-engineered** (see §3). |
| `MT_Sales_Itinerary_AZE_GEO_ARM_3.docx` | Exact Sales Itinerary output format. |
| `MT_Final_Itinerary_WG3C.docx` | Exact Final (operational) Itinerary output format. |

Note: the `Invoice 32.pdf` and the hand-drawn itinerary-constructor sketch are referenced in the brief but were **not** in the folder. I worked from the invoice field list in §21 of your requirements. To match your real invoice 1:1, please add `Invoice 32.pdf`.

---

## 2. Confirmed scope (one-paragraph summary)

This is an **Incoming DMC operations system**, not a CRM. Core flow: Inquiry → Quotation/Sales Itinerary → Follow-up → Won → Reservation → Final Itinerary → Operations → Supplier confirmations → Invoice → Client payments → Supplier payments → Reservation P/L → Reports → Archive. A quotation is never a reservation until confirmed (then it auto-becomes **Won**). Everything is versioned and snapshotted; nothing financial is ever deleted; management reporting is in **USD** while supplier costs stay multi-currency. Interface and documents in **English** for this version. Platform: **cloud web app**, sized for **15+ users across Baku + Tbilisi offices**.

---

## 3. The pricing engine — decoded from CALCULATOR_v7

Your Excel is a single `GEO` sheet but the logic is clear and clever. Here is exactly how it works, so the software reproduces the *logic* (not the spreadsheet):

### 3.1 Inputs
- **Per-day service costs** entered in local currency (GEL in this sheet), columns = Day 1…9.
- **3 hotel options** (OPT1 / OPT2 / OPT3), each with its own per-day accommodation cost. These map to star tiers **4★eco / 4★ / 5★**.
- **Transport**: 4 vehicle classes (Sedan-Van / Sprinter / Midi / Bus), each a group cost.
- **Per-person services**: Lunch, Dinner, Museums, Water, E-Visa.
- **Group services**: Guide, Guide+Driver expenses, Other.
- **Single Supplement** cost per option (manual).
- **FOC/TL count** (0,1,2…).
- **Exchange rate** (GEL→USD).
- **Markup panel**: per pax-tier row, either **% markup** or **fixed $/pp markup** (with a "⚠ BOTH" warning if you fill both).

### 3.2 The math (per paying pax)
```
Hotel pp (USD)      = Σ(accommodation days) / 2 (double room) / exchange rate
Services pp (USD)   = Σ(lunch+dinner+museums+water+visa) / exchange rate
Group pp (USD)      = (transport + guide + guide/driver exp + other) / rate / pax
FOC distribution    = FOC_count × FOC_pp_cost / paying_pax
   where FOC_pp_cost = Hotel pp + Single Supplement + Services pp   (TL gets a single room)

NET cost pp = Hotel pp + Services pp + Group pp + FOC distribution
SELLING pp  = ROUNDUP( NET × (1 + %markup) )   — or —   ROUNDUP( NET + $pp markup )
```

### 3.3 The two clever rules I want to preserve
1. **Vehicle auto-selected by pax tier** — large groups use the Bus, 15 pax → Midi, 10/9/6 → Sprinter, 4 → Sedan. The "10-pax dual price" (Sprinter **and** Midi) is handled as two separate price rows. ✅ matches your brief §10.9 / Scenario 4.
2. **FOC costs land only on per-person items** (hotel, meals, museums, water, SS) and are spread across paying pax — group costs (transport/guide) do **not** grow because of the TL. ✅ matches §10.6.

I re-implemented the formulas in code and reproduced consistent numbers, so the engine is well understood.

### 3.4 How the flexible engine improves on the Excel **[SUGGESTION]**
- Pax tiers, labels, and vehicle-mapping become **editable data**, not fixed columns (supports `23+1`, `10+1 Sprinter` vs `10+1 Coach`, etc.).
- Costs come from the **supplier rate tables** (hotels, menus, landmarks, guides) with validity dates, instead of being typed each time — with the "rate missing/expired" warnings from §7.3.
- Each service is a **Service Line** flagged per-person vs group, and FOC-applicable yes/no — so FOC distribution is automatic and correct for any itinerary.
- Markup conflict, "sell < cost", "sale = 0" etc. become live validation warnings.
- Every calculation saves a **pricing snapshot** + version; **Recalculate** asks for new dates, pulls current rates, and creates a new version while keeping the old.

---

## 4. Document formats decoded

**Sales Itinerary** (commercial): header band (countries / days-nights / tour code / in-out) → day-by-day table (Day | Meals | Programme, hotels shown generically) → Package Includes / Excludes → **seasonal pricing tables** (Low/High season, columns OPT1 4★ / OPT2 5★, rows by pax tier + Single Supplement) → Hotel Options table ("or similar") → Important Remarks → Child Policy → office contacts/branding footer.

**Final Itinerary** (operational): flight band (arrival/departure, flight no, times) → dated day-by-day table with **durations** per activity → **Confirmed Hotels** table (per night, with rooming counts e.g. "4 TWN · 1 DBL · 2 SGL" + status) → **Guide info by country** → **Emergency contacts by country** → **Transport info** (coach company, model, seats, driver, tipping) → **Restaurant & Menu programme** (Date | Meal | Restaurant | full menu).

Both are clearly template-driven from the same itinerary data at different detail levels — exactly your "Sales vs Final" split. Brand is **MICE&Travel** (Baku + Tbilisi). I also note there's a MICE&Travel document-design skill available, which we can reuse to make the generated PDFs look premium.

---

## 5. Refined core data model

Your entity list in §28 is solid. My refinements:
- **Service catalog vs Service line**: separate the *reusable catalog item* (a landmark, a menu, a guide rate) from the *service line instance* on a quotation/reservation (carries snapshot cost, supplier, confirmation, visibility). This is what makes pricing flexible and snapshots reliable.
- **Pax tier / pricing option** as first-class editable entities under a Quotation Version (not columns).
- **Rate** entities (HotelRate, RestaurantMenu price, GuideRate, LandmarkFee) all share: validity start/end, currency, market/nationality, group/individual, active flag → one consistent "current rate lookup" service.
- **MoneyAmount** = {value, currency, fx_rate_snapshot, usd_value} reused everywhere so USD reporting is automatic.
- **Office** stamped on Service Line + visibility/permission layer for joint operations (private cost/notes hidden cross-office, Admin sees all).
- **Document** = template + data snapshot + generated file, so re-printing an old version is exact.

Full entity map will go into the prototype's data layer.

---

## 6. Edge cases & ambiguities I found (with proposed handling)

1. **Seasons inside one quote** — your Sales Itinerary shows Low *and* High season in one offer, but the calculator has no season concept. **[DECISION NEEDED]** Should one quotation auto-produce multiple season columns driven by hotel-rate validity, or are seasons separate calculations stitched into one document?
2. **Number of hotel options** — Excel supports 3 (4★eco/4★/5★); the sample Sales doc shows 2 (OPT1 4★ / OPT2 5★). **[DECISION NEEDED]** Default to 2 with the ability to add more, or always 3?
3. **"3rd pax reduction"** row exists in the Excel but is empty/manual. **[DECISION NEEDED]** Is triple-room reduction a real, used feature, and what's the rule?
4. **Hotel cost per-night vs per-stay** when a stay spans two rate periods — your §15.7 says calculate per night. ✅ Confirmed; engine will do nightly rating.
5. **Group vs individual hotel rate auto-switch at 10 rooms** (§15.11) — confirmed, with manual override.
6. **Child pricing** — Sales shows a *policy*; real cost depends on hotel rules. **[DECISION NEEDED]** For MVP pricing, do children get computed automatically from hotel child rules, or shown as policy text only with manual price adjustment?
7. **Reservation code generator** `WGN030726-2C` (partner + start date + #countries + suffix) — **[DECISION NEEDED]** confirm exact format and whether it must be unique/editable.
8. **Archive at +14 days** — confirmed; needs a daily scheduled job (we can automate this).
9. **Joint-office invoice split** — confirmed: one combined invoice by default, plus per-office report for internal reconciliation.
10. **FX rate source** — **[DECISION NEEDED]** manual entry, or pull daily from a source (e.g. central bank / API)? Snapshot is stored either way.
11. **Cancellation P/L** — confirmed model (supplier penalty in, partner penalty out, never deleted).
12. **Commission entered post-tour** flows into reservation P/L + commission report — confirmed.

---

## 7. Suggested improvements (separate from your requirements) **[SUGGESTION]**

- **Quote → Reservation diff view**: when converting, show what's still a placeholder ("4★ or similar", "Local lunch") so operations sees exactly what to confirm.
- **Rate freshness dashboard**: a "rates expiring in 30 days" widget so quotes never silently use stale prices.
- **Template library with "last used / win-rate"** so sales reuses what actually converts (lightweight, not lead-scoring).
- **One-click Recalculate-to-today** to refresh an old program before re-sending.
- **Attention engine** exactly as your §11.11 (unconfirmed services near arrival, payment gaps) — this is the single most valuable operational screen; I'd make it the default landing view.
- **Audit everything financial** (already in your §25) surfaced as a per-reservation history tab.

---

## 8. Recommended approach & technology

**Build sequence (agreed):** (1) this spec → (2) clickable design prototype of the whole system → (3) modular production build.

**For the prototype:** a single interactive web prototype (real screens, real navigation, sample data, working pricing math) you can click through and critique — cheap to change before we commit to the real engine.

**For the production app [SUGGESTION, to confirm later]:** a modern, maintainable web stack — a React/Next-style front end, a Postgres database (managed, e.g. Supabase/PlanetScale), role + office permissions, and template-based PDF/Word generation. Chosen so it's hostable in the cloud, multi-user, and maintainable by a developer you (or your wife) can work with. We finalize this only when the design is approved.

**Helpful connectors/skills found (for later phases, not MVP):** Stripe / PayPal / Qonto (payments & finance), PlanetScale (managed DB), Booking.com (hotel rates), and the MICE&Travel design skill for premium document output. None are needed to start; the architecture will leave room for them.

---

## 9. Open questions — please answer these before the prototype

**Pricing & quotation**
1. Seasons in one quote: auto multi-season columns, or separate calcs? (§6.1)
2. Hotel options per quote: default 2, expandable to 3+? (§6.2)
3. Is "3rd pax reduction" used, and what's the rule? (§6.3)
4. Child pricing in MVP: auto from hotel rules, or policy text + manual? (§6.6)
5. Markup default when neither % nor $ is set — fall back to a company-default %? If so, what %?

**Operations & coding**
6. Reservation code exact format + must it be editable/unique? (§6.7)
7. FX rates: manual or auto daily source? Which source/currencies? (§6.10)
8. Passenger import in MVP: manual only, or Excel import too? (brief §12.2)
9. Default markup tiers — should the system ship with your standard markup ladder (e.g. ~10–17% by group size as in the Excel), or start blank?

**Build & rollout**
10. Prototype depth: do you want **full breadth, shallow** (every screen, lightly), or **deep on the core flow first** (Quotation → Pricing → Reservation → documents), then expand? *(My recommendation: deep core flow first — it's where the value and the risk are.)*
11. Who maintains the production app long-term (you, your wife, a hired developer)? This affects how I structure the codebase and documentation.
12. Any hard constraint on where data is hosted (e.g. must stay in a specific country/region)?

---

## 10. Immediate next step

Once you answer §9 (even roughly), I'll: lock the spec to **v2 (confirmed)**, then build the **clickable prototype** starting with the core flow — Partner → Quotation → flexible Pricing engine → Sales Itinerary → convert to Reservation → Final Itinerary → Invoice — with your real document layouts.
