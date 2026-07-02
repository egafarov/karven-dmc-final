# P1 Backlog — items discovered or deferred during P0

**Date:** 2 July 2026 · Source: P0-1/P0-2/P0-3/P0-4 plans, verification reports and owner decisions. **Nothing here is implemented.** This list covers only P0-derived items; the full P1 list lives in `PHASE_4_FIX_BACKLOG_DRAFT.md`.

## From P0-1 (Quotation hotel options)

1. **Duplicate-alternate guard** — warn or prevent when an alternate hotel duplicates the lead or another alternate (owner/auditor note, accepted as non-blocking).
2. **Blank default for new alternate rows** — "+ option" currently preselects the first catalogue hotel; consider starting blank.
3. **Per-option indicative pricing** — optional "price each option" toggle showing a per-option delta (engine re-run per alternate; additive).
4. **Supplier-cost re-resolution for the picked alternate** — at conversion, optionally re-resolve expected cost for the confirmed hotel instead of keeping lead-priced expected amounts (today the cost-sheet reconciliation covers the variance).
5. **Star-category matching** — offer/enforce same-star alternates from the catalogue (D5 deferred).
6. **`/quote/multi` hotel options** — extend the options UI to the multi-country builder (D6 deferred).

## From P0-2 (Reservation card header)

7. **Source-quote link live-click smoke** — click-verify the header's quote link during the first real quote → reservation conversion (fallback + route already verified). Not blocking.
8. **Typed columns instead of snapshot fields (optional)** — if the owner ever prefers `reservation.flights`/`route` as real columns, that becomes a reviewed staging-first migration (P0 stayed migration-free).
9. **Route auto-derivation improvements** — derive from stays/cities when programme titles are bare "Day N".

## From P0-3 (Reports export)

10. **True `.xlsx` export** — requires owner approval of a dependency (recommended `exceljs`); includes the currency-formatted second "By office/entity" sheet. CSV remains the dependency-free default.
11. **Optional CSV header meta row** (period/office/entity comment line) — owner opted out for P0; revisit if operators ask.

## From P0-4 (Users)

12. **Role/office change persistence recheck** — one-time check on a throwaway user (deliberately skipped to protect shared fixtures).
13. **Key-model standardization note** — if Supabase keys move to the new model, switch anon (`sb_publishable_…`) and service (`sb_secret_…`) **together**.

## Cross-cutting / housekeeping

14. **Server-side PDF generation** — documents currently print-to-PDF from the browser (pre-existing future item, reconfirmed during P0 doc work).
15. **Staging fixture tidy-up (optional, owner call):** rename the mangled typed-alt hotel in the `AUDIT-P01` quotation/reservation; cancel reservation `R-260702-ADF0` if not wanted as a fixture (never delete); clear or keep the QA route/flights values in AUDIT-VISUAL-001's snapshot; deactivate `test-regular-audit@karven.local` when no longer needed.
16. **Lint warning cleanup** — 36 stylistic warnings repo-wide (`<img>` → `next/image`, unused imports); zero errors; cosmetic only.

*Owner decides P1 priorities; the P0-independent P1 items (Settings production gaps, Users permission matrix/multi-office, quote header fields, Generate-Sales-Itinerary button, report catalogue, flow-stage pills, passenger Excel import, Final-Itinerary/Guide-Sheet sections) remain tracked in `PHASE_4_FIX_BACKLOG_DRAFT.md`.*
