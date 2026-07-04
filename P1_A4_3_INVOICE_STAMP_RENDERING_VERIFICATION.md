# P1-A4.3 — Invoice Stamp/Signature Rendering: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all A4.3 acceptance criteria met.
**No secret value appears anywhere in this file. No stamp files were used, moved, copied or processed (`stamp_intersg.png` untouched).**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` · latest commit before work `2ccbd36` |
| Modified (uncommitted) | **one file:** `app/invoices/[id]/InvoiceClient.tsx` (+14/−1: `shouldRenderStamp` import; conditional signature/stamp section above the footer) |
| New (untracked) | this report |
| **Guard diff (must-be-empty — confirmed)** | `app/reservations/**` (**Voucher unchanged**), `app/quotations/**`, `app/reports/**`, `app/settings/**`, `app/quote/**`, `karven-app/src/lib/**` (engine/resolver/quote/reservation/settings incl. A1 FX, A2 defaults, A4.1 brand code) — **zero diff** |
| Migration / production / dependency / commit | **No / untouched / No / nothing committed** |

## 2. Owner decisions applied

Invoice only ✔ · condition = `shouldRenderStamp(resolvedBrand)` (fail-safe: false / empty / invalid URL ⇒ **no block at all** — invoice byte-identical to today, no broken/empty img, no placeholder since the invoice never had one) ✔ · same `brand.stamp` as the Voucher ✔ · **right-aligned above the footer, `max-h-[90px] object-contain`**, with an "Authorised signature & stamp" caption line ✔ · brand resolution chain untouched (invoice already loads `loadBrandForReservation`) ✔ · **zero effect on financial content** — lines/totals/paid/balance markup untouched (presentational section only) ✔ · real stamp files not required/used; QA used `/karven-logo.png` temporarily and restored ✔.

## 3. Tests & build & lint

`npm test` ✅ **367 passed / 45 files** — the render condition is the unit-tested `shouldRenderStamp` truth table (A4.1), single source of truth for both documents. DOM/component tests not supported by the project's vitest setup (no jsdom/RTL; dependencies forbidden) — documented; covered by live browser QA. `npm run build` ✅ · `npm run lint` ✅ PASS. Nothing removed/weakened.

## 4. Browser QA (staging; Regular session — standing admin-cookie note)

| Check | Result |
|---|---|
| **OFF state** (show_stamp=false) on invoice `INV-261101-AUD1` | no stamp img, no signature block — layout as today. Screenshot `invoice_stamp_off_a4_3.png` |
| **ON state** (temp: default brand `/karven-logo.png` + show_stamp=true via SQL) | `<img alt="Company stamp">` rendered, **loaded** (naturalWidth>0), height **exactly 90px** (cap), **right-aligned** (measured against the article edge), caption present. Totals/Paid/Balance untouched. Screenshot `invoice_stamp_on_a4_3.png` |
| Brand resolution | AUDIT invoice → reservation without override → tenant default brand (resolved path) |
| **Restore** | brand back to `NULL/false` — SELECT-verified; post-restore recheck: **invoice** no img/no block; **voucher** placeholder back, no img (**A4.2 behavior intact, unchanged**) |
| Production | not accessed |

## 5. Known limitations

1. Same Word-export nuance as the voucher applies conceptually (invoice has no Word export today — print/PDF only, so no new limitation).
2. Standing admin-cookie note (Settings click-through) unchanged.
3. Enabled+empty/invalid URL not separately screenshotted — guaranteed by the unit-tested fail-safe helper (false ⇒ identical to the OFF screenshot).

## 6. Git diff summary (uncommitted)

```
 M karven-app/src/app/invoices/[id]/InvoiceClient.tsx | 15 ++++++++++++++-
 1 file changed, 14 insertions(+), 1 deletion(-)
 Guard paths (voucher/docs/settings/quote/all libs): zero diff.
 stamp_intersg.png: not moved/copied/processed.
```

## 7. Acceptance checklist

- [x] showStamp=false → invoice byte-identical (live OFF check + screenshot; no block, no broken img)
- [x] showStamp=true + valid URL → image right-aligned above footer, ≤90px, loaded, caption line (live ON check + screenshot)
- [x] Enabled + empty/invalid → no block (fail-safe helper, unit-tested)
- [x] Resolved document brand used; resolution order untouched; same image as Voucher
- [x] Financial content (lines/totals/payments) untouched
- [x] Voucher rendering NOT changed (guard + live post-restore recheck); all other documents zero diff
- [x] 367/367 tests + build + lint green
- [x] Temporary staging flip restored and SELECT-verified; no real stamp files used
- [x] No migration; production untouched; no dependency; nothing committed; A4.4/A3/A5 not started

*A4.3 complete. Nothing committed. Awaiting owner/auditor review.*
