# P0-1 — Quotation 1–3 Hotel Options / "+ option" / "or similar": Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented.** No app code, schema, migration, dependency, or commit was made while producing this plan. Awaiting explicit owner approval and the decisions in §15.
**Inputs:** live inspection of `src/app/quote/QuoteClient.tsx` (531 lines), `src/app/quote/actions.ts` (save / version / convert / template), `src/app/quotations/QuotationsClient.tsx` (Convert button), `src/app/quotations/[id]/sales-itinerary/page.tsx`, `src/lib/quote/{build,snapshot,program,status,pipeline}.ts`, `src/lib/rates/resolve.ts` (via build), `src/app/reservations/costActions.ts` (`createDefaultCostLines`), `src/app/reservations/dayActions.ts` (`generateDaysFromSnapshot`), `src/lib/finance/visibility.ts`; plus `HANDOFF_TO_FABLE5.md` §8, `P0_ACCEPTANCE_CRITERIA.md` (P0-1), `PHASE_4_TO_IMPLEMENTATION_PLAN.md` §4.

---

## 1. Current Quotation module status (verified by inspection)

- **Routes/files:** builder `/quote` (`QuoteClient.tsx`, client) + `/quote/multi` (multi-country variant); pipeline list `/quotations` (`QuotationsClient.tsx` — status changes, follow-up/validity, **Convert →** button); document `/quotations/[id]/sales-itinerary` (server page, print-to-PDF).
- **Hotel selection today:** `stays: UIStay[]` — **one hotel per stay** (`hotelId` from catalogue or `MANUAL` + typed name, nights, board, optional manual per-night prices SGL/DBL-suppl/EXB + currency, `useManual` override). "+ Add stay" adds another consecutive stay; check-ins are chained from the start date.
- **"Hotel option" behavior today: none.** No alternatives per stay. (The "+ Add pax option" button is *pax tiers*, unrelated.)
- **Pricing:** `buildQuoteHotels(stays…)` resolves every night per stay (catalogue newest-wins / manual / none-with-warning; stop-sale flags), feeds the verified engine (`hotelAgg`, `netCost`, `sell`, `sellLocal`, `marginPct`, overrides `t<i>`, FOC leaders, multi-currency FX, sale currency USD/EUR).
- **Sales Itinerary output:** Accommodation table prints `{hotelName} <or similar>` — **"or similar" is hard-coded on every stay**; remark "Hotels shown as 'or similar'; final hotels confirmed in the operational itinerary upon booking." Prices = per-pax-tier sale price only; **no nets, costs, or margins** (names-only inclusions).
- **Snapshot/version/recalculate:** save freezes `{startDate, market, stays, checkIns, lines, fx, leaders, tiers, overrides, nights, hotelAgg, results, warnings, saleCurrency, countries, halalFriendly, program, savedAt}`. Recalculate = `saveQuotationVersion` (new row, same chain, old version kept). `parseSnapshot()` loads it back tolerantly — **but `coerceStay()` rebuilds each stay with a fixed field list, silently dropping unknown keys** (critical for P0-1 — see §5). Templates (`program_template` + versions) reuse the same snapshot shape.
- **Convert → reservation:** `convertToReservation` checks `canConvert` + stop-sale, inserts a reservation **copying the whole snapshot**, sets quotation → WON (race-guarded). Downstream, `createDefaultCostLines` drafts hotel cost lines from `snapshot.stays` + `snapshot.nights`, and `generateDaysFromSnapshot` fills `itinerary_day.hotel` from `stays[i].hotelName`.

## 2. P0-1 scope

- Each stay supports **1 lead hotel + up to 2 alternates (max 3 options total)** via a **"+ option"** control; alternates removable; **"make lead"** swap.
- Per-stay **"or similar" toggle** (default ON — today's behavior); when OFF the Sales Itinerary prints the exact hotel name(s) without "or similar".
- **Pricing stays exactly as today: the lead hotel prices the quote.** Alternates are a commercial presentation layer (owner decision D1 confirms).
- Sales Itinerary accommodation row lists the options: **"Wyndham Baku / Hilton Baku / Marriott Baku *or similar*"**.
- Snapshot/version/recalculate carry the options; **old quotes without options open and price identically** (back-compat).
- Convert-to-reservation: when a stay has alternates, the operator **picks the confirmed hotel** (§7); the quotation snapshot keeps all options (history).
- **Out of scope:** per-option pricing/delta display (P1), `/quote/multi` builder (D6), Sales-Itinerary "Generate" button + quote header fields (separate P1 items), any schema change.

## 3. Business rules (aligned with HANDOFF §8)

- **Lead vs alternate:** the lead is the hotel the price is calculated from (today's single hotel). Alternates are same-category "or similar" equivalents offered commercially; they carry **no price of their own** in P0-1.
- **"Or similar" to the client:** the existing wording stays; it now follows the full option list. Toggle OFF ⇒ names print as fixed (for partners requiring exact hotels).
- **Options affect price?** No — presentation-only under the lead-driven package price (D1). The verified engine, tiers, margins, overrides are untouched.
- **Manual override:** unchanged — lead stay's manual prices work as today. Alternates may be catalogue picks **or a typed name** (no rate needed — they are not priced; D3).
- **Missing/expired rate:** unchanged for the lead (existing per-night warnings/stop-sale logic). Alternates produce **no rate warnings** (not priced); the builder shows a passive note "alternates are not priced — the lead drives the price".
- **Recalculate:** new version re-prices the **lead** at current rates as today; options ride along in the new snapshot; old version keeps its options (versioning rule preserved).
- **Quote → WON / reservation:** conversion still flips status to WON and freezes everything. The **picked** hotel becomes the operational hotel; supplier penalty/cancellation rules unaffected.
- **Copied into the reservation:** full snapshot (as today) **plus** the pick result — the reservation snapshot's `stays[i]` identity (hotelId/hotelName) becomes the picked hotel; original options retained under the stay for audit.
- **Stays only in quote/Sales Itinerary:** the alternates list as a *commercial offer*; operationally the reservation works with the single confirmed hotel (Final Itinerary = real hotels, per the Sales≠Final rule).

## 4. Pricing logic (per hotel option)

| Aspect | Lead option | Alternates (P0-1) |
|---|---|---|
| Data source | as today: catalogue rates via `ratesByHotel` or manual per-night prices | catalogue identity (id+name) or typed name only |
| Rate resolver | `buildQuoteHotels` per-night newest-wins — **unchanged** | **not resolved** (not priced) |
| SGL/DBL-suppl/EXB, board | unchanged | n/a |
| Market/validity, stop-sale | unchanged (stop-sale still blocks convert) | n/a |
| Currency/FX/rounding | unchanged (sale ccy USD/EUR, round-up to cent) | n/a |
| Margin impact | none — engine inputs identical to today | none |
| Manual override | unchanged | n/a |

**No pricing formula changes.** Regression guard: a quote whose stays have no alternates must produce byte-identical `results` to today (unit-tested).

## 5. Data model / snapshot strategy — **no migration needed** ✅

- **Current storage:** `quotation.snapshot` / `reservation.snapshot` JSONB; `program_template(.snapshot)` same shape. Options fit entirely in JSONB ⇒ **no DB migration, no schema change.**
- **Proposed shape (additive, per stay):**
  ```json
  stays[i] = { ...existing fields...,
    "alts": [ { "hotelId": "uuid-or-empty", "hotelName": "Hilton Baku" } ],  // 0–2 entries
    "orSimilar": true                                                        // default true
  }
  ```
  Existing stay fields **remain the lead** — `buildQuoteHotels`, `createDefaultCostLines`, `generateDaysFromSnapshot` read them without any change.
- **Critical back-compat fix (found in inspection):** `parseSnapshot → coerceStay()` (snapshot.ts) rebuilds stays with a fixed field list and would **silently drop `alts`/`orSimilar`** when a saved quote is reopened for editing/recalc. `SnapStay` + `coerceStay` must be extended to carry the two new fields tolerantly (bad data coerced to `[]`/`true`, max 2 alts, names length-capped). Without this, options would survive save→document but be lost on save→edit→save.
- **Backward compatibility:** absent fields = exactly today's behavior (single hotel + "or similar"). Old quotes/templates open, price, render, convert identically. Reservation-side consumers ignore unknown stay keys (verified: they destructure specific fields).
- **Conversion pick storage:** in the **reservation** snapshot only — picked alt swaps into `stays[i].hotelId/hotelName`; the original lead is preserved as `stays[i].alts` entry (so the full option set stays visible in history), plus `stays[i].confirmedHotel: true` marker. The **quotation** snapshot is never modified.

## 6. Sales Itinerary behavior

- Hotel cell: `Lead / Alt 1 / Alt 2` joined with " / ", followed by the existing muted **"or similar"** suffix **only when `orSimilar !== false`**.
- The child-policy remark line ("Hotels shown as 'or similar'…") renders only if **at least one** stay has `orSimilar` on (otherwise it would contradict fixed-hotel quotes).
- **Prices:** unchanged — package price per pax tier only; **no per-option prices** (D1); **no internal cost/net/margin** (already the case — names-only inclusions verified).
- **Print/PDF:** same print CSS path; the options list is plain text in the existing table cell — no layout change.
- **Empty/missing:** stay without alternates renders exactly as today; empty `stays` keeps the current "No accommodation" row.

## 7. Reservation conversion behavior

- **Convert button (QuotationsClient):** if **any stay has alternates**, open a small **"Confirm hotels" modal** first: one row per stay — radio choice among lead + alternates (lead pre-selected). Confirm → `convertToReservation(quotationId, picks)` where `picks[i]` is the chosen option index. If **no stay has alternates ⇒ no modal**, exact current one-click behavior.
- **Action (`convertToReservation`):** new **optional** `picks` parameter (absent = lead everywhere, fully back-compat). Server-side: validate pick indexes against the quotation's own snapshot (never trust free-form client hotel data), build the reservation snapshot with the picked identity per §5, insert as today. Stop-sale check, WON transition, race guard, office/tenant inheritance — all unchanged.
- **After conversion:** `generateDaysFromSnapshot` fills day plans with the **picked** hotel name; `createDefaultCostLines` drafts the hotel cost line with the picked hotel's name and supplier link. **Cost amounts remain the lead-priced nights** (the quoted/frozen price); if the confirmed hotel's actual supplier cost differs, that is exactly what the existing **cost-sheet reconciliation (expected vs actual + variance reason)** is for. *(Re-resolving rates for the picked alt = optional P1 enhancement, not P0.)*
- **"Or similar" after conversion:** the reservation has one confirmed hotel; Final Itinerary prints real hotels (unchanged); the Sales Itinerary document of the WON quote keeps its options for history.

## 8. Role / security rules

- **Sales Itinerary (client-facing):** verified — it serializes names, dates, board, tier sale prices only; options add **names only**. No net/cost/margin/supplier-rate data is or will be in the payload.
- **Builder (`/quote`):** shows net/margin as today to whoever can open it — **unchanged by P0-1** (no new finance data added; builder access rules are out of scope and not modified).
- **Admin/Master/Finance vs Regular/Supervisor:** no role-gated data is involved in options themselves (hotel names are operational). P&L/profit gating (`canSeeProfit`) untouched everywhere.
- **Conversion modal:** shows hotel names only — no prices, no costs.
- **No new client payload risks:** options live in the same snapshot the builder/document already load.

## 9. UI design (consistent with Karven UI)

- **Placement:** inside each stay card in "Itinerary (hotels)", under the existing hotel row: a compact **"Alternatives (or similar)"** strip — each alternate as a chip/row: catalogue `Sel` (same options list + manual name input when off-catalogue), **"make lead"** (swaps alt ↔ lead identity; pricing follows the new lead immediately — visible in the live tiers), **✕ remove**.
- **"+ option" button:** dashed-border style (same as "+ Add stay"), hidden when the stay already has 2 alternates ("max 3 hotel options" hint).
- **"or similar" toggle:** small checkbox per stay next to the alternatives strip, default checked; label "print 'or similar'".
- **Lead marking:** the existing hotel select stays visually primary; a small `LEAD` badge; alternates show a muted `ALT` badge.
- **Warnings:** existing per-night chips stay on the lead only; passive slate-colored note "alternates are not priced — the lead hotel drives the price". No new amber/red states (alternates can't have rate warnings).
- **Modal (convert):** standard white card, per-stay radio rows, Confirm/Cancel; lead pre-selected.
- **Mobile:** chips wrap; nothing new beyond existing Tailwind patterns.

## 10. Files likely affected (when approved)

**Quotation UI (edit):**
- `src/app/quote/QuoteClient.tsx` — `UIStay` + alternatives strip, "+ option", or-similar toggle, make-lead swap; snapshot save includes the new fields. *(Pricing hookup untouched: `apiStays` mapping unchanged.)*

**Snapshot lib (edit):**
- `src/lib/quote/snapshot.ts` — `SnapStay` + `coerceStay` carry `alts` (≤2, coerced) + `orSimilar` (default true).

**Sales Itinerary (edit):**
- `src/app/quotations/[id]/sales-itinerary/page.tsx` — options join in the hotel cell; conditional "or similar" suffix + remark line.

**Conversion (edit):**
- `src/app/quote/actions.ts` — `convertToReservation(quotationId, picks?)` (validated server-side; back-compat default).
- `src/app/quotations/QuotationsClient.tsx` — "Confirm hotels" modal when alternates exist.

**Tests (new/extend):**
- `src/lib/quote/snapshot.test.ts` — round-trip of `alts`/`orSimilar`; junk coercion; old-snapshot defaults.
- new `src/lib/quote/hotelOptions.test.ts` (pure helpers if extracted: option list formatting for the document, pick application to a snapshot) — incl. **regression test: lead-only stays produce identical engine input/results to today**.
- conversion pick test (pure part of pick-application).

**NOT touched:** `src/lib/pricing/*` (engine), `src/lib/quote/build.ts` (resolver), `src/lib/rates/resolve.ts`, `costActions.ts` / `dayActions.ts` (they automatically use the picked identity via the snapshot), `quote/multi` (D6). **No migration files.**

## 11. Test plan

1. **Snapshot shape:** `alts`/`orSimilar` round-trip through `parseSnapshot`; >2 alts truncated; junk → `[]`; missing → `[]`/`true`; names capped.
2. **Pricing regression:** stays without alts ⇒ `buildQuoteHotels` input and `results` **identical** to current behavior (fixture comparison); stays with alts ⇒ engine input contains **only the lead** (alternates never reach the engine).
3. **Recalculate/version:** version-save payload retains options; `nextVersion` chain unaffected.
4. **Sales Itinerary rendering (pure formatting helper):** 1 option ⇒ "X *or similar*"; 3 options ⇒ "X / Y / Z *or similar*"; `orSimilar:false` ⇒ no suffix; remark-line visibility rule.
5. **Conversion:** pick application — picked alt becomes `stays[i]` identity, former lead lands in `alts`, all options retained; invalid pick index rejected; no picks param ⇒ lead (back-compat); quotation snapshot unmodified.
6. **Role/security:** document payload contains no net/cost/margin fields (existing behavior asserted in the formatting test fixtures).
7. **Missing/expired rate:** lead warnings unchanged (existing tests stay green); alternates generate none.
8. **Manual override:** lead manual prices unchanged (existing build tests); alternate with manual *name* only saves/renders.
9. Baseline **313 tests stay green**; `npm run build` green.

## 12. Browser / manual verification plan (staging, paired vs `DMC_Quotation_Screen.png`)

Screenshots under `prototype_audit/screenshots/app/`:
1. `quote_hotel_options_single_p0.png` — builder, stay with lead only (unchanged look, price sanity vs a pre-change value).
2. `quote_hotel_options_multi_p0.png` — stay with 3 options + LEAD/ALT badges; live tier prices **identical before/after adding alternates**.
3. `quote_hotel_options_orsimilar_p0.png` — or-similar toggle off/on states.
4. `sales_itinerary_options_p0.png` — client-facing doc: "A / B / C or similar" row; no cost data.
5. `quote_convert_pick_p0.png` — convert modal; then the created staging reservation: day plan + hotel cost line show the picked hotel. *(Safe on staging: creates one test quotation + one reservation; both remain as fixtures or can be cancelled-not-deleted per business rules — owner call.)*
6. Reopen a **pre-P0-1 quotation** (e.g. the WINGON fixtures) — renders/prices identically (back-compat check).

## 13. Acceptance criteria (PASS/FAIL — mirrors P0_ACCEPTANCE_CRITERIA.md P0-1)

- [ ] Builder supports up to 3 hotel options per stay with "+ option" and lead designation.
- [ ] A stay with only a lead **prices identically** to today (regression guard; engine untouched).
- [ ] Sales Itinerary renders option names + "or similar" (e.g. "Wyndham Baku / Hilton Baku / Marriott Baku — or similar"); toggle-off prints fixed names.
- [ ] Pricing tiers (labels, margin, override, multi-currency) unchanged; lead drives the price.
- [ ] Convert lets the operator pick the confirmed hotel when alternates exist; the picked hotel appears on the Final Itinerary day plan + hotel cost line.
- [ ] Saved snapshot retains all options; old single-hotel quotes open/price/convert unchanged; editing a saved options-quote does not lose options (coerceStay fix).
- [ ] No net/cost/margin leak in the Sales Itinerary; no role-visibility change anywhere.
- [ ] `npm test` — all 313 existing tests green + new tests; `npm run build` green.
- [ ] Paired screenshots captured; owner smoke test (build 3-option quote → doc → convert → check Final Itinerary) signed off.
- [ ] No schema change, no migration, production untouched, no dependency, no secrets.

## 14. Rollback plan

- One commit → `git revert` removes UI/render/action changes. **No migration rollback — there is no migration.**
- Data written meanwhile (snapshots containing `alts`/`orSimilar`) is **inert after revert**: `coerceStay` (reverted) drops the fields on next edit; document/pricing/conversion read paths ignore unknown keys. No cleanup required.
- Converted test reservations follow the normal rule: cancelled, never deleted.

## 15. Risks & owner decisions needed (before implementation)

- **D1 — Pricing model:** alternates are **presentation-only under the lead-driven package price** (recommended; engine untouched) — or do you want per-option indicative prices in P0? *(Recommendation: P1 toggle, not P0.)*
- **D2 — Conversion pick:** modal **mandatory** when alternates exist (recommended), or skip modal and always convert with the lead (operator edits hotel later on the card)?
- **D3 — "Or similar" without rates:** allow alternates as catalogue picks **or plain typed names** with no rate (recommended — they are unpriced), or catalogue-only?
- **D4 — Cap:** max 3 options per stay (lead + 2) — confirm.
- **D5 — Same-category enforcement:** none in P0 (operator judgment; prototype implies same star category) — confirm, or require matching star category from the catalogue?
- **D6 — `/quote/multi` builder:** out of scope for P0-1 (options only in the main builder) — confirm.
- **D7 — Staging conversion test:** OK to create one throwaway quotation + convert it on staging for §12.5 (kept as fixture or cancelled afterwards)?
- **Risks:** medium overall — pricing-adjacent but engine-isolated by design; the two real risk points are the `coerceStay` back-compat fix (mitigated by round-trip tests) and the conversion pick application (mitigated by server-side validation + pure-function tests + the existing one-reservation-per-quotation race guard).

## 16. Final recommendation

**Implement the minimal safe, no-migration version:** presentation-only alternates in snapshot JSONB (D1), lead-drives-price with a regression guard, per-stay or-similar toggle, conversion pick modal (D2), `coerceStay` back-compat fix — exactly the §10 file set, nothing in the pricing engine or resolver.
**Defer to P1:** per-option indicative pricing/delta, re-resolving supplier cost for the picked alternate at conversion, "Generate Sales Itinerary" builder button, quote header fields (tour code / order type / airports), `/quote/multi` options, star-category matching from the catalogue.

---

**HARD STOP.** Plan only — no app code, schema, migration, dependency, commit, or production access. Awaiting your approval and decisions D1–D7 before any implementation. This is the last P0 item; nothing further will start without your explicit go.
