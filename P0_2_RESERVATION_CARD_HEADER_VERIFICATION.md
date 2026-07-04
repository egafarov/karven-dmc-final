# P0-2 — Reservation Card Operational Summary Header: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all acceptance criteria met (detail below).
**No secret value appears anywhere in this file or in any artifact of this batch.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` |
| Latest commit before this work | `1340c96` (feat: add role-safe CSV export to reports) |
| Modified (uncommitted) | `karven-app/src/app/reservations/[id]/page.tsx` (+74/−2: imports, quotation_id in select, client-payments read, header payload) · `ReservationDetailClient.tsx` (+3/−1: import, prop, one render line) |
| New (untracked) | `karven-app/src/app/reservations/[id]/ReservationHeader.tsx` · `karven-app/src/app/reservations/headerActions.ts` · `karven-app/src/lib/reservation/header.ts` · `header.test.ts` · plan + this report |
| Committed | **Nothing** — per owner instruction |
| Schema change / migration | **No / No** (flights + route live in existing `snapshot` JSONB) |
| Production touched | **No** — all work on staging `gkdevhytpemrziqxzyeq` |
| Dependency added | **No** |
| Secrets | none read, printed, or written; `.env.local` untouched |

## 2. Owner decisions applied

- **D-A:** payment status + balance due shown to ALL roles (AR side); header contains **zero** profit / supplier-cost-total / margin / commission / P&L / AP-settlement data for any role.
- **D-B:** route = auto-derived from programme day titles + editable override in `snapshot.route`.
- **D-C:** staging fixture temporarily flipped for the warning screenshot and **fully restored** (§7).
- **D-D:** header + warning badges; no pills / passenger import / Guide Chart / Work Queue / P0-1.

## 3. Header fields implemented

Status pill + code + partner + market + tour phase badge ("departs in 129d") · dates · route (derived/editable) · PAX+FOC+names ("8 · names 8/8") · offices involved · owner office · source-quote link (→ existing `/quotations/{id}/sales-itinerary` route; "—" when no source quote) · arrival flight (editable) · departure flight (editable) · service confirmation ("4/6 confirmed") · payment ("Partial — USD 6,600 due") · invoice ("INV-261901-AUD1 · sent") · archive timing · blackout banner · option/release badge (option status only) · attention badges (`attentionFlags`, `print:hidden`). Placement: directly under the title/actions row, above the brand selector — **nothing moved, removed, or reordered**.

## 4. Role / security summary

- Independent security review (sub-agent): **PASS on all checks A–G** — header payload contains no gated finance value; component does no finance math and imports no finance module; `canP`-gated P&L section behavior unchanged.
- Regular-user live check: header renders; **"Reservation P&L" absent**; page HTML scanned for admin profit figures (7,597.66 / 65.5% / "Margin") → **no leaks**; payment/balance visible per D-A.
- Server action: `actionContext()` auth + RLS scope; cancelled/archived rejected; only the 3 known string fields accepted; snapshot re-read server-side — a client can never supply a whole snapshot.

## 5. Snapshot merge safety

- `mergeHeaderIntoSnapshot` is pure + unit-tested: preserves every existing key, trims + caps (160 chars), clears fields on empty string, tolerates null/junk.
- **Live DB check after QA edits:** snapshot keys for AUDIT-VISUAL-001 = `checkIns, fx, lines, program, results, saleCurrency, stays` (all pre-existing, intact) **+ `flights`, `route`** (new). Nothing lost.
- On-card evidence: P&L below the header still reads **USD 11,600.00 / cost 4,352.93 / profit 7,597.66 / 65.5%** — identical to pre-change values; pricing data unaffected.

## 6. Tests & build

| Check | Result |
|---|---|
| `npm test` | ✅ **313 passed / 41 files** (baseline 287 + **26 new** in `header.test.ts`; nothing removed/weakened) |
| New tests cover | route derivation + override precedence; pax+FOC+travelers fallback; service-confirm counts; archive countdown (live/completed/past-due/archived); payment status incl. overpaid→due 0; snapshot merge key-preservation, partial patches, clearing, junk tolerance; length caps + trim; header-fields read-back; security test asserting no profit/cost/margin/commission/pl/ap/settlement keys in any helper output |
| `npm run build` | ✅ Compiled, TypeScript passed, all reservation routes generated |

## 7. Browser / manual verification (staging, dev server, fixture `AUDIT-VISUAL-001`)

**Admin (owner session):**
- Header present above P&L; all fields correct (dates 2026-11-08 → 11-11, PAX 8 · names 8/8, offices AZ, owner AZ, services 4/6 confirmed, payment Partial — USD 6,600 due, invoice INV-261901-AUD1 · sent, blackout banner for the City-event fixture).
- Typed route `Baku → Gabala → Baku`, arrival `J2 8123 · 09:35`, departure `J2 8124 · 21:10` → hard reload → **all persisted (PASS)**. These QA values remain stored in the fixture snapshot (they are the feature's data; say the word to clear or change them).
- Screenshot: `prototype_audit/screenshots/app/reservation_card_header_admin_p0.png`.

**Regular (`test-regular-audit@karven.local`):**
- Header renders fully; P&L section absent; no profit-figure leak in HTML; blackout banner visible.
- Screenshot: `prototype_audit/screenshots/app/reservation_card_header_regular_p0.png`.

**Warning state (owner-approved fixture flip, staging only):**
- Changed: `reservation aa000000-…-000000000001.status` `confirmed → option`; `reservation_hold 289be15d-….release_date` `2026-10-28 → 2026-07-04`.
- Captured: OPTION/WAITING-CONFIRMATION pill, amber **"release in 2d (2026-07-04)"** badge, ⏰ release-2d attention chip, blackout banner; existing option-release/holds section unchanged below.
- Screenshot: `prototype_audit/screenshots/app/reservation_card_header_warning_p0.png`.
- **Restored and verified by SELECT:** status = `confirmed`, hold release = `2026-10-28`, `option_release_date` untouched (`2026-10-25`). ✅

## 8. Acceptance criteria (PASS/FAIL)

- [x] Header above the P&L block with all P0-2 fields (dates/route/PAX+FOC/offices/owner/quote-link/flights/service-confirm/payment/invoice/archive)
- [x] Flights visible, editable, persist after refresh (snapshot; no migration)
- [x] Blackout + hold/release warnings surface in the header when applicable
- [x] All existing sections intact — nothing removed or reordered (security review E: PASS)
- [x] Source-quote link targets the existing quotation route (see limitation #1)
- [x] No profit/cost-total/margin/commission/P&L/AP value in the header for any role
- [x] Snapshot keys preserved (unit tests + live DB check)
- [x] `npm test` 313/313 + `npm run build` green
- [x] 3 screenshots captured; fixture changes recorded and restored
- [x] No schema change, no migration, production untouched, no dependency, no secrets

## 9. Issues & limitations

1. **Source-quote link not click-tested live:** no staging reservation has `quotation_id` set (AUDIT-VISUAL-001 was seeded directly, not converted from a quote). The "—" fallback is verified; the link targets the existing, working `/quotations/{id}/sales-itinerary` route. It can be smoke-tested the first time a quotation is converted (or with a small staging fixture on request).
2. **Route derivation** depends on programme day titles containing places ("Day 2 — Gabala"); bare "Day N" titles derive nothing — the editable override covers this (used in QA).
3. QA scripts (`p02_qa_admin.js`, `p02_qa_regular.js`) live in git-ignored `prototype_audit/_capture/`; nothing deleted.
4. QA-typed route/flight values remain in the fixture snapshot (see §7) — harmless, editable on the card.

## 10. Git diff summary (uncommitted)

```
 M karven-app/src/app/reservations/[id]/page.tsx                 | 74 +++++++++-
 M karven-app/src/app/reservations/[id]/ReservationDetailClient.tsx |  6 +-
 ?? karven-app/src/app/reservations/[id]/ReservationHeader.tsx    (new, ~160 lines)
 ?? karven-app/src/app/reservations/headerActions.ts              (new, ~40 lines)
 ?? karven-app/src/lib/reservation/header.ts                      (new, ~170 lines)
 ?? karven-app/src/lib/reservation/header.test.ts                 (new, 26 tests)
```

*Batch complete. Nothing committed. Awaiting owner review. P0-1 not started.*
