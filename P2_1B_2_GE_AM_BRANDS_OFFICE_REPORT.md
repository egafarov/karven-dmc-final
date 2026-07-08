# P2.1B-2 — GE/AM Brands + Office Sleeping Review Report

**Date:** 7 July 2026 · Risk tier: **GREEN — documentation of a completed RED step** · Session: Fable (no model switch)

---

## 1. Conflict check

No conflict. This documents the completed P2.1B-2 step (create GE/AM brand rows; review office sleeping behavior), accepted as SAFE_TO_CONTINUE_P2_1B_3. Consistent with the merged P2.1B plan and the P2.1B-1b carry-forward that GE/AM brands must carry explicit taglines. No production work is performed in this documentation turn.

## 2. Executive summary

- **P2.1B-2 verdict: SAFE_TO_CONTINUE_P2_1B_3.**
- The two GE/AM brand rows were created successfully in production Settings, each with an explicit (non-empty) tagline, both non-default; the AZ brand remains the sole default.
- The office sleeping toggle was **deferred** (GE/AM left unchanged): a read-only code check showed `office.active` is **cosmetic-only** in the current app, so setting it would not implement real "sleeping" and could mislead. Left for a separate owner decision.

## 3. Preflight

- Git state before work: branch `p0-implementation`, tracked tree clean, HEAD `c43f134`, ahead 0 / behind 0, no locks.
- Production app only (`https://www.karvensoft.com`); no staging.
- No SQL executed; no Supabase project settings changed; no code / migration changes. (One read-only inspection of the local repo was used to determine what `office.active` does — reading source, not touching the database.)

## 4. Brand result

- Brand count after: **3**.
- AZ brand unchanged: **MICE&Travel — INTER SG (AZ)**, `is_default = true` (still the sole default; its Edit form was never opened, so bank stays protected).
- MTI brand created: **MICE&Travel — MTI (GE)**, `is_default = false`, tagline = **"Incoming DMC · Georgia"** (verified persisted via the Edit form).
- TEMPEL brand created: **TEMPEL TRAVEL CAUCASUS (GE/AM)**, `is_default = false`, tagline = **"Incoming DMC · Georgia & Armenia"** (verified persisted via the Edit form).

Note: the brand form has no separate "legal name" field — the legal entity is carried in the brand name, as instructed.

## 5. Sensitive fields

- AZ (INTER SG) bank/requisites: **not opened, read, or printed** — the AZ brand Edit form was deliberately not opened, to avoid surfacing the owner-typed bank values.
- MTI / TEMPEL bank fields: **left empty**.
- MTI / TEMPEL contacts: **left empty** (no confirmed public GE/AM contacts available; see §7).
- Logo / stamp URL fields: **left empty** for both new brands.
- `show_stamp`: **OFF** for both new brands (default; not enabled).

## 6. Office review

- Before: AZ active · GE active · AM virtual active.
- After: **unchanged** (AZ active · GE active · AM virtual active).
- Reason: a read-only source check showed `office.active` is **cosmetic-only** in the current application.
  - `active=false` only dims the office row and shows an "inactive" badge in the `/offices` list.
  - It is **not** consumed anywhere to hide offices from pickers, block reservations, or gate data access/RLS.
  - The only other reference is a delete-fallback hint ("deactivate it instead" when an office is still referenced).
- Conclusion: true "sleeping"/dormancy (hidden from pickers, blocked from new operations) is **not implemented** and would require a future code slice. Setting GE/AM to "inactive" now would apply a potentially misleading label without functional effect, so it was left unchanged pending owner decision.

## 7. Carry-forwards

- **GE/AM contacts** must be filled before any GE/AM document is issued. Blank contacts trigger the same `DEFAULT_BRAND` fallback as the tagline — a document would print the placeholder `sales@miceandtravel.example`. (Owner inputs Q-C1 MTI requisites/contacts, Q-C2 TEMPEL requisites/contacts.)
- **True office "sleeping"** needs a code slice if the owner wants real dormancy rather than a cosmetic label.
- **Tagline fallback** (`d.tagline || DEFAULT_BRAND.tagline`) remains a future code slice — already discovered in P2.1B-1b; mitigated for now by setting explicit taglines on every brand.
- **P2.1B-3 can proceed before these code slices**, because B-3 is FX + commercial defaults and does not depend on brand contacts, office sleeping, or the tagline slice.

## 8. Confirmations

- No quotation / reservation / invoice / payment created.
- No partner / client / traveler / user created.
- No FX / commercial / numbering settings touched.
- No SQL executed.
- No Supabase project settings changed.
- No migrations.
- No code / tests / CI / RLS / package / .gitignore changes.
- No bank values, full IBANs, passwords, hashes, tokens, cookies, keys, or secrets printed.

## 9. Final verdict

**SAFE_TO_CONTINUE_P2_1B_3.**

## 10. Next recommendation

**P2.1B-3 — FX + commercial defaults** (separate RED order; owner provides AZN/GEL/AMD/EUR rates). Consider bundling the small brand tagline/contact fallback fix and the office-sleeping behavior into a code slice alongside P2.1C invoice numbering.

---
*P2.1B-2 documented. No production writes in this turn; no SQL/Supabase/code/migration changes; no secrets. HARD STOP after commit.*
