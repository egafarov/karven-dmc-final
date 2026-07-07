# P2.1B-0 — Production Settings Entry Plan (read-only snapshot + field-by-field plan)

**Date:** 7 July 2026 · Risk tier: **GREEN — read-only snapshot + docs** · Session: Fable
**Production ref:** `urlwatjtibfloefdbizd` (SELECT-only) · Staging untouched · No writes of any kind performed.

---

## 1. Executive summary

Production Settings are a **clean slate**: `tenant_settings` has 0 rows (config never saved), the single seeded brand "MICE&Travel" is bare (no logo/stamp/bank/contacts), 3 offices exist with correct codes/kinds, and business tables are all 0. This is the ideal baseline: every P2.1B value will be a first-time entry with trivial rollback (clear the field / delete the added brand row). No migration needed (P2.1A confirmed; re-verified here — `config jsonb` present). Entry proceeds in 4 small RED steps (B-1 AZ core → B-2 GE/AM brands → B-3 FX+commercial → B-4 numbering review), each with its own verification and stop conditions. **UPDATE 07 Jul 2026: all Q-A blockers are answered (see §6.A) — P2.1B-1 is ready for its RED order.**

## 2. Conflict check and read-only safety confirmation

- Order = accepted P2.1B-0 from the advisory split; read-only production inspection explicitly authorized (precedent X6.1A). No contradictions with prior orders or memory.
- Ref assert: all queries ran with `project_id = urlwatjtibfloefdbizd` (≠ staging `gkdevhytpemrziqxzyeq`); 4 SELECT-only queries (counts, information_schema columns, masked labels); **0 INSERT/UPDATE/DELETE/DDL**; no migrations; no code/CI/RLS/package changes; no users/invoices/reservations created.
- Sensitive handling: bank/requisite/contact **values were never selected** — only `IS NOT NULL` booleans; no secrets, IBANs, tokens, or connection strings appear in this report.

## 3. Current production Settings snapshot (7 Jul 2026)

| Object | State |
|---|---|
| `tenant` | 1 row |
| `tenant_settings` | **0 rows** — identity/config never saved; `config jsonb` column present (0052) |
| `brand` | **1 row**: "MICE&Travel", `is_default=true`, logo: empty · stamp: empty · bank: empty · contacts: empty |
| `office` | **3 rows**: AZ "Azerbaijan — Baku" (real, **active**, AZN, Baku) · GE "Georgia — Tbilisi" (real, **active**, GEL, Tbilisi) · AM "Armenia (virtual)" (**kind=virtual**, active, AMD, Yerevan, parent set → under GE). Office-level legal/bank text fields contain seed values (not read). **No TR** ✓ |
| Business tables | quotation/reservation/invoice = 0 · profile = 1 (owner only) ✓ |
| Settings UI sections (per P2.1A code inspection) | Tenant identity (base fields) · **Brands** (with stamp/show_stamp) · **FX Defaults** · **Commercial Defaults** (markup tiers) · **Quote Doc Defaults** (child policy, excludes) · **Numbering** · Blackout (not part of P2.1B) |
| Verdict | **Empty/default — effectively unconfigured.** All target values are first-time entries |

⚠ Snapshot finding: **all three offices are `active=true`**, while the owner wants GE=sleeping, AM=virtual/sleeping. The app's exact semantics of `active=false` (hidden from pickers vs blocked) must be confirmed in the UI during B-2 before toggling — see stop conditions.

## 4. Target P2.1B configuration (owner-decided)

AZ: INTER SG LLC / MICE&Travel (requisites source: Invoice 32, current) · GE: two pairs — MICE&Travel/MTI LLC and TEMPEL TRAVEL CAUCASUS/TEMPEL TRAVEL CAUCASUS, **no GE default, manual selection per booking**, GE→AZ inter-office invoice follows selected GE brand · AM: TEMPEL only · Offices AZ active / GE sleeping / AM virtual-sleeping · Currencies: USD mgmt, AZN/GEL/AMD local, USD/EUR sales · FX manual + snapshot · Markup 10% · Child policy 3–11 +bed −10% / no-bed −20% / adult 11+ · Tour-code manual (`WG-2026AZGEAM-5NH-01` style) · Invoice `WGN-2706-03` style, partner-only sequence, no annual reset, not ×legal-entity, generic INV-NNNNN banned live, P2.1C slice before first live invoice · Alpha users = owner only · Dry-runs future-dated (Sep 2026) · Bank block on invoice: **print by invoice currency** (owner guidance) — see §5 note.

## 5. Field-by-field entry plan

Legend: **[owner-sensitive]** = owner types directly in UI, value never passes through chat/reports · **[Q-x]** = missing input, see §6.

### 5.1 Tenant identity — `tenant_settings` (step B-1)

| Field | Target |
|---|---|
| brand_name | MICE&Travel |
| tagline | main public MICE&Travel tagline (optional) — **Q-A2 answered 07 Jul** |
| contact_email / contact_phone | **main public MICE&Travel contacts** (Q-A2 answered; phone per 25-Jun records confirmed unchanged) |
| emergency_contact | main public MICE&Travel 24/7 contact (Q-A2 answered) |
| address | 115 H.Aliyev ave., AZ1029 Arena Plaza, **office 903** (moved from 117 — owner correction 07 Jul; Invoice 32 shows old 117), Baku |
| website | main public MICE&Travel website (Q-A2 answered) |
| logo_url | MICE&Travel logo upload (assets exist in repo folder: white/dark variants — pick per document background) |
| bank_details | **leave empty** — single source of requisites = brand rows (avoids divergence); revisit only if a document is found rendering tenant-level bank |
| invoice_notes | defer to P2.1C ([Q-D2]) |

### 5.2 Brand rows (steps B-1, B-2)

| # | Brand (exact name incl. entity+country — P2.1A §4.6 mitigation) | Step | Fill |
|---|---|---|---|
| 1 | **MICE&Travel — INTER SG (AZ)** (rename existing default row) | B-1 | contacts/address/website = **same as tenant** (Q-A3 answered: same as tenant contacts; address = office 903) · logo (repo asset) · stamp `stamp_intersg` + signature: **show_stamp = ON** — stamp+signature appear by default on documents once uploaded (Q-A4 answered; consistent with 25-Jun mandatory-stamp rule for INTER SG invoices) · bank_details **[owner-sensitive]**: **three blocks — AZN + USD + EUR — clearly labelled by currency** (Q-A1 answered 07 Jul; supersedes the earlier same-day "USD-only for Alpha" chat agreement), values typed by owner directly in production UI, never in chat/reports · invoice_notes deferred · `is_default` stays **true** (correct for AZ cascade) |
| 2 | **MICE&Travel — MTI (GE)** (new) | B-2 | name now; contacts [Q-B1, placeholder OK]; requisites **[owner-sensitive]** when available ([Q-C1] — required before first GE document/invoice); `is_default=false` |
| 3 | **TEMPEL TRAVEL CAUCASUS (GE/AM)** (new) | B-2 | name now; logo/stamp assets missing ([Q-B2]); requisites **[owner-sensitive]** ([Q-C2]); `is_default=false` |

Rule recorded from owner: GE partners must NOT get `partner.default_brand_id`; any booking with GE/AM segment gets brand set manually BEFORE document generation (Alpha discipline; validation slice before Beta).

**Bank-block note:** `bank_details` is one text field per brand. Owner guidance "print bank block by invoice currency" cannot be automated without an app change → Alpha approach: store clearly labeled per-currency blocks in the field; the per-currency auto-selection becomes a small app slice bundled with **P2.1C**. (No production write is affected by this note.)

### 5.3 Offices (step B-2, review/adjust only)

| Office | Current | Target |
|---|---|---|
| AZ | real, active | unchanged (active) |
| GE | real, **active** | sleeping — set `active=false` **only after** confirming UI semantics ([stop condition S-3]) |
| AM | virtual, **active**, parent→GE | sleeping — same condition |

No office rows are created or deleted; codes AZ/GE/AM and no-TR already correct.

### 5.4 FX Defaults (step B-3)

| Field | Target |
|---|---|
| AZN / GEL / AMD / EUR (units per USD) | **[Q-B3] owner-provided numbers on entry day** — never invented; USD auto-forced to 1 |
| Update cadence | [Q-B4] (per quote / weekly) — procedural, not a DB field |

Snapshot behavior already correct as built (P2.1A §4.8): defaults only pre-fill NEW quotations; existing quotes keep frozen FX.

### 5.5 Commercial Defaults (step B-3)

Markup tiers: **10%** across tiers · leaders/FOC default [Q-B5, placeholder OK].

### 5.6 Quote Doc Defaults (step B-3)

Child policy text: numbers fixed (3–11 +bed −10% / no-bed −20% / adult 11+), exact English wording [Q-B6, placeholder = the numbers verbatim] · validityDays [Q-B7, e.g. 14 — placeholder OK] · packageExcludes standard text [Q-B8, placeholder OK].

### 5.7 Numbering (step B-4 — review only, no functional change)

Quotation auto-number keeps built-in default (tour-code stays manual and is the real identifier) · reservation pattern keeps default · **invoice numbering untouched**: `invoice_counter` stays 0 rows; no live invoice until P2.1C merged; generic INV-NNNNN never used on a live invoice.

## 6. Missing owner inputs (checklist by gate)

**A. Required before P2.1B-1 — ALL ANSWERED 07 Jul 2026 ✅:**
- [Q-A1] **ANSWERED:** include **AZN + USD + EUR** bank blocks, clearly labelled by currency; owner enters actual values directly in production UI; full bank details/IBANs never in reports or chat. (Supersedes the earlier same-day "USD-only for Alpha" chat agreement — this order wins.)
- [Q-A2] **ANSWERED:** use the **main public MICE&Travel contacts**; 25-Jun records confirmed unchanged except **office 903** (moved within Arena Plaza from 117).
- [Q-A3] **ANSWERED:** AZ brand contacts = **same as tenant contacts**.
- [Q-A4] **ANSWERED:** **show_stamp = ON** for INTER SG invoices/documents; stamp + signature appear by default once uploaded in the system.

**B. Required before P2.1B-3 (B-2 has no hard blockers):**
- [Q-B1] GE brands' contact lines (placeholders acceptable). · [Q-B2] TEMPEL logo/stamp files (or text-only for Alpha). · [Q-B3] FX numbers AZN/GEL/AMD/EUR on entry day. · [Q-B4] FX update cadence. · [Q-B5] leaders/FOC default. · [Q-B6] child-policy wording. · [Q-B7] validity days. · [Q-B8] package-excludes text.
- Also in B-2: confirm sleeping-toggle semantics in UI before flipping GE/AM ([S-3]).

**C. Required before first GE document/invoice (may follow B-2):**
- [Q-C1] MTI LLC full requisites. · [Q-C2] TEMPEL TRAVEL CAUCASUS full requisites.

**D. Required before P2.1C:**
- [Q-D1] Per-partner starting sequences (e.g., partner WGN historically at 03 → continue 04 or restart 01?). · [Q-D2] Invoice footer/payment-terms text per brand. · [Q-D3] Confirm per-currency bank-block print in the same slice.

**E. Can wait until Beta:** GE/AM office→brand validation slice · auto tour-code · auto FX · TEMPEL assets if not needed sooner · hiding built-in quote auto-number.

**Should not be entered at all now:** staff users/invites, real partner billing data, historical bookings, any invoice.

## 7. Step split, verification, and gates

| Step | Scope | Gate (inputs) | Verification after |
|---|---|---|---|
| **B-1 AZ core** (RED) | §5.1 + brand #1 | **Q-A1…Q-A4 CLOSED 07 Jul ✅ — ready** | Dry-run AZ quotation (Sep 2026): Sales Itinerary + Voucher render correct brand block/logo/stamp; read-only snapshot diff: tenant_settings=1 row, brand #1 filled; nothing else changed |
| **B-2 GE/AM brands + offices** (RED) | §5.2 #2–3 + §5.3 | none hard; S-3 for office toggle | brand count=3; GE dry-run quote with each pair manually selected renders correct entity; AZ dry-run still defaults to INTER SG; office states as decided; snapshot diff |
| **B-3 FX + commercial** (RED) | §5.4–5.6 | Q-B3 (+B5–B8 or placeholders) | New dry-run quote pre-fills FX + 10% tier; change a default afterwards → existing quote's FX snapshot unchanged (frozen) ✓; rates cross-checked both directions vs owner numbers |
| **B-4 numbering review** (RED-lite) | §5.7 | — | Numbering screen state recorded; `invoice_counter` still 0 rows; zero invoices exist |

Each step ends with: masked snapshot diff → short report → HARD STOP (next step only by next order).

## 8. Risks and mitigations

Silent default-brand fallback → brand naming with entity+country, tenant default = INTER SG (AZ), GE partners without default brand, manual-brand rule for GE/AM, Beta validation slice · Wrong GE legal entity / AM×MICE&Travel → same + per-pair dry-run render check in B-2 · FX errors → owner-supplied numbers, dual-direction cross-check, snapshot-freeze verification · Requisites exposure → owner types them in UI; masked snapshots; never in chat/reports · Rollback → clean-slate baseline (this report) + per-step snapshot diffs; single-field reverts via same UI · Premature users/invoices → out of scope; hard rule · All-offices-active discovery → S-3 gate before toggling.

## 9. Stop conditions (all RED steps)

- **S-1:** any Settings UI/schema mismatch vs P2.1A findings or this plan (field missing, save error, unexpected validation).
- **S-2:** any document render showing a brand/entity other than expected during verification.
- **S-3:** office `active=false` semantics unclear or destructive (e.g., blocks existing data access) → leave active, report, decide separately.
- **S-4:** any missing owner input at the moment of entry — no invented placeholders for identity/requisites/FX.
- **S-5:** any temptation to fix findings via SQL/code/RLS mid-step — forbidden; report instead.
- **S-6:** login/permission anomaly, or any prompt to create users/invoices.

## 10. Recommended next RED order

**P2.1B-1 — AZ core entry**: preconditions = answers Q-A1…Q-A4; owner logged into production UI; entry via Settings UI only (owner types bank values); me verifying each screen + dry-run document render; ends with masked snapshot diff report; stop conditions §9. Then B-2 → B-3 → B-4 by separate orders.

## 11. Safety checklist

- [x] Production read-only: 4 SELECT queries (counts/columns/masked labels), 0 writes
- [x] Staging untouched · no SQL apply · no migrations · no migration files
- [x] No code/tests/CI/RLS/package/.gitignore changes · no push/PR/deploy
- [x] No users/invites/invoices/reservations created
- [x] No bank details, IBANs, secrets, tokens, or connection strings in this report (existence booleans only)

---
*P2.1B-0 complete. **Update 07 Jul 2026: Q-A1…Q-A4 answered by owner (recorded in §5.1/§5.2/§6.A) — awaiting P2.1B-1 RED order.** HARD STOP.*
