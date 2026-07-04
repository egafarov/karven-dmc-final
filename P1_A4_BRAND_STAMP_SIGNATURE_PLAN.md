# P1-A4 — Per-Brand Stamp / Signature (Invoice + Voucher): Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented, no migration needed, no stamp files requested or processed.**
**Branch:** `p0-implementation` (latest `a3c6ff8`, tracked clean).
**Inputs:** live inspection of `lib/settings/brand.ts` (Brand model + resolution chain), `settings/BrandsManager.tsx` + `brandActions.ts`, `invoices/[id]/page.tsx` + `InvoiceClient.tsx`, `reservations/[id]/voucher/page.tsx`, migration `0052` (columns verified on staging earlier this session), role guards.

---

## 1. Executive summary

A4 turns the voucher's dashed "Company stamp" placeholder into a real, per-brand stamp/signature image and adds the same block to the invoice — the two documents you designated (D5). Document-sensitive: these are client/partner-facing financial papers, so layout must not break and the wrong brand's stamp must be impossible (the existing brand-resolution chain guarantees the right brand). **No migration** — `brand.stamp_url` / `brand.show_stamp` already exist on staging from 0052 (verified via information_schema in A1). Implementation is ready right after your §12 answers; **real stamp images are needed only for the final QA/enable step** — everything else can ship with `show_stamp=false` (zero visual change).

## 2. Current state (verified)

- **Brand settings:** `BrandsManager` edits 10 whitelisted string fields via `brandActions.clean()` (URL validation exists for `logo_url`); create/update/setDefault/delete admin/master-only; RLS write admin/master (0026).
- **Invoice:** brand-resolved via `loadBrandForReservation`; header logo/name/requisites + bank/notes prefill; **no stamp or signature block at all today.**
- **Voucher:** same brand resolution; "Issued by … / Authorised signature & stamp" line + a **dashed placeholder box** "Company stamp" — no image, no per-brand logic. (The Wave-3 commit added this placeholder, not a real stamp.)
- **Brand resolution:** reservation.brand_id → partner.default_brand_id → tenant default (implemented + used by all docs).
- **Columns:** `brand.stamp_url text`, `brand.show_stamp boolean not null default false` — **exist on staging** (0052, applied+verified); **not read anywhere in code yet**; `Brand` interface/`brandFromRow`/`BrandInput`/`clean()` lack the fields (no generated-types file in use — manual interface extension only).
- **Hardcoded stamp:** none in the app. A tracked repo-root asset `stamp_intersg.png` exists (not in `karven-app/public/`, not referenced by code) — a candidate image you could later serve as a static asset.
- **Word export (voucher):** exports the article HTML — an `<img>` stamp will need an **absolute** URL to render inside the exported .doc (relative `/public` paths won't resolve in Word). Noted in risks/decisions.

## 3. Proposed A4 scope (small parts)

| Part | Detail | Files | Risk |
|---|---|---|---|
| **A4.1 Brand model + settings UI/action** | extend `Brand`/`brandFromRow` (stamp: string, showStamp: boolean), `BrandInput`/`clean()` (validate stamp_url like logo_url), BrandsManager: `show_stamp` checkbox + `stamp_url` input + small preview (reuse the logo-preview pattern) + inline "stamp missing" hint when enabled without URL | `lib/settings/brand.ts`, `settings/brandActions.ts`, `settings/BrandsManager.tsx`, tests | low (settings-only; docs unchanged while show_stamp=false) |
| **A4.2 Voucher rendering** | replace the dashed placeholder **conditionally**: `showStamp && stamp` → image (right column, above the existing caption); else current placeholder exactly as today | `voucher/page.tsx` | low-medium (print layout) |
| **A4.3 Invoice rendering** | add the same two-column signature/stamp block **above the footer** (new block — invoice has none): left "Authorised signature" line, right stamp image when enabled; **entire block renders only when `showStamp && stamp`** (invoice layout byte-identical otherwise) | `invoices/[id]/InvoiceClient.tsx` (+page passes brand already) | low-medium (print layout) |
| **A4.4 QA/print pass** | staging screenshots + print-CSS check + Word-export check (voucher) with a **test image URL** (placeholder, not your real stamp) | QA scripts | low |
- **Out of scope:** other 6 documents (no stamp — D5), file upload UI, base64 storage (not used anywhere in the app — stays out), numbering/document rules (A3), production.
- **Migration: NO** (columns exist). **Rollback:** one revert per part; `show_stamp` default false keeps everything inert.

## 4. Proposed data behavior

- `show_stamp=false` → no image, current layouts untouched (default for all brands until you enable).
- `show_stamp=true` + valid `stamp_url` → image printed on Invoice + Voucher.
- `show_stamp=true` + empty `stamp_url` → **recommend (a): allow save, show an admin-only warning in Settings ("stamp enabled but no image — documents will print without a stamp"), documents print NO image and NO broken tag** (fail-safe render `showStamp && stamp`). Blocking the save (b) would prevent the natural "enable now, paste URL when the owner sends the file" workflow — exactly our current situation.
- `stamp_url` trimmed; **allowed: `https://…` or root-relative `/…` static path** (extends the logo rule, which is https-only today — the `/` option lets you drop the image into `karven-app/public/` later; decision Q1). No base64, no upload in A4.

## 5. Document behavior

**Invoice** — affected (A4.3): resolved brand; block renders only when enabled+URL; no broken images (conditional render, `object-contain`, fixed max height). **Voucher** — affected (A4.2): image replaces the dashed box when enabled+URL; placeholder retained otherwise (unchanged look). **Sales Itinerary / Final Itinerary / Rooming / Guide Sheet / Cost Sheet / Reports — NOT affected** (D5; zero code changes there; guard-diff enforced).

## 6. Brand resolution & compatibility

Resolution chain unchanged (reservation override → partner default → tenant default) — the stamp simply rides the already-resolved `Brand` object, so the override case automatically shows the overriding brand's stamp. Old invoices/vouchers: documents render live from the current brand row — a brand without stamp keeps today's exact output; enabling a stamp later affects all its documents at render time (same render-time semantics as brand requisites today). Existing hardcoded placeholder: **retained as the fallback** on the voucher (not removed), gated behind the stamp condition. `DEFAULT_BRAND` gets `stamp:"", showStamp:false` (legacy tenant_settings fallback never stamps).

## 7. Settings UI proposal

Inside the existing per-brand **Edit** form (BrandsManager): `stamp_url` as a normal FIELDS row ("Stamp image URL (https or /path)") + a `show_stamp` checkbox row ("Print stamp & signature on Invoice + Voucher") + preview `<img>` when URL set (logo-preview pattern) + amber inline hint when enabled without URL. Admin/master only (existing form is already gated; other roles don't see Edit). No upload UI. Validation message mirrors the logo one.

## 8. Server action / validation

Extend `BrandInput` + `clean()`: `stamp_url` trimmed, must match `^https?://` or `^/` else throw; `show_stamp` coerced `Boolean()`; all other brand fields preserved (whitelist just grows by two). Guard unchanged (`adminCtx` admin/master + RLS). No secrets, no production.

## 9. Tests

`brandFromRow` maps stamp fields incl. null/missing → `""/false` (old rows safe) · `clean()` accepts https + `/path`, rejects `ftp://`/plain text, trims, coerces boolean · DEFAULT_BRAND never stamps · pure render-condition helper (`shouldStamp(brand)`) truth table: false/url, true/empty, true/url · doc-side: condition used by both Invoice and Voucher blocks (component-level logic kept in the pure helper so it's unit-testable) · guard: other documents' files untouched (git guard) · existing 361 baseline green.

## 10. Browser QA plan (staging, test-image URL only)

Screenshots: `settings_brand_stamp_p1a4.png` (fields+preview+warning state) · save/refresh round-trip (SQL-verified; admin click path per standing cookie note) · `invoice_no_stamp_p1a4.png` + `invoice_stamp_p1a4.png` · `voucher_no_stamp_p1a4.png` + `voucher_stamp_p1a4.png` · brand-override case: set AUDIT reservation's brand override to a stamped test brand → its documents show that stamp · enabled+empty-URL: docs clean, Settings warning visible · non-admin read-only · print-preview visual check (print CSS) · voucher Word export opened — note absolute-URL behavior. All test changes on staging reverted/recorded; **no real stamp files used**.

## 11. Risks

Migration/schema: **none** (columns live). Document layout: **low-medium** — fixed-size `object-contain` image in an existing/added block; print CSS checked in QA. Broken image: **low** — conditional render only when URL present; invalid URL still yields a browser broken-icon → mitigated by URL validation + preview in Settings. Wrong brand stamp: **low** — single resolved-brand source. Role/security: **low** — existing admin/master gates; stamp URL is not sensitive data. Production: untouched; its migration remains deferred (0052 not applied there — enabling stamps in production waits for the production-migration approval).

## 12. Owner decisions required before implementation

1. **Q1 — URL sources:** manual `stamp_url` (https **or** `/public` static path) — OK? *(Recommended; no upload UI in A4. Note: repo already contains `stamp_intersg.png` — I can move a copy into `karven-app/public/stamps/` when you confirm which brand it belongs to.)*
2. **Q2 — MICE&Travel stamp:** URL/file — later is fine (ship with show_stamp=false).
3. **Q3 — Tempel Travel Caucasus stamp:** URL/file — later is fine.
4. **Q4 — `show_stamp` stays default false** until you enable per brand — confirm.
5. **Q5 — Same image for Invoice and Voucher** per brand — confirm (separate per-doc images would need extra columns → small migration; not recommended now).
6. **Q6 — Enabled + empty URL:** warn-only (recommended, §4) or block save?
7. **Q7 — Placement:** image **replaces** the voucher placeholder box (recommended) and the invoice gets a **new** signature+stamp block above the footer — confirm.
8. **Q8 — Invoice size/placement:** proposed max-height ~90px, right-aligned above footer — confirm or specify.
9. **Q9 — Voucher size/placement:** proposed max-height ~110px in the existing right "Company stamp" spot — confirm or specify.
10. **Q10 — Finance role:** Settings page stays viewable as today (read-only, no edit) — confirm no special stamp visibility for Finance.
11. **Q11 — Production migration remains deferred** until full alpha approval — confirm (stamps unusable in production until then, by design).

## 13. Recommended first slice: **A4.1 (brand model + Settings UI/action + tests, NO document rendering)**

Safest useful start: zero document-layout risk, the columns become manageable, `show_stamp=false` everywhere means nothing visible changes, and it can ship before you provide any stamp file. Then A4.2 (voucher — placeholder already reserved the space) → A4.3 (invoice — new block) → A4.4 (QA/print/Word pass with a test image).

## 14. Acceptance checklist (pre-commit gate)

- [ ] Brand model/action/UI handle stamp_url+show_stamp; old brand rows unaffected (null-safe)
- [ ] URL validation (https or `/`); trim; boolean coercion; warn-on-enabled-without-URL per Q6
- [ ] show_stamp=false → Invoice & Voucher byte-identical to today (live check)
- [ ] Enabled + test URL → stamp renders on Invoice + Voucher, correct size/placement (Q8/Q9), print preview clean
- [ ] Enabled + empty URL → no image, no broken tag, Settings warning
- [ ] Brand-override reservation shows the overriding brand's stamp
- [ ] Other 6 documents zero diff (git guard); resolution chain untouched
- [ ] Admin/master-only editing (UI+action+RLS); Regular read-only verified
- [ ] 361-baseline + new tests green; build+lint green; screenshots; no migration; production untouched; no dependency; nothing committed

## 15. Final recommendation

- **A4 is ready to implement after your §12 answers** — and A4.1 can start immediately even **without** the stamp files (they're needed only to flip `show_stamp` on and run the final visual QA; a placeholder test image covers QA until then).
- **Migration: NOT needed** (0052 columns already on staging). **Production: remains deferred** — note that production doesn't have 0052 yet, so the whole A-series ships to production together with that single approved migration later.
- **Approve next:** §12 answers → A4.1 → stop → review → A4.2/A4.3 → A4.4.

---

**HARD STOP.** Plan only — no code, no migration, no dependency, no commit, no stamp files requested or processed, production untouched. A3/A5 not started. Awaiting owner/auditor review.
