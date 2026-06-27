# Calculator Insights — cross-analysis of 5 pricing models

*24 June 2026. Compared: our `CALCULATOR_v7`, our `NEW Calculator UPD April 2026`, Turkish `QUOTATION_1`, Turkish `Kopya KOTASYON ŞABLON`, Japanese `Tuareg - GKJT v3`. Partner calculators are NOT ours — used here only as inspiration. Confirmed requirements vs **[IDEA]** suggestions are kept separate.*

---

## How each one works (one line)

- **CALCULATOR_v7 (ours, old):** per-day cost grid, flat DBL PP, vehicle-by-pax, FOC distribution, %/$ markup. Simple but rigid; no validity, no proper triple.
- **NEW Calculator April (ours):** normalized rate DB (`Referance List`) → VLOOKUP; hotel = Single + Double-Supplement; per-country (AZ/GE/AM) price split; VAT toggle; FOC + SGL supp per tier. Much better structured; triple column broken (#REF).
- **QUOTATION_1 (Turkish):** day×component grid with **separate Mini/Midi/Bus columns** (transport, parking, free-room each per vehicle); PP vs PG totals; pax table cost = PP + PG/pax; **multi-currency museum sub-calculator** (EUR→TL→USD, discount %).
- **KOTASYON (Turkish):** **code-driven** — type a short code, `LOOKUP` autofills name/SS/DBL-pp/type/city from one 700-row master list (`liste`) covering hotels, museums, guides, restaurants; pax-tier columns auto-activate; per-line TL→USD conversion; output sheets `TEKLIF-1/2`; macros.
- **Tuareg GKJT (Japanese):** **universal service-line ledger** — every row is `Total = Pax × Units × Unit Price`, any type (hotel, bus, ferry, entrance, activity, flight); `Co-Companies` (supplier) per line; **optional excursions as separate modules with their own Cost / Sales / Profit**.

---

## Patterns that appear in (almost) all → high confidence for our design

1. **Everything is a coded line referencing a master rate list.** (KOTASYON, NEW April) → confirms our **Suppliers module + Service catalog** feeding the engine.
2. **Per-person vs per-group split is fundamental** — handled by separate columns (QUOTATION_1) or by Pax=1 for group items (Tuareg). → our Service Line carries a per-person/per-group flag.
3. **Pax-tier table: cost = PP + PG/pax, vehicle auto-by-tier.** (v7, QUOTATION_1, KOTASYON) → already in our engine.
4. **Multi-currency per line, converted to a base.** (NEW April, KOTASYON, QUOTATION_1) → our MoneyAmount + FX snapshot.
5. **FOC / free-room as an explicit group line.** (v7, QUOTATION_1) → our FOC logic.

---

## Best ideas worth STEALING  **[IDEA — to confirm]**

1. **Universal service-line formula `Pax × Units × Unit Price` (from Tuareg).** Adopt as the single internal engine: hotels (pax×nights×rate), buses (1×days×rate), entrances (pax×1×fee), guides (1×days×rate) — all the same shape. It reproduces every other calculator and is the cleanest, most flexible base. *Strongly recommend.*
2. **Code-driven fast entry (from KOTASYON).** Operator types a short code (or searches) and the rate/name/type/city autofills from the catalog. Massive speed + fewer typos. → build search-as-you-type on the Suppliers catalog.
3. **Optional excursions as add-on modules with their own Cost / Sale / Profit (from Tuareg).** Real tours have OPT days and upsells. Let a quotation carry optional services priced separately, each showing its margin, includable per booking. *Recommend — not in our spec yet.*
4. **One unified catalog with a TYPE field (from KOTASYON `liste`):** hotels, restaurants, guides, museums, transport in one searchable list with type tags — instead of fully separate silos. (We can still show them as separate modules in UI but share one rate model underneath.)
5. **Granular group-cost lines (from QUOTATION_1):** parking, tips, water, free-room as distinct lines per vehicle — better cost accuracy and clearer P/L than lumping into "other".
6. **Per-supplier tag on every line (`Co-Companies`, from Tuareg):** ties each cost to its provider → powers supplier P/L, joint-office split and supplier-payment tracking for free.
7. **Combined-ticket + group-discount handling (from QUOTATION_1 museums):** EUR/TL parity, a discount % on the museum block, combined tickets — matches our Combined-Ticket mini-module; add an optional per-block discount field.
8. **Soft-validation counters (from KOTASYON COUNTBLANK/ISTEXT):** live "X fields missing / unfilled" indicators → our warnings engine.

---

## What our engine should be (synthesis — better than any single one)

> **Universal service-line engine (Tuareg) + coded master rate catalog with type tags & validity (KOTASYON + NEW April) + hotel rate model Single+DoubleSuppl+ExtraBed (NEW April, for correct DBL PP / DBL+EXB cost) + per-tier %/$ markup & vehicle-by-pax (v7) + optional-excursion modules with their own P/L (Tuareg) + multi-currency→USD snapshots + live validation.**

This keeps client-facing pricing simple (DBL PP + Single Supplement, as confirmed) while the engine underneath is one clean, auditable line model that handles hotels, meals, transport, guides, entrances, FOC, optional tours and joint-office supplier splits uniformly.

## Carry into the build
- Confirmed earlier: hotel = Single + Double Supplement (+ Extra Bed for DBL+EXB cost); sell as DBL PP + Single Supplement; 3rd pax at DBL PP; children off whole program (default −10% / −20%, adult 11+, configurable — supersedes the earlier 20/30/12); no separate TRPL.
- New **[IDEA]s to confirm with Ertoghrul:** (a) universal line model, (b) code/search fast entry, (c) optional-excursion modules with own profit, (d) per-supplier tag on lines, (e) granular group-cost lines, (f) per-block discount.

---

## 6th calculator — `EU13BKN - 13D10N Balkans(Winter)` (Turkish partner, analysed 25 Jun 2026)

Multi-country European tour (HU→HR→BA→ME→SI→IT, 9 countries, 13D/10N, winter). 5 sheets: `qot` (the calc) + reference lists `hotels`, `lunch`, `dinner`, `entrance`.

**How `qot` computes (verified by reading formulas):**
- Four side-by-side blocks: **HOTELS** (per night: city, hotel, **DBL/PP flat per-person nightly rate**, S.S single-supplement, **board bb/hb**), **LUNCH** (day/city/rate), **DINNER** (day/city/rate), **MUSEUMS** (day/place/rate). Each block SUMs to a per-person total: hotels ΣD=570, lunch ΣJ=140, dinner ΣO=165, entrances ΣT=10.
- **`p.p toplam` = 570+140+165+10 = 885** = total per-person variable cost (hotel+meals+entrances), CONSTANT across pax tiers.
- **Group costs:** vehicle `araç` 9500 + guide `rehber` 2750 = `genel gid` 12250; + `free gider` 0 + **`viya kar` (profit) 2000** → `toplam` **14250** = total group cost INCLUDING a fixed lump profit.
- **Pax tiers** 10+1,15+1,20,25,30,35,40: `Araç+Rehber p.p` = 14250 / pax (decreases with size); `Otel+Rest+Müze p.p` = 885 (flat); `Toplam` = sum → e.g. 10+1 = 2310, 40 = 1241.25 pp. Final table = **DBL PER PERSON** per tier + **SINGLE SUPPLEMENT = Σ per-night S.S** (0 here, unfilled).
- Child: 0–2 free/no bed; **3–11 = −20% + extra bed; 12+ adult + extra bed**. `+1` = FOC leader. `km` distances tracked (2548). Hotel-detail auto-fill had **#REF!** errors (Excel fragility).

**NEW mechanics worth adopting (separate from confirmed) [IDEA]:**
1. **Hotel input MODE B = flat per-person nightly rate + board type (BB/HB)** — different from our Caucasus Single+DoubleSupplement model. The `hotels` ref sheet is all flat per-person rates + BB/HB. → engine should support **two hotel-cost input modes** (Single+DblSuppl+ExtraBed *or* flat PP + board), normalised internally. (Their flat mode loses the single supplement — a weakness; our model is richer, but partners/destinations like the Balkans quote flat.)
2. **Board type per hotel-night (BB/HB/FB)** explicit and mixed night-to-night, linked to whether dinners are separately costed (HB nights = dinner included). → tie hotel board to the meal plan.
3. **4th markup style = fixed total-group profit amount** (`viya kar` 2000 added to group cost, spread per pax → margin shrinks as group grows). Our engine has %pp / $pp / manual-override → add **"fixed amount on the whole group"** as a 4th markup mode (with the BOTH-method warning extended).
4. Minor: optional **km/distance per leg** field (sanity-check transport); **vehicle commission** line (`Aracı Kom`).

**DECISIONS (25 Jun 2026, Ertoghrul) — engine enhancement queue (apply when next revising the engine; group as "engine v5"):**
- ✅ ADOPT **board type per hotel-night (BB/HB/FB)**, linked to whether breakfast/dinner is already in the hotel (avoid double-charging meals).
- ✅ ADOPT optional **"distance (km)" reference field per transport leg** — non-calculating; price stays manual; full km×rate auto-pricing = v2. See [[transport-pricing-v2]].
- ⏳ STILL PENDING (not yet decided): **flat per-person nightly hotel rate** as a 2nd hotel input mode; **fixed total-group markup** as a 4th markup style. Re-raise with Ertoghrul.

**Strongly VALIDATES our existing design (no change needed):**
- Per-person items flat across pax + group items ÷ pax (our universal per-person/per-group split) — exactly this sheet's structure.
- **Single supplement = Σ per-night single supplements** — matches our hotel model.
- FOC "+1" leader convention; group cost ÷ paying pax.
- Seasonal entrance pricing (Acropolis summer 20/winter 10; Plitvice 5 date-bands), **free-admission days** (Acropolis free days list), **multi-currency** entrances (kn/Croatian) — exactly our Landmarks seasonal + open/free-day + multi-currency design. Winter context = fewer/closed museums + HB hotels → reinforces seasonality + closed-day logic.
- Configurable child % (here 20%, vs our 10/20 default) — reinforces "configurable".
- #REF! fragility → our app removes this class of error.
