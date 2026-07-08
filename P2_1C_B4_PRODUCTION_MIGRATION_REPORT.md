# P2.1C-B4 — Production Migration Report (partner invoice numbering, 0060)

**Date:** 8 July 2026 · Risk tier: **RED — production schema apply + read-only verification only** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. This order is the pre-authorized step 4 of the rollout plan (spec merged in PR #12; PR #13 merged the implementation; staging smoke 12/12 PASS in P2.1C-B2). Production was known to be WITHOUT 0060 and with the app already deployed — a safe intermediate state (old 0038 trigger issues INV- numbers which the app-side guard refuses to send). Applying 0060 closes exactly that gap. Nothing here contradicts prior owner decisions.

## 2. Preflight

- Git: branch `p0-implementation`, HEAD = `20f56207b9576b1aecad4c445603bd02e9c9165d` (PR #13 merge) ✓, ahead 0 / behind 0 (fresh fetch) ✓, tracked tree clean ✓, no locks ✓.
- Migration file `karven-app/supabase/migrations/0060_partner_invoice_numbering.sql` verified **byte-identical to HEAD** before apply (empty `git diff HEAD --`).
- The applied SQL = exactly the committed file = exactly what passed staging smoke 12/12.

## 3. Production target confirmation

- Target: **`urlwatjtibfloefdbizd`** — status ACTIVE_HEALTHY, Postgres 17 (verified via project lookup before any write).
- Migration ledger BEFORE apply: foundation … `0059_itinerary_contribution`; **`0060` was NOT present** (preflight requirement 5 confirmed).
- Pre-apply data baseline (read-only): invoices **0**, partners 0, reservations 0, payments 0, quotations 1 (owner's own), `invoice_counter` empty, `partner_invoice_counter` did not exist.

## 4. Staging not touched

Confirmed: the staging ref `gkdevhytpemrziqxzyeq` was **not passed to any tool call in this task**. Every call targeted production only.

## 5. Migration apply result

`0060_partner_invoice_numbering` applied to production: **success**.

## 6. Read-only verification (all PASS)

| Check | Result |
|---|---|
| Migration ledger includes `0060_partner_invoice_numbering` | ✓ (1) |
| `partner_invoice_counter` exists, RLS enabled | ✓ `relrowsecurity = true` |
| Policy count on `partner_invoice_counter` = 0 (deny-all) | ✓ 0 |
| `private.next_partner_invoice_number` exists | ✓ |
| `private.set_invoice_number_v2` exists | ✓ |
| Trigger `invoice_set_number` points to `set_invoice_number_v2` | ✓ |
| Trigger `invoice_block_generic_send` exists | ✓ |
| 0038 `private.next_invoice_number` still exists | ✓ |
| `invoice_counter` table still exists | ✓ |
| Invoice `unique (tenant_id, number)` constraint intact | ✓ |
| No existing invoices renumbered | ✓ trivially — invoice count 0 before AND after |
| No rows inserted/updated/deleted by this task | ✓ counters 0 rows; partners/reservations/payments 0/0/0; quotations still 1 — only schema + migration metadata changed |

## 7–9. Data confirmations

- **No production test data was created** (no smoke writes on production — staging already proved behavior 12/12).
- **No invoice, reservation, quotation, partner, client, traveler, user or payment was created**; nothing sent.
- **No existing invoice was renumbered** (none exist).

## 10. No secrets printed

No connection strings, keys, service-role keys, tokens, passwords, hashes, bank values or IBANs printed or stored. Report secret-scan: clean.

## 11. Issues found

None. Production is now schema-complete for partner invoice numbering: a partner-linked reservation with a valid 2–5 char partner code will receive `CODE-DDMM-SEQ` numbers; partner-less internal drafts still get INV- numbers and remain unsendable (server + DB guard).

## 12. Final verdict

**READY_FOR_FIRST_CONTROLLED_LIVE_INVOICE_PRECHECK.**

## 13. Next recommendation

Controlled first live invoice precheck / owner-side verification — **separate RED order**: owner (or a supervised session) creates the first real partner with its code, a real confirmed reservation, issues the first live invoice in the production UI, and verifies the number format/sequence on the document before sending. No invoice may be sent until that precheck passes.

---
*P2.1C-B4 recorded. Production schema apply + read-only verification only; staging untouched; no data writes; no push/PR/deploy. HARD STOP after commit.*
