# P1-A5 — End-to-End Documents QA Report (closing the P1-A series)

**Date:** 2 July 2026 · **Result:** ✅ **ALL PASS — no blockers.** QA only: **zero code changes, zero migrations, zero commits, production untouched, no dependencies.**

## 1. Executive summary

All A-series features (A1 FX, A2 validity/texts/commercial defaults, A3 numbering, A4 stamps) verified **together** across the eight document flows plus Reports, on staging, under the Regular test session. Every check passed; invoice numbering confirmed untouched; stamps confirmed inert by default; no internal finance data leaks into any client-facing document. **P1-A can be considered closed except the deliberately deferred A4.4** (final print/Word pass with real https stamp URLs).

## 2. Branch / commits / hygiene

`p0-implementation`, tracked clean. A-series commits verified in history: `f0ea38d` (A1) · `b7902c1`/`a3c6ff8` (A2 S1/S2) · `da57de4`/`2ccbd36`/`eef03ec` (A4.1–4.3) · `241b73a` (A3), on top of P1-C + P0 + baseline `1488af5`.

## 3. Tests / build / lint

`npm test` ✅ **377/377 (46 files)** · `npm run build` ✅ · `npm run lint` ✅ PASS (0 errors).

## 4–9. Integration verification (staging sweep — 11 automated checks, ALL PASS)

| Area | Verified |
|---|---|
| **A1 FX** | new-quote builder FX = configured defaults (USD 1 / AZN 1.7 / GEL 2.7 / AMD 387 / EUR 0.92); frozen-FX behavior previously live-proven (A1 flip test) and unchanged since |
| **A2/S1** | Sales Itinerary: `Valid until` renders (valid_until→config→30 chain previously live-proven); child policy 3 bullets + package excludes render from config on both new and old quotes; old docs safe |
| **A2/S2** | saved-quote docs show frozen prices (Price-per-person table present, values from snapshot); commercial-defaults reseeding impossible for saved quotes (S2 flip evidence: v1 kept old tiers); **no margin/net/markup/op.income/supplier-cost strings in any client document** (leak scan on Sales Itinerary ×2, Final Itinerary, Voucher, Rooming) |
| **A3** | pipeline shows `Q-260702-299E` (v1) and `KRV-2026-3171` (v2 flip evidence); Sales Itinerary header "Quotation Q-260702-299E · v1"; old quotes (AUDIT-P01, old fixture doc) show **no** number gracefully; new reservation `R-260702-4149` used the pattern path (A3 batch); **invoice number `INV-261101-AUD1` displayed unchanged — sequential DB system untouched (guard diffs in A3 housekeeping + no numbering config for invoices)** |
| **A4** | Voucher OFF: dashed placeholder + signature line, **no stamp img**; Invoice OFF: no stamp block/no "Authorised signature", totals/paid/balance intact; Final Itinerary/Rooming/Guide Sheet/Cost sheet/Reports contain **no stamp**; ON-behavior previously live-proven in A4.2/A4.3 (code unchanged since — no re-flip needed, zero staging churn); `stamp_intersg.png` untouched; A4.4 remains deferred |

## 10–12. Specific confirmations

- **Invoice numbering untouched:** sequential `INV-…` displayed; no invoice pattern config exists; 0038 trigger/function/migration unmodified (A3 guard evidence).
- **Stamps inert by default:** all brands `show_stamp=false` (SELECT-verified after A4 QA restores); OFF-state re-verified on both documents in this sweep.
- **Client-facing privacy:** leak scan (margin / net / markup / op.income / supplier cost / profit) clean on Sales Itineraries, Final Itinerary, Voucher, Rooming List. Guide Sheet (internal operational doc) correctly shows guide cash advances only. Cost-sheet/финансы live only inside the reservation card; Regular's card shows cost lines per the business rule but **no Reservation P&L** (asserted). Reports (Regular): Export CSV present, **By-office CSV hidden**, zero gated columns/keys in the served payload.

## 13. Temporary staging flips

**None in A5** — the sweep was fully read-only (prior batches' flips were each restored and SELECT-verified in their own reports).

## 14. Screenshots (8)

`a5_sales_itinerary_number_validity_text.png` · `a5_quotation_pipeline_numbers.png` · `a5_final_itinerary_safe.png` · `a5_voucher_stamp_off.png` · `a5_invoice_stamp_off.png` · `a5_rooming_list.png` · `a5_guide_sheet.png` · `a5_cost_sheet.png`

## 15. Bugs / blockers

**None found.**

## 16. Non-blocking polish (existing lists, nothing new discovered)

Standing items only: admin-cookie refresh for click-path QA; A4.4 (real stamps, https recommended for Word export); D5 riders (quote-number badge on detail/builder, source-quote number on reservation header); fixture cosmetics (P1-E/15); `P1_BACKLOG_FROM_P0.md` items.

## 17. Recommendation

- **P1-A: CLOSED** (A1 ✅ A2 ✅ A3 ✅ A4.1–4.3 ✅ A5 ✅; A4.4 deferred by explicit decision).
- **Safe to proceed to the next master-plan batch: YES** — next in the approved order is **B1** (users permission-matrix display + ban-based deactivation, no migration), then B2 (RLS migration, high-care), then D1/D2 reports catalogue.

## 18. Acceptance checklist

- [x] Tests/build/lint green (377/377)
- [x] 11/11 sweep checks PASS across 9 flows + Reports + FX seed
- [x] Invoice numbering untouched; stamps inert; privacy scan clean
- [x] Old fixtures render gracefully; new fixtures correct
- [x] No staging flips needed (read-only sweep); production untouched
- [x] No code changes, no migrations, no dependencies, nothing committed
- [x] 8 screenshots captured; report created

*A5 complete. Awaiting owner/auditor review. No fixes implemented; B/D/E/F/G not started.*
