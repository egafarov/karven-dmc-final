# P1-A3 — Document Numbering Rules: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all acceptance criteria met.
**No secret value appears anywhere in this file.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` · latest commit before work `eef03ec` |
| Modified (uncommitted) | `lib/settings/config.ts` (+numbering section) · `app/settings/actions.ts` (`saveNumbering`) · `app/settings/SettingsClient.tsx` (wiring) · `app/quote/actions.ts` (pattern-driven reservation code; `withQuoteNumber` at fresh+version save) · `app/quotations/page.tsx` (+quote_number, names-only payload style) · `app/quotations/QuotationsClient.tsx` (number in list) · `app/quotations/[id]/sales-itinerary/page.tsx` (number in header) |
| New (untracked) | `lib/settings/numbering.ts` · `numbering.test.ts` (10 tests) · `app/settings/NumberingManager.tsx` · this report |
| **Guard diff (must-be-empty — confirmed)** | `app/invoices/**` (**invoice numbering untouched — D1**), `app/reservations/**`, `app/reports/**`, `lib/pricing/*`, `lib/rates/*`, `lib/quote/*`, `lib/reservation/**`, `lib/invoice/**` — **zero diff** |
| Migration / production / dependency / commit | **No / untouched / No / nothing committed** |

## 2. Owner decisions applied (D1–D9)

**D1** invoice excluded — DB sequence (0038) untouched; Settings card carries the explanatory note ✔ · **D2** defaults `R-{YY}{MM}{DD}-{RAND4}` / `Q-{YY}{MM}{DD}-{RAND4}` ✔ · **D3** quoteNumber in snapshot, no migration ✔ · **D4** each saved version gets its own number (live-proven) ✔ · **D5** shown on pipeline list + Sales Itinerary header; detail/builder badge + reservation source-quote label deferred as riders ✔ · **D6** no `{SEQ}`/counters (validation rejects `{SEQ}`) ✔ · **D7** reset-to-defaults button ✔ · **D8** tokens `{YY}{YYYY}{MM}{DD}{RAND4}`, `{RAND4}` mandatory ✔ · **D9** production untouched ✔.

## 3. Implemented

Pure `lib/settings/numbering.ts` (renderer with injectable date/rand — **same RAND4 generator as legacy**; validation ≤40 chars, token whitelist, safe literals; tolerant coercion; `quoteNumberFromSnapshot` reader) · config section + `saveNumbering` (per-key merge, all other sections preserved) · Settings card with live previews + invoice note + reset · `convertToReservation` renders the reservation pattern (legacy helper retained; default = byte-format-identical) · `saveQuotation`/`saveQuotationVersion` inject `snapshot.quoteNumber` **server-side** (client snapshot never trusted wholesale — only the one key added) · displays per D5.

## 4. Tests & build & lint

`npm test` ✅ **377 passed / 46 files** (baseline 367 + **10 new**: token matrix; **REGRESSION: default pattern ≡ `makeReservationCode` byte-equal with injected inputs**; invalid-pattern fallback; RAND4 shape; D8 validation matrix incl. `{SEQ}` reject; coercion + per-field fallback; config integration with section isolation; snapshot reader tolerance). `npm run build` ✅ · `npm run lint` ✅ PASS.

## 5. Browser QA (staging; Regular session — standing admin-cookie note)

| Check | Result |
|---|---|
| Settings card | renders defaults + live previews (`R-260702-…`/`Q-260702-…`), invoice-sequential note visible, fields `:disabled` for Regular, no Save button. Screenshot `settings_numbering_a3.png` |
| New quote save | **Q-260702-299E** assigned; visible on pipeline (`quote_number_a3.png`) and Sales Itinerary header "Quotation Q-260702-299E · v1" (`sales_itinerary_number_a3.png`) |
| Old quotes | AUDIT-P01 rows show **no** number (graceful) — never renumbered |
| **Pattern flip** (`KRV-{YYYY}-{RAND4}` via SQL) + version save | v2 got **KRV-2026-3171** (new pattern, own number per D4); v1 kept **Q-260702-299E** untouched |
| **Restore** | `numbering` key removed from config — SELECT-verified (fx/validity intact); defaults active again |
| Convert (new code path) | reservation created with **R-260702-4149** — byte-format-identical to the legacy generator; existing R-codes untouched |
| Invoice flow | untouched (no invoice created/needed; system not modified — guard diff) |

## 6. Fixture changes (recorded)

New staging fixtures: quotation `AUDIT-A3 Numbering Test` v1 (`Q-260702-299E`) + v2 (**won**, `KRV-2026-3171` — demonstrates the pattern-flip history) + reservation **R-260702-4149** (option). Config `numbering` key added then **removed** (defaults == D2 values via coercion, so an explicit config entry is unnecessary; Settings shows effective defaults). Nothing deleted.

## 7. Known limitations

1. Standing admin-cookie note (Settings click-save via SQL round-trip + unit-tested action).
2. v2's `KRV-2026-3171` number remains in the fixture history (intentional flip evidence; harmless).
3. Deferred riders (D5): quotation-detail/builder badge, reservation-header source-quote number label.

## 8. Git diff summary (uncommitted)

```
 M lib/settings/config.ts · M app/settings/actions.ts · M app/settings/SettingsClient.tsx
 M app/quote/actions.ts · M app/quotations/page.tsx · M app/quotations/QuotationsClient.tsx
 M app/quotations/[id]/sales-itinerary/page.tsx
 ?? lib/settings/numbering.ts (+ numbering.test.ts, 10 tests) · ?? app/settings/NumberingManager.tsx
 Guard paths (invoices/reservations/reports/pricing/rates/quote-libs/reservation-libs): zero diff.
```

## 9. Acceptance checklist

- [x] Empty config ⇒ reservation codes byte-format-identical (unit byte-equality + live `R-260702-4149`); invoice flow untouched and still sequential (D1)
- [x] Configured pattern applies to NEW numbers only; stored numbers unchanged (live flip: v1 kept its number)
- [x] Quotation numbers: server-side at fresh+version save, snapshot-stored, stable, shown on pipeline+doc, absent for old quotes
- [x] `{RAND4}` enforced; `{SEQ}`/unknown tokens rejected; invalid → default fallback
- [x] Config merge preserves fx/quoteDefaults/documentDefaults/stamp + future keys (test + live SELECT after restore)
- [x] Admin/master-only (3 layers); Regular read-only verified live
- [x] 377/377 tests + build + lint green; guard paths zero diff; 3 screenshots; flips restored
- [x] No migration; production untouched; no dependency; nothing committed; A5/B/D/E/F/G not started

*A3 complete. Nothing committed. Awaiting owner/auditor review.*
