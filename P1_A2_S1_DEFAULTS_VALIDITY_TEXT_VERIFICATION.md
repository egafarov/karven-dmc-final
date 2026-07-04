# P1-A2/S1 — Validity + Document Text Defaults: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all acceptance criteria met.
**No secret value appears anywhere in this file or in any artifact of this batch.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` · latest commit before work `f0ea38d` |
| Modified (uncommitted) | `lib/settings/config.ts` (+65/−…: quoteDefaults + documentDefaults sections, fallbacks, coercers) · `config.test.ts` (+50: 5 new tests) · `settings/actions.ts` (+34: `saveQuoteDocumentDefaults`) · `settings/SettingsClient.tsx` (+12) · `settings/page.tsx` (+4) · `quote/page.tsx` (+6) · `quote/QuoteClient.tsx` (+7: validity pre-fill) · `sales-itinerary/page.tsx` (+21/−…: validity chain + config texts) |
| New (untracked) | `settings/QuoteDocDefaultsManager.tsx` · this report |
| **Guard diff (must-be-empty — confirmed)** | `lib/pricing/*`, `lib/rates/*`, `lib/quote/*` (engine/resolver/snapshot/options/headerMeta), `lib/reservation/**`, `app/reservations/**` — **zero diff** |
| Migration / production / dependency / commit | **No / untouched / No / nothing committed** |

## 2. Owner decisions applied (Q1–Q9)

Q1 S1 only (S2 ladder/leaders NOT implemented) ✔ · Q2 noted for S2, untouched ✔ · Q3 validityDays default **30** ✔ · Q4 leaders untouched ✔ · Q5/Q6 excludes + child policy editable, fallback = current hardcoded 4/3 lines ✔ · Q7 defaults seed **blank new quotes only**; loaded quotes/templates never reseeded ✔ · Q8 render-time semantics, **nothing frozen into snapshots** ✔ · Q9 initial values seeded on staging (30 / 3 lines / 4 lines) ✔.

## 3. Implemented

- **Config:** `quoteDefaults.validityDays` (int 1–120, else 30) + `documentDefaults.childPolicy/packageExcludes` (trim, blanks dropped, ≤10 lines, ≤300 chars/line, empty→hardcoded fallback). Parser returns effective values; junk/partial safe; input not mutated; unknown future keys tolerated; `fxDefaults` untouched.
- **Action `saveQuoteDocumentDefaults`:** admin/master guard; re-reads latest config; replaces only its own keys (fxDefaults + future sections + future quoteDefaults keys preserved); server-side coercion.
- **Settings UI:** compact "Quote & document defaults" card (number + two one-line-per-bullet textareas + helper text about render-time printing); admin/master edit; read-only fieldset otherwise.
- **Builder:** blank new quotes pre-fill "Valid until" = today + configured days (editable/clearable); loaded quotes/templates keep "" as before.
- **Sales Itinerary:** validity = **`q.valid_until` → `created_at + configured days` → 30** (fixes the previously ignored `valid_until`); child-policy and excludes bullets now render from config with byte-identical fallbacks. Invoice/Voucher/Final/Rooming/Guide Sheet untouched.

## 4. Tests & build

`npm test` ✅ **355 passed / 44 files** (baseline 350 + **5 new**: fallbacks incl. Q3=30 assertion, partial-merge safety + fx isolation, validity bounds (0/−5/121/3.5/"abc"/NaN→30; 1 & 120 accepted), line caps/blank-drop/junk coercion, input-immutability + future-keys). `npm run build` ✅. `npm run lint` ✅ PASS (0 errors).

## 5. Browser / manual verification (staging; Regular session — same admin-cookie note as A1)

- **Settings:** section renders with seeded values (30 / 3 / 4 lines); fieldset `:disabled` for Regular; Save button absent. Screenshots `settings_quote_doc_defaults_p1a2_s1.png` + `…_saved_p1a2_s1.png` (post-restore state = Q9 values).
- **Builder:** new blank quote "Valid until" pre-filled **2026-08-01** (today+30) — PASS; **tier prices identical** to pre-S1 values (461.03/505.06/720.45/766.49) — no pricing change. Screenshot `quote_validity_seed_p1a2_s1.png`.
- **Doc validity priority:** AUDIT-P1C v1 given `valid_until = 2026-08-15` → doc prints **"Valid until 15 Aug 2026"** — PASS. Screenshot `sales_itinerary_doc_defaults_p1a2_s1.png`.
- **Doc config fallback:** AUDIT-P01 (no valid_until, created 2 Jul) with validityDays temporarily 45 → doc printed **16 Aug 2026** — PASS (config-driven, not hardcoded 14).
- **Configured text renders:** temporary marker line "TEST-P1A2 …" appeared in child policy on old docs (render-time semantics, Q8) alongside all default bullets; then **removed**.
- **Restore verified by SELECT + UI:** validityDays back to 30, childPolicy 3 lines, excludes 4 lines, fxDefaults untouched (AZN 1.7).

## 6. Fixture changes (recorded)

- `tenant_settings.config` extended with Q9 `quoteDefaults`/`documentDefaults` (intended production-shaped data; fxDefaults preserved).
- Temporary QA: validityDays 45 + marker child-policy line — **both restored** (verified).
- `AUDIT-P1C` v1 quotation now has `valid_until = 2026-08-15` — **kept** (legitimate field, improves the fixture; say the word to clear).
- Nothing deleted.

## 7. Role / security

Admin/master-only editing at three layers (UI fieldset, server action guard, RLS 0019). All S1 values are client-facing text or a day count — no supplier cost/net/margin/profit/P&L/AP/commission anywhere; doc payload scanned (default + configured texts only). Pricing inputs (tiers/leaders/FX/veh/lines) untouched — S2 deferred.

## 8. Acceptance checklist

- [x] Parser sections + merge tests green; fxDefaults isolated
- [x] Builder pre-fills Valid-until from config (editable; loaded quotes not reseeded)
- [x] Doc validity chain valid_until → config → 30, all three cases live-verified
- [x] Configured child policy/excludes render; fallback = current wording byte-identical
- [x] No pricing/tier/leader change (prices identical); no snapshot mutation
- [x] Admin/master-only editing; Regular read-only verified
- [x] 355/355 tests + build + lint green; 4 screenshots; Q9 values seeded and verified
- [x] No migration; production untouched; no dependency; nothing committed; S2/A3/A4/A5 not started

## 9. Git diff summary (uncommitted)

```
 M lib/settings/config.ts            | 65 ++++++++++++---
 M lib/settings/config.test.ts       | 50 +++++++++++-
 M app/settings/actions.ts           | 34 +++++++-
 M app/settings/SettingsClient.tsx   | 12 ++-
 M app/settings/page.tsx             |  4 +-
 M app/quote/page.tsx                |  6 +-
 M app/quote/QuoteClient.tsx         |  7 ++-
 M app/quotations/[id]/sales-itinerary/page.tsx | 21 ++++---
 ?? app/settings/QuoteDocDefaultsManager.tsx (new)
 8 files changed, 174 insertions(+), 25 deletions(-)  (tracked)
 Guard paths (pricing/rates/quote-libs/reservations): zero diff.
```

*S1 complete. Nothing committed. S2 / A3 / A4 / A5 not started. Awaiting owner/auditor review.*
