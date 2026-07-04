# P1-A3 — Document Numbering Rules: Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented, no migration created.**
**Branch:** `p0-implementation` (latest `eef03ec`, tracked clean).
**Inputs:** live inspection of `lib/quote/status.ts` (`makeReservationCode`), `lib/invoice/lines.ts` (`makeInvoiceNumber`), `app/invoices/actions.ts` (invoice issue flow), migrations **0009** (reservation `unique(tenant_id, code)`), **0013** (invoice `unique(tenant_id, number)`), **0038** (invoice numbering trigger — see the finding below), quote save/version/template paths, config helpers A1/A2, doc display points.

---

## 1. Executive summary — with one critical inspection finding

> **⚠ FINDING (contradicts the Q1 planning assumption — flagged per your standing rule):**
> **Invoices are NOT numbered `INV-YYMMDD-XXXX` today.** Migration **0038** gives every invoice a **true per-tenant sequential number `INV-00001`** via a locked DB counter + BEFORE-INSERT trigger — a deliberate, already-shipped part of the approved cancel/re-issue design (immutable sent invoices, gap-free audit). The app helper `makeInvoiceNumber` (INV-YYMMDD-XXXX) is **dead code in the live flow** (used only by its own unit test); the fixture number "INV-261101-AUD1" was seeded by the audit, not generated.
> **Consequence:** an app-level invoice pattern would fight the DB trigger, and changing the `INV-` prefix/format lives inside a DB function ⇒ **would require a migration** and would touch approved financial-numbering behavior. **Recommendation: EXCLUDE invoice numbering from A3** (keep the existing sequential system untouched); a configurable invoice prefix can be a separate, owner-approved migration batch later if ever wanted.

With that correction, A3 delivers: configurable **reservation-code** and **quotation-number** patterns (tokens + mandatory random tail, **no `{SEQ}`/counters** per your constraint — noting the invoice counter above is pre-existing DB behavior, not something A3 adds), plus **quotations get a number for the first time**. **No migration.** Ready to implement after §13.

## 2. Current state (verified)

- **Invoice:** DB trigger `set_invoice_number` → `INV-{5-digit per-tenant sequence}`; app inserts `number=null`; `unique(tenant_id, number)`; cancel/re-issue keeps cancelled numbers. **Not pattern-drivable without a migration.**
- **Reservation:** app-side `makeReservationCode()` at convert → `R-{YY}{MM}{DD}-{RAND4}` (RAND4 = 4 hex chars from `Math.random`, injectable for tests); `unique(tenant_id, code)` — a same-day collision (p≈1/65536) would surface as an insert error (accepted today; unchanged by A3).
- **Quotation:** **no number at all** — identified by title + version; pipeline shows `title v{n}`; Sales Itinerary shows "Quotation · v{n}".
- **Display today:** reservation code on cockpit/card/docs/voucher (`VCH-` derived)/reports; invoice number on invoice/dashboard/header (P0-2).

## 3. Proposed A3 scope (adjusted)

| Part | Detail | Migration | Files |
|---|---|---|---|
| **A3.1 Numbering lib** | `lib/settings/numbering.ts`: token renderer (`{YY}{YYYY}{MM}{DD}{RAND4}`), pattern validation, config section parser; **default-equality regression** (empty config ⇒ `R-…` byte-format-identical to `makeReservationCode` today) | No | new lib + tests |
| **A3.2 Settings UI/action** | "Document numbering rules" card: **reservation + quotation** pattern fields (+ read-only note that invoice numbering is sequential by design), reset-to-default, admin/master-only save action merging only `config.numbering` | No | settings managers/actions, config.ts |
| **A3.3 Reservation wiring** | `convertToReservation` renders the configured pattern (fallback = current format); collision semantics unchanged (RAND4 mandatory) | No | `quote/actions.ts` (one line), status.ts helper kept as fallback |
| **A3.4 Quotation number** | assigned at **save** (fresh and version saves each get their own number), stored in the **snapshot** (recommended — §6), shown on pipeline list + Sales Itinerary header; old quotes show nothing/— gracefully | No | QuoteClient save payload or save actions, quotations/page list, sales-itinerary header |
| **A3.5 QA + report** | staging flip/restore of patterns; old records untouched; screenshots; verification report | No | QA scripts |
| **Out of scope** | invoice pattern (finding above), `{SEQ}`/counters, per-office/per-partner sequences, renumbering, A5/B/D/E/F/G | — | — |

Collision risk: unchanged for reservations (mandatory `{RAND4}` enforced by validation); quotation numbers have no unique constraint (snapshot value) — a cosmetic collision is possible and harmless (also mitigated by RAND4). Retroactivity risk: none — generators run only on new saves/converts. Role risk: existing 3-layer Settings gate. Rollback: one revert; config keys inert; snapshot `quoteNumber` inert if unused.

## 4. Proposed config shape (additive)

```json
{
  "numbering": {
    "reservation": "R-{YY}{MM}{DD}-{RAND4}",
    "quotation":  "Q-{YY}{MM}{DD}-{RAND4}"
  }
}
```
*(No `invoice` key — see §1. All existing sections — fxDefaults, quoteDefaults, documentDefaults, brand stamp columns — untouched; same per-key merge discipline.)*

## 5. Token rules

Supported: `{YY}` `{YYYY}` `{MM}` `{DD}` `{RAND4}` (4 uppercase hex chars, same generator/injectability as today). Literal chars: `A–Z a–z 0–9 - _ /`, max length 40. **Validation:** pattern must contain `{RAND4}` (uniqueness), no unknown `{...}` tokens, no `{SEQ}`; invalid/empty pattern ⇒ **built-in default silently used** (config coercion style of A1/A2) + Settings shows the effective value.

## 6. Quotation number storage analysis (key design point)

| Option | Migration | Stability | Behavior |
|---|---|---|---|
| **A — snapshot field `quoteNumber` (RECOMMENDED)** | none | number frozen forever at save (like all snapshot data) | assigned at fresh/version save (each row = its own number); old quotes have no key → show "—"; templates don't get numbers (not offers); read via a tolerant helper (headerMeta pattern, proven 3×) |
| B — display-only derivation (from created_at/id) | none | **unstable**: changing the pattern would retroactively re-label every old quote — violates Q3's spirit; id fragments are ugly | rejected |
| C — new DB column | **yes** | stable + queryable | contradicts the no-migration preference; benefits (SQL search by number) not needed at alpha — deferred |

**Recommendation: A.** Version-save numbering choice (new number per version, recommended — each saved revision is a distinct referenceable offer) is confirmed in §13.

## 7. Backward compatibility

Existing invoice numbers: untouched (system not modified at all). Existing reservation codes: never renumbered; new converts only. Existing quotes: no number key → pipeline/doc render nothing/"—". Old documents unchanged. Empty config ⇒ reservation format byte-identical (regression test); quotation numbering simply starts existing.

## 8. Settings UI proposal

Card **"Document numbering rules"**: two pattern inputs (reservation, quotation) with helper text listing allowed tokens + "must contain {RAND4}"; live preview of a sample rendered number; **info line: "Invoice numbers are sequential (INV-00001) by design and are not pattern-configurable"**; reset-to-defaults button; admin/master edit, read-only otherwise (standard fieldset pattern); validation message on bad tokens.

## 9. Server action / validation

`saveNumbering` — admin/master guard; validates per §5 (length, token whitelist, `{RAND4}` required, safe literals); merges only `config.numbering` (all other sections + future keys preserved); server-side coercion mirrors the parser; no production, no secrets.

## 10. Tests

Renderer token matrix (`{YY}/{YYYY}/{MM}/{DD}/{RAND4}` with injected date/rand); **default-equality regression: rendered default ≡ `makeReservationCode()` output format** (and byte-equal with the same injected inputs); invalid patterns (unknown token, missing RAND4, >40 chars, `{SEQ}`) → fallback; parser junk-safety + cross-section isolation (fx/quoteDefaults/documentDefaults/stamp untouched); action merge round-trip; quotation number assigned at fresh + version save, absent for old snapshots (tolerant reader), stable through reopen; reservation convert uses pattern with fallback; old records untouched (nothing regenerates). Baseline 367 green.

## 11. Browser QA plan (staging)

Settings card render/save (SQL round-trip; standing admin-cookie note) · new quote save → number visible on pipeline + Sales Itinerary header; reopen keeps it; version save gets a new one · old AUDIT quotes show "—" · pattern flip (e.g. `Q-{YYYY}-{RAND4}`) → next new quote uses it, existing numbers unchanged → restore defaults (recorded) · convert → reservation code follows pattern; existing R-codes unchanged · invoice creation still yields sequential `INV-…` (untouched path) · non-admin read-only. Screenshots: `settings_numbering_a3.png`, `quote_number_a3.png`, `sales_itinerary_number_a3.png`.

## 12. Risks

Migration: **none**. Collision: unchanged (RAND4 enforced). Business-document: low — invoice system deliberately untouched; reservation/quote formats default-identical. Old-record: none (generation-time only). Quotation storage: low (proven snapshot pattern; inert key). Role/security: low. **Process risk resolved:** the Q1 invoice assumption vs. 0038 reality is surfaced here rather than silently "fixed" (§1).

## 13. Owner decisions required before implementation

1. **D1 — Invoice exclusion:** confirm A3 leaves the existing sequential invoice numbering (0038) untouched and drops the invoice pattern from scope. *(Alternative — configurable invoice prefix — needs a separate approved migration batch.)*
2. **D2 — Default patterns:** reservation `R-{YY}{MM}{DD}-{RAND4}` (= today), quotation `Q-{YY}{MM}{DD}-{RAND4}` — confirm or supply formats (brand/office prefixes are NOT supported in A3 — future).
3. **D3 — Quotation storage:** approve snapshot option A (§6).
4. **D4 — Version numbering:** each saved version gets its own new number (recommended) — confirm, or root-number+version display?
5. **D5 — Display:** pipeline list + Sales Itinerary header now; quotation-detail/builder badge and the reservation header's source-quote label inspected as future riders — confirm this split.
6. **D6 — No `{SEQ}`/counters in A3** (pre-existing invoice counter stays as-is) — confirm.
7. **D7 — Reset-to-default button** — confirm.
8. **D8 — Token set** `{YY}{YYYY}{MM}{DD}{RAND4}` + `{RAND4}` mandatory — confirm.
9. **D9 — Production stays untouched** (0052 & everything else deferred) — confirm.

## 14. Recommended implementation order

A3.1 lib+tests (regression guard first) → A3.2 Settings UI/action → A3.3 reservation wiring → A3.4 quotation number (save + display) → A3.5 QA + verification report. One commit after review.

## 15. Acceptance checklist

- [ ] Empty config ⇒ reservation codes byte-format-identical (unit + live); invoice flow untouched and still sequential
- [ ] Configured patterns apply to NEW numbers only; every stored number unchanged (live)
- [ ] Quotation numbers: assigned at save (fresh+version), snapshot-stored, stable on reopen, shown on pipeline + doc, "—" for old quotes
- [ ] `{RAND4}` enforced; invalid patterns fall back; `{SEQ}` rejected
- [ ] Config merge preserves fx/quoteDefaults/documentDefaults/stamp + future keys
- [ ] Admin/master-only (3 layers); Regular read-only verified
- [ ] 367-baseline + new tests green; build+lint green; guard paths zero diff; screenshots; flips restored
- [ ] No migration; production untouched; no dependency; nothing committed; A5/B/D/E/F/G not started

## 16. Final recommendation

A3 is **ready after §13** — the single blocking decision is **D1** (accept the invoice-exclusion correction); D2–D9 have recommended defaults. **Migration: NOT needed** for the recommended scope. Production untouched.

---

**HARD STOP.** Plan only — no code, no migration, no dependency, no commit, production untouched. Awaiting owner/auditor review, especially the §1 finding / D1.
