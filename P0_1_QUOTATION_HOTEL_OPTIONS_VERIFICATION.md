# P0-1 — Quotation Hotel Options / "+ option" / "or similar": Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all acceptance criteria met (detail below).
**No secret value appears anywhere in this file or in any artifact of this batch.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` |
| Latest commit before this work | `2da42f0` (feat: add operational summary header to reservation card) |
| Modified (uncommitted) | `quote/QuoteClient.tsx` (+57/−2: alternatives strip, "+ option", make-lead, or-similar toggle) · `lib/quote/snapshot.ts` (+9: SnapStay/coerceStay carry alts+orSimilar) · `quotations/[id]/sales-itinerary/page.tsx` (+7/−2: options render) · `quote/actions.ts` (+17/−1: picks param) · `quotations/page.tsx` (+9/−1: names-only stay_options) · `quotations/QuotationsClient.tsx` (+52/−1: Confirm-hotels modal) |
| New (untracked) | `lib/quote/hotelOptions.ts` (pure helpers) · `hotelOptions.test.ts` (18 tests) · plan + this report |
| Committed | **Nothing** — per owner instruction |
| Schema change / migration | **No / No** (options live in existing `snapshot` JSONB) |
| Pricing engine / rate resolver / build.ts | **Untouched** — verified: `git diff --name-only -- src/lib/pricing src/lib/rates src/lib/quote/build.ts` is **empty** |
| Production touched | **No** — all work on staging `gkdevhytpemrziqxzyeq` |
| Dependency added | **No** |

## 2. Owner decisions applied

- **D1** presentation-only alternates; lead drives the price; no per-option prices/deltas; no engine/formula/FX/rounding/tier changes. ✅
- **D2** mandatory "Confirm hotels" modal when alternates exist; one-click convert preserved otherwise. ✅
- **D3** alternates = catalogue picks **or** typed names; unpriced; no rates required. ✅
- **D4** cap: lead + 2 alternates (UI hides "+ option" at max; coercion truncates >2). ✅
- **D5** no star-category enforcement. ✅
- **D6** `/quote/multi` unmodified (verified — no diff; build+types green). ✅
- **D7** one staging audit quotation created and converted (see §8). ✅

## 3. Behavior implemented

Builder: per-stay **Alternatives** strip with LEAD/ALT badges · "+ option" (max 2 alts, "max 3 hotel options" hint) · alternates from catalogue or typed name · **make lead** swap (new lead reprices via existing engine behavior; former lead becomes an alternate) · ✕ remove · per-stay **print "or similar"** checkbox (default ON) · passive note "Alternates are not priced — the lead hotel drives the price."
Sales Itinerary: hotel cell prints `Lead / Alt1 / Alt2` + muted "or similar" only when the stay's flag is ON; the "Hotels shown as 'or similar'…" remark renders only if ≥1 stay prints it.
Conversion: modal (names only) → `convertToReservation(id, picks)`; picked hotel becomes the reservation stay identity; full option set (incl. former lead) + `confirmedHotel: true` retained in the reservation snapshot; quotation snapshot untouched.

## 4. Pricing safety

- Engine input mapping (`apiStays` → `buildQuoteHotels`) unchanged; `alts`/`orSimilar` never reach it (unit-tested: identical `hotels`/`nights`/`warnings` with and without alts).
- **Live browser regression:** tier sale prices before adding 2 alternates `[671.96, 720.78, 969.94, 1,013.85]` = after — **identical** (PASS).
- Converted reservation's `snapshot.results` **identical** to the quotation's (SQL-verified `results_identical = true`).
- Alternates produce no rate warnings ("✓ Every night priced from the catalogue" banner stayed green with alts present).

## 5. Snapshot / coerceStay safety

- `coerceStay` now carries `alts` (max 2, junk dropped, names trimmed + capped at 120) and `orSimilar` (default true) — the pre-existing silent-drop hazard is closed and covered by round-trip tests (save → reopen → save stable).
- Old snapshots default to `[] / true` — behavior byte-identical to before (existing snapshot tests untouched and green).
- Reopen check (live): saved options quote reopened via `/quote?from=…` → **2 ALT badges, or-similar checked, typed alternate value present**. ✅

## 6. Conversion — server-side validation

- `picks` validated inside pure `applyPicksToSnapshot` against the quotation's **own** snapshot: non-integer / negative / out-of-range indexes **throw** (unit-tested); client hotel names never trusted (modal sends indexes only).
- Quotation row never updated with picked data (SQL-verified: quote stay0 still lead + original alts after conversion); `canConvert` / stop-sale / WON race guard unchanged; no picks + no alts ⇒ snapshot copied exactly as before (back-compat path).

## 7. Role / security

- Independent review (sub-agent): **PASS** on all checks — pricing isolation, snapshot safety, conversion safety, leak-free payloads, `/quote/multi` unaffected.
- `/quotations` still strips the snapshot from the client payload; the new `stay_options` carries **hotel names only**; the modal shows names only.
- Sales Itinerary payload scanned live: no "margin / net / markup / cost" strings. Client-facing doc = names, dates, board, tier sale prices — as before.

## 8. Staging audit fixture (D7 record)

| Item | Value |
|---|---|
| Quotation | `AUDIT-P01 Hotel Options Test` · id `9b6c5f04-b2a1-4732-bf44-08aa529774d5` · partner "AUDIT-P01 Partner" · now status **won** |
| Reservation | code **R-260702-ADF0** · id `4d6626d7-…be35` · status **option** · created via the modal with the **typed alternate picked** |
| Verified on the reservation | picked hotel became stay identity (`hotelId:""` off-catalogue); former lead + other alt retained in `alts`; `confirmedHotel:true`; "Draft from quotation" cost line = "Accommodation — <picked hotel> (2 nts…)"; "Generate skeleton" day plan hotels = picked hotel on both nights |
| Disposition | **Left as staging fixtures** (not cancelled, not deleted) — useful for future rechecks; say the word to cancel the reservation per the normal rule |
| Cosmetic note | the typed alternate's name reads `Episode TGrand AUDIT Palacebilisi 4*` — my QA script typed into the middle of the pre-filled field (script artifact, **not an app bug**; the flow itself is proven). Can be renamed on request |
| Other fixture changes | none; nothing deleted; AUDIT-VISUAL-001 untouched this batch |

## 9. Tests & build

| Check | Result |
|---|---|
| `npm test` | ✅ **331 passed / 42 files** (baseline 313 + **18 new** in `hotelOptions.test.ts`; nothing removed/weakened) |
| New tests cover | alts coercion (junk/truncation/caps) · orSimilar default · snapshot round-trip incl. double round-trip stability · old-snapshot defaults · **pricing regression (engine input identical with/without alts)** · doc formatting (1 & 3 options, orSimilar off, remark rule) · security (no finance keys) · picks (default lead, alt swap + history, typed alt, invalid indexes rejected, input snapshot not mutated) |
| `npm run build` | ✅ Compiled, TypeScript passed, all quote/quotations routes generated |

## 10. Browser / manual verification (staging)

1. **Single option** — default builder unchanged; baseline prices captured. `quote_hotel_options_single_p0.png`
2. **2–3 options** — "+ option" ×2, catalogue + typed alt, LEAD/ALT badges, max-3 hint; **prices identical** (§4). `quote_hotel_options_multi_p0.png`
3. **Or similar** — toggle OFF captured, then restored ON; per-stay flags save/reopen correctly. `quote_hotel_options_orsimilar_p0.png`
4. **Sales Itinerary** — "Episode Tbilisi 4* / Episode Tbilisi 4* / <typed alt> *or similar*" row renders; other stays single-hotel as before; no internal figures. `sales_itinerary_options_p0.png`
5. **Convert** — modal appeared with per-stay radios (lead pre-selected), alternate picked, "Converted → reservation created (Won)". `quote_convert_pick_p0.png`
6. **Reservation** — day plan + cost line use the picked hotel (§8).
7. **Back-compat** — pre-P0-1 quotation `Azerbaijan 4N Classic (AUDIT)` sales-itinerary renders unchanged (single hotel + "or similar").

## 11. Acceptance criteria (PASS/FAIL)

- [x] Up to 3 hotel options per stay with "+ option" + lead designation
- [x] Lead-only stays price identically (unit + live regression; engine untouched)
- [x] Sales Itinerary renders option names + "or similar"; toggle-off prints fixed names; remark rule respected
- [x] Pricing tiers / margin / override / multi-currency unchanged; lead drives the price
- [x] Convert lets the operator pick the confirmed hotel; picked hotel flows to day plan + cost line
- [x] Snapshot retains all options; old quotes open/price/convert unchanged; reopen keeps options (coerceStay fix)
- [x] No cost/net/margin/profit leak in the document or the modal payload
- [x] `npm test` 331/331 + `npm run build` green
- [x] 5 screenshots captured; staging fixture recorded (§8)
- [x] No schema change, no migration, production untouched, no dependency, no secrets

## 12. Issues & limitations

1. **Fixture naming cosmetic artifact** (§8) — QA-script typing issue; app behavior correct.
2. The audit quotation's first alternate defaulted to the same hotel as the lead (QA script default pick) — harmless; demonstrates the mechanics; real usage picks a different hotel.
   **Owner/auditor decision — accepted as NON-BLOCKING for P0. Recorded as P1 polish (do not implement now):**
   (a) warn or prevent when an alternate hotel duplicates the lead or another alternate;
   (b) consider making new alternate rows blank by default instead of preselecting the first catalogue hotel.
3. Per-option indicative pricing, supplier-cost re-resolution for the picked alternate, star-category matching, `/quote/multi` options — **deferred to P1** per plan/owner decisions.
4. QA script `p01_qa.js` lives in git-ignored `prototype_audit/_capture/`; nothing deleted.

## 13. Git diff summary (uncommitted)

```
 M karven-app/src/app/quote/QuoteClient.tsx                    | 57 +++++++++-
 M karven-app/src/app/quote/actions.ts                         | 17 +++-
 M karven-app/src/app/quotations/QuotationsClient.tsx          | 52 +++++++++-
 M karven-app/src/app/quotations/page.tsx                      |  9 ++-
 M karven-app/src/app/quotations/[id]/sales-itinerary/page.tsx |  7 +--
 M karven-app/src/lib/quote/snapshot.ts                        |  9 +++
 ?? karven-app/src/lib/quote/hotelOptions.ts                   (new, pure helpers)
 ?? karven-app/src/lib/quote/hotelOptions.test.ts              (new, 18 tests)
 6 files changed, 139 insertions(+), 12 deletions(-)  (tracked)
 Engine / rates / build.ts: zero diff.
```

*Batch complete — the last P0 item. Nothing committed. Awaiting owner review. No P1 work started.*
