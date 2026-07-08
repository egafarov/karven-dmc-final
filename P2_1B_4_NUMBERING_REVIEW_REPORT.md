# P2.1B-4 — Numbering Review Report (quotation / reservation / invoice)

**Date:** 8 July 2026 · Risk tier: **RED-lite — read-only review + this report** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. This order (review + document, change nothing) is consistent with:

- Owner decisions of 2 Jul 2026 (P1-A3): reservation/quotation patterns configurable, **invoice numbering deliberately NOT pattern-configurable (D1)**, no `{SEQ}` counters (D6), `{RAND4}` mandatory (D8), existing numbers never renumbered (D3).
- Owner decision of 30 Jun 2026 (Option A): cancel-with-reason + re-issue; per-tenant sequential `INV-00001` via DB trigger (migration 0038).
- P2.1B-3 outcomes (PR #10, merge `33abccb`): FX/markup/validity saved; numbering explicitly deferred to this review.
- New owner decisions in this order (manual tour-code OK for Alpha; generic `INV-NNNNN` forbidden on live invoices; partner-only sequence; no annual reset; not partner × legal entity; P2.1C mandatory) — these **contradict the current invoice implementation by design**; that gap is the subject of P2.1C, not a conflict of this order.

## 2. Preflight

- Branch `p0-implementation`; HEAD = `33abccb22287deff0a4b131749b09b0f7dce80cb` (PR #10 merge) — includes 33abccb ✓.
- `ahead 0 / behind 0` after fresh `git fetch` ✓. Tracked tree clean ✓ (3 known untracked files untouched). No `.git` locks ✓.
- All git operations on the Windows host (sandbox git not used for this repo, per 8 Jul rule).

## 3. Current numbering settings / behavior (verified read-only)

**Production Settings UI (www.karvensoft.com/settings, viewed 8 Jul, nothing saved):**

- Section **“Document numbering rules”** exists with two fields only:
  - Reservation code pattern: `R-{YY}{MM}{DD}-{RAND4}` (preview `R-260708-CE03`)
  - Quotation number pattern: `Q-{YY}{MM}{DD}-{RAND4}` (preview `Q-260708-3E3C`)
  - Both are the built-in defaults — production has never customized `config.numbering`.
- UI states: tokens `{YY} {YYYY} {MM} {DD} {RAND4}`, `{RAND4}` required, applies to **new** numbers only, and “**Invoice numbers are sequential (INV-00001) by design and are not pattern-configurable.**”
- No invoice-number field exists anywhere in Settings; there is no UI to set or override an invoice number.

**Code (read-only inspection):**

- `src/lib/settings/numbering.ts` — pattern engine: whitelist tokens, `{RAND4}` mandatory, ≤40 chars, literals `A–Z a–z 0–9 - _ /`; invalid patterns silently fall back to defaults; numbers rendered only when first issued.
- Quotation number: assigned server-side at save (`src/app/quote/actions.ts` → `renderNumber(quotation pattern)`), stored in `snapshot.quoteNumber`, never renumbered afterwards.
- **Tour code: separate manual free-text field** on /quote (`headerMeta.tourCode`, cap 160 chars, no format restriction), printed as “Tour code” on documents. Independent of the auto Q-number.
- Reservation code: `renderNumber(reservation pattern)` at convert (`quote/actions.ts:168`).
- Invoice number: the app **sends no number on insert** (`src/app/invoices/actions.ts` — “number assigned by DB sequence trigger”). Migration `0038`: BEFORE INSERT trigger fills empty `number` from per-tenant `invoice_counter` (deny-all RLS, SECURITY DEFINER `private.next_invoice_number`, search_path pinned in 0040) → `INV-` + 5-digit sequence, continuous, **no reset of any kind**; re-issue after cancel consumes the next number. Delete of invoices/payments denied at DB (0054) — sequence continuity protected. `makeInvoiceNumber()` (`INV-YYMMDD-XXXX` in `lib/invoice/lines.ts`) is legacy/test-only — not called on the production insert path.
- Note: the 0038 trigger fills only **empty** numbers, so a future app-supplied number (P2.1C) can pass through without touching the trigger — useful for the P2.1C design.
- Invoice counter *data* state in production was NOT queried (SQL forbidden by this order); per the Phase-0 audit (prod data-empty) no live invoices are expected to exist.

## 4. Quotation numbering verdict

**SAFE for Alpha.** The auto Q-number (`Q-260708-3E3C` style) is an internal document id; the commercial identifier is the **manual tour-code**, which staff can type freely (e.g. `WG-2026AZGEAM-5NH-01` — fits the 160-char free-text field with `-` allowed). This matches the owner decision “quotation tour-code can remain manual in Alpha”. Uniqueness semantics of `{RAND4}` are unchanged from pre-P1-A3 behavior (D8) and acceptable at Alpha volume.

## 5. Invoice numbering verdict

**NOT safe for live invoices.** Current behavior produces exactly the forbidden generic style (`INV-00001`, per-tenant global sequence):

- not partner-based (required: partner-only sequence, `WGN-2706-03` style);
- no partner prefix/short code exists on the partner record;
- nothing prevents a generic `INV-NNNNN` invoice from being sent to a partner today.

The only compliant properties already present: **no annual reset** and **not partner × legal entity** (sequence is tenant-wide). Verdict: current numbering is acceptable **only for internal test invoices**; **no partner-facing invoice may be issued before P2.1C**.

## 6. Alpha safety rules

1. Quotations and reservations may be used freely; type the tour-code manually in the /quote header field.
2. **Do not send any invoice to a partner until P2.1C ships.** Generic `INV-NNNNN` numbers are forbidden on live invoices (owner rule).
3. Do not try to work around the number by hand: there is no UI field and the app sends none; the DB trigger controls it. No SQL workarounds.
4. Leave “Document numbering rules” in Settings at the current defaults until P2.1C lands (they affect reservation/quotation only).
5. If a test invoice is ever created in production, cancel it with a reason (Option A) and treat its number as consumed — the sequence does not reuse numbers.

## 7. P2.1C required scope (confirmed from owner decisions + found architecture)

1. **Partner short code** field on partner (e.g. `WGN`), validated, unique per tenant, editable by Master/Admin.
2. **Per-partner running sequence**: counter keyed `tenant_id + partner_id`; **no annual reset**; **not partner × legal entity**; same deny-all + SECURITY DEFINER pattern as `invoice_counter` (0038/0040).
3. **Live number format `WGN-2706-03`** = partner code + middle block + running number. **Open format questions for P2.1C kickoff (owner):** (a) exact meaning of “2706” — e.g. DDMM of invoice date, tour start date, or other; (b) running-number width/padding (`03` → 2 digits; behavior after 99). These are spec details inside P2.1C, not blockers to starting it.
4. Assignment path: app supplies the partner-based number in the insert (0038 trigger already yields to non-empty numbers) or the trigger is extended; keep Option A cancel/re-issue semantics (re-issue consumes the next per-partner number).
5. **Hard guard against generic numbers on live invoices**: server-side block at send time (and preferably a DB-level check) so an invoice with an `INV-%` number can never reach `sent`.
6. No renumbering of any existing/test invoices (D3); prod is data-empty, so no migration of historical numbers is expected.
7. Tests + DECISIONS.md entry in the same slice. Bundle candidates per P2.1B-3: Leaders/FOC falsy-zero fix + conditional 0/1 rule, `DEFAULT_BRAND` tagline/contact fallback fix, pre-Beta CHD wording confirmation.

## 8. Confirmations

- **No production writes** — Settings viewed read-only; no Save/toggle/Edit pressed; only scrolling.
- **No quotation, reservation, invoice, payment, partner, client, traveler or user created** (review question 6: confirmed — no invoice was created during this review).
- Brands, bank/requisites, offices, FX/commercial defaults, Supabase settings — untouched.
- No SQL executed; no migrations run.
- No code/tests/CI/RLS/package/.gitignore changes — the only new file is this report.
- No secrets, passwords, hashes, tokens, cookies, keys, bank values or IBANs printed (bank textarea observed empty; brand bank fields not opened).
- **P2.1C remains mandatory before the first live invoice** (review question 7: confirmed).

## 9. Final verdict

**SAFE_TO_START_P2_1C.**

Quotation side is Alpha-safe as-is (manual tour-code + auto internal Q-number). Invoice side is confirmed non-compliant for live use exactly as the owner assumed; the required P2.1C scope is fully identified, with two small format questions queued for its kickoff. Nothing blocks P2, and nothing else in numbering needs owner review before P2.1C.

## 10. Next recommendation

**P2.1C — partner invoice numbering app-code slice, mandatory before the first live invoice** (partner short code, per-partner sequence, WGN-style format, generic-number guard), ideally bundled with the P2.1B-3 carry-forwards listed in §7.7.

---
*P2.1B-4 recorded. Read-only review; only this report is committed. No SQL/Supabase/code/migration changes; no secrets. HARD STOP after commit.*
