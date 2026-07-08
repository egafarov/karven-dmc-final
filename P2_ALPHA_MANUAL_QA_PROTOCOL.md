# P2 — Alpha Manual QA Protocol

**Date:** 8 July 2026 · Risk tier: **GREEN — planning/documentation only** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. The owner explicitly defers the "first controlled live invoice precheck" (previously the recommended next step) and opens an **Alpha / manual QA phase** instead. This is an owner scheduling decision, fully compatible with everything already shipped: all technical guards remain active in production (generic `INV-%` numbers cannot be sent at server or DB level; archived/financial locks and role gates unchanged). Nothing in this protocol touches production, staging, code, or data.

## 2. Current state summary

- **P2.1C is technically complete**: implementation merged (PR #13), staging smoke 12/12 PASS, production migration `0060` applied and verified 14/14 (PR #14 documents it).
- **Production schema is complete for partner invoice numbering** (`PARTNER_CODE-DDMM-SEQ`, e.g. `WGN-2706-03`).
- **First live invoice precheck is DEFERRED** by owner decision — it will happen only after Alpha QA and the resulting fix roadmap.
- **No real operational use yet.** Production contains no partners, reservations, invoices or payments (1 owner test quotation only).

## 3. Alpha testing rules

1. **Test data only.** Fictional partners, clients, tours and prices. Nothing entered in Alpha is real business.
2. **No partner-facing sending of any kind** — no emails, PDFs, links or documents go to any partner or client.
3. **No real invoice sending.** Invoices may exist as **drafts only**.
4. **No payment creation.**
5. **No `sent` or `paid` status on anything** unless explicitly approved later in a separate RED order. (The system already blocks sending `INV-%` numbers; partner-numbered invoices are technically sendable — in Alpha, simply never click "Mark sent".)
6. **No real traveler personal data** unless truly unavoidable — and then only with explicit owner approval; prefer invented names.
7. **Label everything**: use `TEST`, `ALPHA`, or `DO NOT SEND` in titles, partner names, tour codes and notes wherever a field allows it (e.g. partner "TEST Wagner Alpha", tour code `TEST-2026AZ-01`).

## 4. Owner testing workflow

The owner tests the app manually and records every observation in a **Word file** (uploaded later for consolidation).

**Issue categories:** bug · wrong calculation · wrong wording · missing field · UX inconvenience · document/PDF issue · invoice issue · reservation issue · partner/client issue · multi-office issue · future wish / not urgent.

**Each issue entry should contain:**

| Field | Meaning |
|---|---|
| Screen/page | e.g. /quote, Reservation card, Settings → Brands |
| What I tried to do | one sentence |
| What happened | actual behavior / exact error text |
| What should happen | expected behavior |
| Screenshot | paste if useful (crop out bank/requisite values) |
| Urgency | blocker / important / minor / wish |

## 5. Suggested Word file structure

- **Section 1: Critical blockers** (cannot continue testing)
- **Section 2: Calculation / pricing issues** (numbers wrong anywhere)
- **Section 3: Reservation workflow issues** (statuses, holds, deadlines, archive)
- **Section 4: Invoice / document issues** (numbering, layout, PDF, wording)
- **Section 5: Partner / client / company settings** (CRM fields, brands, requisites)
- **Section 6: Multi-office / multi-country issues** (AZ/GE/AM visibility, co-work, segments)
- **Section 7: UX / text / design improvements**
- **Section 8: Later wishes / Beta backlog**

## 6. Safe testing order

**Phase A — foundation (no money objects):** login, password behavior, navigation; Settings read-through (brands list, offices, defaults — look, don't retype bank fields); create TEST partners/clients (valid 2–5 char codes, e.g. `TWGN`); quotation basics (create, edit, save, statuses Draft→Sent* — *quotation "Sent" is an internal status label, not an actual sending action, safe to use); reservation basics (convert, statuses, card).

**Phase B — single country:** AZ-only reservation; full quote → reservation flow; **invoice draft only** (partner-linked → expect `CODE-DDMM-NN` number; partner-less → expect `INV-…` + amber "not sendable" warning); document previews (Sales Itinerary, Final Itinerary, Voucher, Rooming, Guide Sheet); print/PDF preview; **do not send anything**. Practical note: give test reservations **future start dates** — money edits lock for regular roles once a tour starts, and completed tours auto-archive after 14 days (0037/cron), which would freeze the test row.

**Phase C — complexity:** AZ+GE and AZ+GE+AM scenarios; multi-office visibility (who sees what per role); multiple brands / legal entities on documents; invoice **draft** numbering checks per partner (01, 02, cancel → next number); still **do not send**.

**Phase D — only after the roadmap fixes are implemented:** controlled first live invoice precheck (separate RED order, owner present).

## 7. Safety stops — stop immediately and note it if:

- a page asks to **send** something externally (email, share link, partner notification);
- an invoice is about to become **sent** or **paid**;
- a flow seems to require **real partner/customer data** — stop and ask;
- **bank details / requisites** are visible — fine to look, but do **not** copy them into notes or screenshots;
- you are **unsure whether an action writes real business data** — stop first, ask, then act.

## 8. Future consolidation plan (when the Word file is uploaded)

1. Convert the notes into a **clean issue register** (one row per issue, stable IDs).
2. **Group by module** (pricing, quotation, reservation, invoice/docs, settings, multi-office, UX).
3. **Classify by severity** (blocker / major / minor / polish).
4. **Separate bugs from wishes** (fix plan vs Beta backlog).
5. Cut the fix plan into **implementation batches** (small, testable slices in the proven B1→B2→B3 rhythm: code+tests → staging → PR).
6. Prepare the Claude order/prompt for **one slice at a time**, each with its own conflict check, scope fence and verification.

Known carry-forwards already queued for the roadmap: Leaders/FOC falsy-zero + conditional 0/1 rule, `DEFAULT_BRAND` tagline/contact fallback, CHD wording confirmation (pre-Beta), office-sleeping behavior (needs owner decision).

## 9. Final verdict

**ALPHA_MANUAL_QA_READY.**

## 10. Next recommendation

Owner starts manual Alpha testing per §6 and collects notes in the Word file per §4–5. **No live invoice precheck until the owner explicitly says Alpha testing is complete enough.** When the Word file is ready — upload it, and the consolidation (§8) becomes the next order.

---
*Alpha Manual QA Protocol recorded. Planning only; no production/staging/Supabase/SQL/code changes; no data created. HARD STOP after commit.*
