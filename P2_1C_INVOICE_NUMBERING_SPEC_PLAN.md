# P2.1C-A — Partner Invoice Numbering: Implementation Specification Plan

**Date:** 8 July 2026 · Risk tier: **GREEN — specification only, no implementation** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. This order closes the two format questions left open in P2.1B-4 (PR #11, merge `6c2b301`): “2706” = **DDMM of the invoice issue/creation date**, and padding = **minimum 2 digits, continuing naturally after 99 (…, 99, 100, 101)**. All other terms repeat the already-recorded owner decisions (partner-only sequence, no annual reset, not partner × legal entity, scope = tenant + partner, generic `INV-NNNNN` forbidden live, P2.1C mandatory before first live invoice). Nothing here contradicts Option A cancel/re-issue (30 Jun), D1/D3 numbering decisions (2 Jul), or the P2.1B-4 findings. **No remaining open question about the invoice format.**

## 2. Executive summary

- **Purpose:** replace the generic per-tenant `INV-00001` invoice numbers with partner-scoped live numbers of the form **`WGN-2706-03`** before any partner-facing invoice is issued.
- **Why mandatory:** the owner forbids generic `INV-NNNNN` on live invoices; today every invoice automatically receives one and nothing blocks sending it. Until P2.1C ships, no live invoice may be issued (P2.1B-4 rule).
- **Owner-approved format (final):** `{PARTNER_CODE}-{DDMM}-{SEQ}` where PARTNER_CODE = partner short code (e.g. `WGN`), DDMM = day+month of the invoice issue/creation date (e.g. `2706` = 27 June), SEQ = partner-only running number, minimum 2 digits (`03`), continuing naturally after 99 (`100`), **no annual reset**, **not partner × legal entity**, sequence scope = **tenant + partner**.

## 3. Current implementation summary (verified read-only, HEAD `6c2b301`)

- **Assignment point:** DB only. `createInvoiceForReservation` (`src/app/invoices/actions.ts`) inserts the invoice **without a number**; the BEFORE INSERT trigger `invoice_set_number` (migration **0038**) fills empty numbers via SECURITY DEFINER `private.next_invoice_number(tenant)` → `'INV-' || lpad(seq, 5)` from the deny-all `invoice_counter` table (search_path pinned in 0040).
- **Key property:** the 0038 trigger **only fills empty numbers** (`if new.number is null or new.number = ''`) — an app-supplied number passes through untouched. This is the natural P2.1C hook; the trigger itself does not need to change.
- **Schema:** `invoice.number text not null` + **`unique (tenant_id, number)`** (0013) — a ready-made collision backstop; `invoice.issue_date date not null default current_date` — the natural DDMM source; statuses `draft/sent/paid/cancelled`; `sent` locks lines; cancel = `cancel_invoice` RPC with required reason; re-issue = new insert (unique(reservation_id) dropped in 0038); invoice/payment DELETE denied (0054).
- **Partner:** `partner.code text not null` + **`unique (tenant_id, code)`** exists since migration 0010 and is shown on the partner card — a ready-made short-code carrier.
- **Why not live-safe:** number is generic `INV-NNNNN`, per-tenant not per-partner, and `setInvoiceStatus` allows `draft → sent` with such a number; `makeInvoiceNumber()` (`INV-YYMMDD-XXXX`) is test-only legacy.

## 4. Final P2.1C requirements

1. Partner short code available per partner (see §5 — reuse `partner.code`, validated).
2. Validation: `^[A-Z0-9]{2,5}$` at invoice-issue time (and on partner form input); uniqueness scope = tenant (already enforced by 0010 `unique(tenant_id, code)`).
3. Per-partner counter keyed **(tenant_id, partner_id)**; deny-all to clients.
4. **No annual reset** — counter never resets, ever.
5. **Not partner × legal entity** — one sequence per partner regardless of brand/entity on the document.
6. DDMM from **invoice issue/creation date** (`invoice.issue_date` at creation).
7. SEQ padding: `lpad` to minimum 2 digits — `01…09, 10…99`, then naturally `100, 101…` (no truncation, no reset).
8. **No renumbering** of any existing invoice (D3); prod is data-empty — no backfill.
9. Cancel/re-issue (Option A) **consumes the next number**; cancelled numbers are never reused.
10. **Generic `INV-%` can never go live:** server-side guard in `draft → sent` transition (+ recommended DB-level guard), clear error message.
11. Existing quotation/reservation numbering (P1-A3 patterns) untouched.

## 5. Proposed data model / migration plan (one migration, next free index, additive-only)

- **Reuse `partner.code` as the short code (recommended Option A).** Already required, tenant-unique, visible in UI, matches the owner's mental model (WGN = partner code). No schema change on partner. Alternative Option B (separate `invoice_prefix` column) only if the owner wants codes decoupled — not recommended.
- **New table `partner_invoice_counter`** (`tenant_id uuid`, `partner_id uuid references partner(id)`, `next_no bigint not null default 1`, PK `(tenant_id, partner_id)`), `enable row level security` with **no policies** (deny-all, same pattern as `invoice_counter`).
- **New function `private.next_partner_invoice_number(p_tenant uuid, p_partner uuid)`** — SECURITY DEFINER, `set search_path to 'public'` (0040 lesson), atomic upsert-then-increment (same pattern as 0038), reads and validates `partner.code`, composes and returns the full number `CODE-DDMM-SEQ` (DDMM from the issue date; SEQ `lpad(v::text, 2, '0')` — lpad(…,2) naturally yields `100` for v≥100). Raises a clear exception if the code fails validation.
- **Optional (recommended) DB send-guard:** BEFORE UPDATE trigger on `invoice` rejecting transition to `sent` when `number like 'INV-%'` — belt-and-braces under the server action guard.
- **Backward compatibility:** 0038 trigger, `invoice_counter`, and all existing invoices remain untouched; the trigger keeps serving as fallback for partner-less drafts and yields to app-supplied numbers. `unique(tenant_id, number)` (0013) stays as the global collision backstop.
- **Empty production state:** migration is purely additive (1 table, 1 function, 1 optional trigger); no data touched; safe on the data-empty prod DB. Production apply only by a separate RED order (see §8).

## 6. Proposed app-code changes

- **Partner form (`/partners`):** short-code input = existing `code` field; add client+server validation `^[A-Z0-9]{2,5}$` (uppercase enforced), helper text “Used as invoice prefix (e.g. WGN-2706-03)”. Editing the code later changes only FUTURE invoice numbers (sequence is keyed by partner_id, not code) — note shown to Master/Admin.
- **`createInvoiceForReservation`:** also select `partner_id`; when the reservation has a linked partner → call the RPC and pass the returned number into the insert (trigger yields). When partner is linked but its code is invalid → **block creation** with “Fix the partner code (2–5 chars A–Z/0–9) before invoicing”. When no partner is linked → current behavior (INV- draft) remains allowed for internal use, but can never be sent.
- **Send guard:** in `setInvoiceStatus`, reject `draft → sent` when `number` matches `^INV-` with error “This invoice has a generic internal number. Link a partner with a short code and re-issue before sending.”
- **UI messaging:** invoice page shows the number prominently; if `INV-%`, show a warning chip “internal draft number — not sendable”.
- **Error handling:** RPC/validation errors surface as human-readable action errors (no silent fallback to INV- when a partner IS linked); all guards server-side (UI hints are secondary).
- **Pure TS mirror** of the format (`formatPartnerInvoiceNumber(code, issueDate, seq)`) for previews and unit tests; DB stays authoritative.

## 7. Tests required (extend the existing vitest suites; 245-test baseline stays green)

1. Short-code validation: accepts `WGN`, `AB`, `A1B2C`; rejects lowercase, spaces, 1-char, 6-char, symbols.
2. Format: `(WGN, 27 Jun, 3) → WGN-2706-03`; single-digit day/month zero-padded (`0107`); seq `9 → 09`, `99 → 99`, `100 → 100`, `101 → 101` (no reset after 99).
3. Per-partner isolation: partners A and B interleaved → independent sequences 01,02,… each; scope = tenant+partner (two tenants, same partner code → independent).
4. No annual reset: seq continues across a 31 Dec → 1 Jan boundary.
5. Cancel/re-issue: issue 03 → cancel → re-issue → 04 (03 never reused).
6. Send guard: `INV-%` invoice cannot reach `sent` (server action test + DB guard test if adopted); `WGN-%` invoice can.
7. Regression: quotation/reservation numbering (P1-A3) untouched; 0038 fallback still fills partner-less drafts; policySpec/moneyWriteSpec pins updated for the new counter table + function.

## 8. Rollout plan

1. **Branch-first:** implementation branch (e.g. `feat/p2-1c-partner-invoice-numbering`), code + migration file + tests; CI must PASS.
2. **Staging-first apply:** run the migration on `karven-staging` (2-tenant fixture); smoke: set partner code, issue 3 invoices, cancel/re-issue, verify sequence + guard + isolation across the two fixture tenants.
3. **Protected PR-flow** (as PR #10/#11): docs+code PR into `p0-implementation`, merge only after CI PASS; no direct push.
4. **Production:** migration applied ONLY by a separate owner-approved RED order after the merge; prod is data-empty so the apply is low-risk; verify via read-only inspection (table/function exist, no data touched).
5. **First live invoice** allowed only after owner verifies on staging AND production migration is confirmed. Until then the send guard (already merged) keeps generic numbers from going live.

## 9. Related carry-forwards — bundling recommendation

| Item | Recommendation | Reasoning |
|---|---|---|
| Leaders/FOC bug (0 must persist; 0 below 10 pax / 1 at 10+) | **Separate code slice (P2.1D), before Beta** | Quotation-domain logic, independent test surface; keeps P2.1C small and auditable. Not deferrable to Beta silently — current behavior records a wrong business rule. |
| `DEFAULT_BRAND` tagline/contact fallback fix | **Bundle with P2.1D** (not with P2.1C) | Tiny doc-render fix, same “polish” slice; unrelated to numbering. |
| CHD wording final confirmation | **Defer to pre-Beta owner confirmation** | Pure owner text decision; no code until wording confirmed. |
| True office-sleeping behavior | **Defer — needs owner product decision first** | Scope undefined; separate order once the owner specifies desired behavior. |

## 10. Open questions

**Invoice format: none — fully specified by the owner.** Implementation-level items (none blocking):

1. **Timezone for DDMM** — recommend computing the issue date at **Asia/Baku** inside the numbering function (Supabase runs UTC; a 00:00–04:00 Baku creation would otherwise stamp the previous day). *Class: can decide during implementation (default = Asia/Baku).*
2. **Reuse `partner.code` (Option A) vs separate prefix column (Option B)** — spec recommends A. *Class: can decide during implementation (default = A; owner may override in the P2.1C-B order).*
3. **Partner-less (direct-client) invoices** — recommend: draft allowed with INV- number, send always blocked in Alpha (B2B-only). *Class: can decide during implementation (default as stated).*

## 11. Final verdict

**READY_FOR_P2_1C_IMPLEMENTATION.**

Format is closed, current machinery is mapped, the design is additive and backward-compatible, tests and rollout are defined, and the three residual items are implementation defaults, not blockers.

## 12. Next recommended order

**P2.1C-B — implementation branch (staging/code only, no production invoice):** build §5 migration + §6 app changes + §7 tests on a feature branch, CI PASS, staging apply + smoke, then protected PR into `p0-implementation`. Production migration and first live invoice remain gated behind separate owner orders.

---

**Pre-commit confirmations:** no production/staging/Supabase access in this task (local files only); no SQL executed; no migrations run; no code/tests/CI/RLS/package changes; no invoice/reservation/quotation/partner/user created; no push/PR/deploy; no bank values, IBANs, passwords, hashes, tokens, cookies, keys or secrets printed. Only this file is committed.

---
*P2.1C-A recorded. Spec only — nothing implemented. HARD STOP after commit.*
