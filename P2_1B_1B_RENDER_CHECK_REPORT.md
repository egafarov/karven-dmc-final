# P2.1B-1b — AZ Document-Render Check Report

**Date:** 7 July 2026 · Risk tier: **RED-lite — production render check + UI cleanup** · Session: Fable (no model switch)

---

## 1. Conflict check

No conflict. This records the P2.1B-1b Sales Itinerary render check and the owner-approved cleanup (clear brand-row tagline if safe; optionally Expire the TEST quote). One finding changed the tagline action (see §6): the tagline is a hardcoded code fallback, so it cannot be blanked via the UI — the tagline cleanup was stopped and reported rather than forced, consistent with the "UI-only, do not edit code" constraint.

## 2. Preflight

- Git: branch `p0-implementation`, tracked tree clean, HEAD `b05ed92`, ahead 0 / behind 0, no locks.
- Production app only (`https://www.karvensoft.com`); no staging.
- Verification policy honoured: UI-only; the brand form was **not** screenshotted or bulk-read, to avoid surfacing the owner-typed bank values. The tagline field was located by targeted element lookup, and the render was verified from the generated document text.

## 3. Sales Itinerary verdict

**PASS.** Rendered from a dry-run AZ quotation (Sept 2026). Header and footer show the AZ brand correctly; accommodation is Azerbaijan-only; document type is correctly "a commercial quotation, not a confirmed reservation."

## 4. Voucher verdict

**NOT RENDERED — blocked by design.** In this app the Voucher renders only from a reservation (`/reservations/[id]/voucher`), and reservation creation is forbidden by the order. The Voucher reuses the same brand block already verified on the Sales Itinerary; its only extra element (the stamp) cannot render yet because `stamp_url` is empty. Deferred to a later controlled reservation/invoice test.

## 5. Dry-run artifact

- Quote title: **TEST AZ BRAND RENDER — DELETE** (also tour code and free-text partner "TEST — DELETE").
- Status after cleanup: **Expired** (was Draft; moved via the pipeline "Change to → Expired"; Draft count 0 / Expired count 1). Not converted; history preserved.
- No real partner/client record (free-text partner only); no traveler/personal data.
- No reservation, no invoice, no payment created.

## 6. Brand verification

- Brand label correct: **yes** — "MICE&Travel — INTER SG (AZ)" on header and footer.
- No GE / AM / TEMPEL / MTI entity: **confirmed** — only the INTER SG (AZ) entity appears. (The word "Georgia" appears solely inside the tagline as a market descriptor; all hotels are Azerbaijan.)
- Contacts correct: **yes** — `info@miceandtravel.com · +994 50 2500880`.
- Tagline cleared: **NO — and not clearable via UI.** The rendered tagline "Incoming DMC · Azerbaijan & Georgia" is a **hardcoded fallback in the app code**: `tagline: d.tagline || DEFAULT_BRAND.tagline`, with `DEFAULT_BRAND.tagline = "Incoming DMC · Azerbaijan & Georgia"`. Whenever a brand row's tagline is empty, the code substitutes this default. Therefore clearing the field in the UI does not remove it. Making the tagline truly blank requires a small code change (e.g. `d.tagline ?? ""`), which is out of scope for this UI-only order. No brand-form field was saved in this step.
- Logo / stamp URLs still empty: **yes** (per P2.1B-1 masked verification; the rendered document shows no logo image, consistent with an empty logo URL).

## 7. Address / office 903

Not verifiable on the Sales Itinerary — that document does not print the company address at all (it prints name, tagline, email, phone only). The office-903 address prints on the **Invoice**. Deferred to a later controlled reservation/invoice document test (same test that will cover the Voucher).

## 8. Confirmations

- No SQL executed.
- No Supabase settings changed.
- No code / tests / CI / RLS / package / migrations changed.
- No reservation / invoice / payment / real partner / traveler data created.
- No bank details, IBANs, passwords, hashes, tokens, or secrets printed (the brand form was never screenshotted/bulk-read).

## 9. Final verdict

**SAFE_TO_CONTINUE_P2_1B_2.**

The AZ brand renders correctly with the right entity and contacts; the open items are non-blocking: (a) the tagline is a cosmetic hardcoded default requiring a future small code slice; (b) address + Voucher verification are deferred to a later invoice/reservation test.

## 10. Important carry-forward for P2.1B-2

Because of the hardcoded fallback in §6, **any GE/AM brand (MTI, TEMPEL) whose tagline is left blank will also print "Incoming DMC · Azerbaijan & Georgia"** — a MICE&Travel descriptor that is wrong on a TEMPEL/MTI document. Mitigation for B-2: set each GE/AM brand's tagline to an explicit, correct value (non-empty overrides the default), or schedule the small code slice to make the tagline fully configurable/blankable. Track the tagline code slice alongside the P2.1C invoice-numbering slice.

## Next recommendation

**P2.1B-2 — GE/AM brands + office sleeping review** (separate RED order), incorporating the §10 tagline caveat. Defer address/Voucher checks to a later controlled invoice/reservation render test.

---
*P2.1B-1b complete. No reservation/invoice/payment; no SQL/Supabase/code/migration changes; no secrets. HARD STOP after commit.*
