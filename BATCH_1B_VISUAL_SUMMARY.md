# BATCH 1B — Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production. No financial data modified (invoice inspected in its existing `sent` state).
**Fixture:** `AUDIT-VISUAL-001` (staging). **HARD STOP after this batch. No Batch 2, no Phase 6, no fixes.**

---

## 1. Screens checked (3)
| # | App route | Prototype |
|---|---|---|
| 1 | `/reservations/aa000000-…/rooming-list` | `DMC_Rooming_List.html` (P27) |
| 2 | `/reservations/aa000000-…/voucher` | `DMC_Voucher.html` (P32) |
| 3 | `/invoices/aa000000-…-f1` (status `sent`) | `DMC_Invoice.html` (P12) |

## 2. Screenshots created (6, full-page, on disk)
`prototype_audit/screenshots/prototypes/`: `DMC_Rooming_List.png`, `DMC_Voucher.png`, `DMC_Invoice.png`.
`prototype_audit/screenshots/app/`: `rooming_list_AUDIT.png`, `voucher_AUDIT.png`, `invoice_AUDIT.png`.

## 3. Verdicts
| Module | Verdict |
|---|---|
| Rooming List (P27) | **PARTIALLY MATCHES** |
| Voucher (P32) | **PARTIALLY MATCHES** |
| Invoice (P12) | **PARTIALLY MATCHES** |

## 4. Matched (present & correct)
- **Rooming List:** columns **Room / Type / Guest / Passport / Nationality**; room-type summary line (2×TWIN, 1×DBL, 2×SGL); Word + Print/PDF; **no partner name shown → disintermediation OK**; no-name-placeholder support.
- **Voucher:** one general voucher for the whole tour; **PDF + Word**; accommodation schedule; included services; emergency/ops contact; **Issued-by + authorised-signature + company-stamp block**; "payable by <DMC>" wording; agent/partner shown (same as prototype "Issued to").
- **Invoice:** invoice number; Bill-to (partner); reservation + dates; line table (desc/qty/unit/amount); **Total / Paid / Balance due**; currency USD; **`sent` = locked/read-only** (no Save, no line edit); status workflow (Mark paid / Mark cancelled); **Cancel… requires a reason** (recorded in audit log); **Re-issue** appears once cancelled; payments panel (partial, void).

## 5. Matched with approved improvements
- **Brand:** app renders the real **MICE&Travel** tenant brand (prototype uses M&T / INTER SG placeholders).
- **Invoice controls:** server-side invoice numbering + audit-logged **cancel-with-required-reason** and **re-issue** flow (cleaner than the prototype's free Save).

## 6. Partial (per module)
- **Rooming List** — missing the Notes column, Excel export, the per-hotel sheet selector, and the operator-checks block (see §8).
- **Voucher** — accommodation lacks a **City** column; a single emergency contact vs the prototype's per-country list; the company stamp is an **empty placeholder** (no stamp image wired); lighter header (no "Confirmed" badge / voucher date / tour-code chrome).
- **Invoice** — no Word/Excel export; **no stamp/signature block on the invoice** (the prototype marks the stamp "mandatory for this brand"); bank details only as free-text notes (no structured block); no Proforma/Scope toggles.

## 7. Different without approval
**None confirmed as visual drift.** Differences are missing blocks, technical adaptations, or an approved deferral (below). The voucher showing the agent name **matches** the prototype (not drift).

## 8. Missing buttons / exports / sections (classified)
**Rooming List (P27):**
- **Excel export** — missing function block (corroborates Phase 5).
- **Notes column** (e.g. honeymoon / FOC-tour-leader / early-check-in / passport-pending) — missing visual block.
- **Operator-checks block** (screen-only): beds-vs-pax match, "N beds without a name" count, "N without passport" count, **Show-passport toggle** — missing visual block.
- **Per-hotel rooming sheet selector** ("hotel 1/5", per-hotel check-in/out) — **owner-approved deferral**; app renders one whole-tour sheet (necessary technical adaptation).

**Voucher (P32):**
- **City column** in accommodation — missing (minor) visual block.
- **Per-country emergency contacts** (app shows one) — missing visual block.
- **Embedded company stamp image** — app shows an empty "Company stamp" placeholder (stamp asset not wired) — necessary technical adaptation.

**Invoice (P12):**
- **Word export** and **Excel export** — missing function blocks (corroborates Phase 5).
- **Stamp / signature block on the invoice** — missing visual block (prototype: "mandatory for this brand").
- **Structured Bank Details block** (Beneficiary / IBAN / SWIFT / correspondent) — app carries bank details only as free-text notes (from brand) — technical adaptation.
- **Proforma toggle, Scope selector, Subtotal line** — missing function blocks.
- **VAT / tax line** — not shown → **owner-approved deferral** (MVP has no VAT/ƏDV).

## 9. Questions for the owner
1. **Exports:** confirm Excel (Rooming + Invoice) and **Word (Invoice)** are real gaps to build (Word/PDF exist on the other docs; the invoice has Print/PDF only)?
2. **Invoice stamp/signature:** add the stamp/signature block to the invoice (prototype marks it mandatory), and a **structured Bank Details block** vs the current free-text notes?
3. **Rooming List:** build the **Notes column** + the **operator-checks block** (beds/pax match, no-name & passport counts, show-passport toggle)? Keep **per-hotel sheets** as an approved deferral?
4. **Voucher:** add a **City** column + **per-country emergency contacts**, and wire the real **company stamp image**?
5. **Draft-editable invoice** was confirmed from code (lines editable only while `draft`); the `sent` fixture shows the locked state. Want a paired **draft** screenshot too (needs a brief status toggle), or is code-confirmation enough?

## 10. Security housekeeping (capture harness)
`prototype_audit/_capture/` (which contains `cookies.json` with session tokens) is **untracked (`??`) and has never been committed** — it is safely outside all git commits. However it is **not** listed in `.gitignore`, so a blind `git add .` could stage it. No token values appear in any report. **At the end of Phase 4 I will ask whether to delete `cookies.json` / the whole `_capture` harness** (per your instruction). For now: untracked, uncommitted, but recommend gitignoring or deleting it — not done (read-only).
