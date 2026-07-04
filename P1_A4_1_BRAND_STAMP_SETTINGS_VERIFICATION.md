# P1-A4.1 — Brand Stamp/Signature Settings (model + UI + validation): Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all A4.1 acceptance criteria met.
**No secret value appears anywhere in this file or in any artifact of this batch. No stamp files were requested, moved, copied or processed.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` · latest commit before work `a3c6ff8` |
| Modified (uncommitted) | `lib/settings/brand.ts` (+27/−2: Brand.stamp/showStamp, row mapping, `isValidStampUrl`, `shouldRenderStamp`) · `settings/brandActions.ts` (+11: BrandInput/clean whitelist + validation) · `settings/BrandsManager.tsx` (+20: stamp URL input, checkbox, helper text, warning, https-preview) |
| New (untracked) | `lib/settings/brand.test.ts` (6 tests) · this report |
| **Guard diff (must-be-empty — confirmed)** | `app/invoices/**`, `app/reservations/**` (incl. voucher), `app/quotations/**` (incl. sales itinerary), `lib/pricing/*`, `lib/rates/*`, `lib/quote/*`, `lib/reservation/**` — **zero diff**: NO document rendering implemented |
| Migration / production / dependency / commit | **No / untouched / No / nothing committed** (0052 columns already existed on staging) |

## 2. Owner decisions applied (Q1–Q11)

Q1 https or root-relative `/path`, no upload UI ✔ · Q2/Q3 stamp URLs pending — nothing blocked, `stamp_intersg.png` **not** moved/copied ✔ · Q4 `show_stamp` stays default false ✔ · Q5 one image per brand (no per-document fields) ✔ · Q6 warn-only: save allowed, amber Settings warning when enabled+empty; fail-safe helper prints nothing later ✔ · Q7–Q9 recorded for A4.2/A4.3, **not implemented** ✔ · Q10 Finance/others read-only (edit form not rendered for non-admin/master; server guard + RLS) ✔ · Q11 production untouched, migration deferred ✔.

## 3. Implemented

- **Model (`brand.ts`):** `Brand.stamp: string` + `Brand.showStamp: boolean`; `brandFromRow` maps `stamp_url→stamp` (null/missing→"") and `show_stamp→showStamp` (strict `=== true`); legacy rows safe; `DEFAULT_BRAND` never stamps; **resolution chain untouched** (reservation → partner → tenant default).
- **Validation:** `isValidStampUrl` — accepts `https://…`/`http://…` or `/path`; **explicitly rejects** `//host`, `javascript:`, `data:`, `ftp:`, plain text, empty. `clean()` trims, allows empty (Q6), throws a clear message on invalid; `show_stamp` coerced `=== true`; all other brand fields preserved; `adminCtx` admin/master guard unchanged.
- **Helper (not wired into documents):** `shouldRenderStamp(brand)` — true only when enabled AND URL valid; unit-tested truth table ready for A4.2/A4.3.
- **Settings UI (BrandsManager edit form):** compact grouped box — stamp URL input, "Print stamp/signature on Invoice + Voucher" checkbox, helper text ("leave disabled until the final image is ready"), **amber warning** when enabled+empty, preview image for http(s) URLs only (a `/path` preview would 404 until the asset exists — deliberate).

## 4. Tests & build & lint

`npm test` ✅ **367 passed / 45 files** (baseline 361 + **6 new** in `brand.test.ts`: row mapping incl. legacy rows, DEFAULT_BRAND never stamps, URL accept/reject matrix, shouldRenderStamp truth table incl. Q6 enabled+empty→false). `npm run build` ✅. `npm run lint` ✅ PASS.

## 5. Browser QA (staging, Regular session — standing admin-cookie note)

`/settings` renders the Brands section; **zero Edit buttons for Regular** (the stamp fields live inside the admin/master-only edit form — read-only enforcement confirmed at the strongest level: the form simply doesn't exist for other roles). Screenshot `settings_brand_stamp_a4_1.png`. Admin click-through of the new fields pending fresh admin cookies (accepted standing note); the field logic is unit-tested and the save path reuses the already-verified `updateBrand` action. No stamps enabled; no staging data changed in this batch.

## 6. Known limitations

1. Admin visual check of the edit-form fields awaits an admin browser session (standing note; recommend a 1-minute owner look at Settings → brand → Edit during review).
2. Preview shows only for http(s) URLs by design (§3).
3. Rendering on Invoice/Voucher intentionally absent — arrives in A4.2/A4.3 with Q7–Q9 placement, gated by `shouldRenderStamp`.

## 7. Git diff summary (uncommitted)

```
 M karven-app/src/lib/settings/brand.ts          | 27 ++++++++++++++++++++--
 M karven-app/src/app/settings/brandActions.ts   | 11 ++++++++++
 M karven-app/src/app/settings/BrandsManager.tsx | 20 ++++++++++++++++
 ?? karven-app/src/lib/settings/brand.test.ts    (new, 6 tests)
 3 files changed, 56 insertions(+), 2 deletions(-)  (tracked)
 Guard paths (invoices/voucher/docs/pricing/rates/quote/reservation): zero diff.
```

## 8. Acceptance checklist

- [x] Brand model/action/UI handle stamp_url + show_stamp; legacy rows null-safe
- [x] URL rule per Q1 with explicit rejects (//host, javascript:, data:, ftp:); trim; boolean coercion
- [x] Warn-only on enabled+empty (Q6): save allowed, amber warning shown, fail-safe helper returns false
- [x] `shouldRenderStamp` unit-tested; NOT wired into any document
- [x] Invoice/Voucher/all other documents zero diff (git guard)
- [x] Admin/master-only editing (form absent for others; server guard; RLS); Regular verified live
- [x] 367/367 tests + build + lint green; screenshot captured
- [x] No migration; production untouched; no dependency; no stamp files touched; nothing committed; A4.2/A4.3/A4.4/A3/A5 not started

*A4.1 complete. Nothing committed. Awaiting owner/auditor review.*
