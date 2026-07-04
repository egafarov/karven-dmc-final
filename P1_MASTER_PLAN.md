# P1 MASTER PLAN — Karven DMC Software

**Date:** 2 July 2026 · **Status: PLANNING ONLY — nothing implemented.** No app code, schema, migration, dependency, or commit was made while producing this plan.
**Branch:** `p0-implementation` (tracked clean; latest commit `0f533c6`).

---

## 1. Executive summary

All four P0 alpha-blockers are complete, verified and committed (`P0_FINAL_WRAPUP_REPORT.md`). **Alpha testing can continue now** on staging. P1's purpose: take the app from "alpha-testable" to "pilot-ready for real operations" — production configuration (Settings), complete user administration, the remaining quotation workflow conveniences, management reporting depth, and the polish items P0 uncovered. Same working rules as P0: one small batch at a time, plan → approve → implement → verify → stop, staging only, no migration without explicit owner approval.

## 2. Sources reviewed

Docs: `CURRENT_STATE_FOR_OWNER.md`, `P0_FINAL_WRAPUP_REPORT.md`, `P1_BACKLOG_FROM_P0.md`, `PHASE_4_FIX_BACKLOG_DRAFT.md`, `PHASE_4_OWNER_DECISIONS_NEEDED.md`, `HANDOFF_TO_FABLE5.md` (§8 business rules), the four P0 verification reports.
Code: `src/app/settings/*` (94-line client + brands/blackout managers; `tenant_settings` schema from migration 0019/0021), `src/app/users/*` (create/update actions via service-role admin client), `src/app/quote/*` + `src/lib/quote/*` (post-P0-1 state), `src/app/reports/page.tsx` + `src/lib/reports/exportCsv.ts` (post-P0-3), `src/app/reservations/[id]/*` + `src/lib/reservation/header.ts` (post-P0-2), `src/lib/finance/visibility.ts`, migrations list (read-only).

## 3. P1 priority recommendation

Owner's preferred order was A → B → C → D → E → F → G. Code inspection confirms the order is sound **with one adjustment**: **Settings (A) requires a small schema migration** — `tenant_settings` today holds only brand/requisite text columns; FX table, numbering schemes, markup ladder, child-policy defaults and document rules have no storage. That migration needs your written approval first. **Quotation header fields (C) need no migration at all** (snapshot JSONB, the exact pattern proven in P0-1/P0-2).

**Recommended order:**
1. **C — Quotation header fields + Generate Sales Itinerary button** *(no approvals needed, immediate daily value — recommended FIRST batch, §11)*
2. **A — Settings production gaps** *(start as soon as you approve the one small `tenant_settings.config jsonb` staging migration)*
3. **B1 — Users: permission-matrix display + active/inactive** → **B2 — multi-office membership** *(B2 needs a migration)*
4. **D — Report catalogue** (split D1 finance reports / D2 sales-stat reports)
5. **E — P0-derived polish** (small, can also slot between larger batches as breathers)
6. **F — Document/export improvements** (Excel `.xlsx` needs your dependency approval)
7. **G — Operational depth** (flow-stage pills, passenger Excel import, Final-Itinerary structured sections, Guide-Sheet blocks; then Partners CRM v2 / finance dashboard per the Phase-4 backlog)

## 4. P1 batches

### P1-C — Quotation header fields + "Generate Sales Itinerary" button
- **Business value:** every real DMC offer carries a tour code, order type and in/out airports; operators reach the client document in one click; flights feed the P0-2 reservation header automatically on conversion.
- **Scope:** builder fields tour code / order type (series|guaranteed|on-request|MICE-like custom) / arrival & departure airports+flights → stored in `snapshot` (like P0-1 options); shown on the Sales Itinerary meta block; carried into the reservation snapshot on convert (pre-fills the P0-2 header flights); "Generate Sales Itinerary" button on the builder after save (routes to the existing doc).
- **Out of scope:** schema columns, doc redesign, quote list changes beyond showing tour code.
- **Files:** `QuoteClient.tsx`, `lib/quote/snapshot.ts` (coerce new fields — P0-1 lesson), `sales-itinerary/page.tsx`, `quote/actions.ts` (carry-through only), tests.
- **Migration:** none. **Role/security risk:** none (operational fields).
- **Acceptance:** fields persist through save/reopen/version; doc shows them; conversion pre-fills header flights; old quotes unaffected; tests+build green.
- **Tests:** snapshot round-trip, coercion, conversion carry-through, doc formatting. **Smoke:** build→save→doc→convert; reopen old quote. **Screenshots:** builder header fields, doc meta block.
- **Owner decisions:** order-type value list; tour-code format (free text vs auto-suggested from numbering — if auto, defer to A).
- **Rollback:** one revert; snapshot fields inert.

### P1-A — Settings production gaps
- **Business value:** production readiness — company-wide FX defaults, document numbering, default markup ladder, child-policy defaults, document rules, per-brand stamp flag; less per-quote manual entry.
- **Scope:** new `config jsonb` on `tenant_settings` (one reviewed **staging-first migration**); Settings UI sections: FX table editor (currency:rate, feeds new-quote defaults — per-quote FX stays editable and snapshots stay frozen), numbering schemes (quote/reservation/invoice patterns; **existing numbers never renumbered**), default markup ladder (pax-range → % — pre-fills tiers, editable per quote), child-policy default text (feeds Sales Itinerary), document rules (validity days, footer notes), per-brand stamp on/off (extends `brand` usage in docs).
- **Out of scope:** changing the pricing engine (defaults only pre-fill inputs), retroactive renumbering, multi-currency invoicing changes.
- **Files:** `settings/*` (client + actions), consumers: `QuoteClient.tsx` (defaults), invoice/quote code creation points, document pages; migration file `00xx_tenant_settings_config.sql`; tests for a pure `lib/settings/config.ts` parser/defaults module.
- **Migration:** **YES — one small additive column (jsonb, default '{}')**; staging-first, reviewed, backup per safety checklist; production only with separate written approval later.
- **Role/security:** RLS already limits writes to admin/master (verified 0019); FX/markup defaults are finance-adjacent but visible only in Settings (admin/master) and the builder (unchanged exposure).
- **Acceptance:** defaults apply to NEW quotes/invoices only; frozen snapshots untouched; each setting round-trips; docs reflect rules; tests+build green.
- **Owner decisions:** numbering patterns; initial FX source (manual entry only for now?); markup ladder shape; stamp per brand list.
- **Rollback:** revert commit; column is additive/inert (dropping it is optional cleanup).

### P1-B1 — Users: permission-matrix display + active/inactive
- **Value:** ops clarity (who can do what) + ability to deactivate a leaver without deleting history.
- **Scope:** read-only role-capability matrix on `/users` (derived from one pure `lib/auth/capabilities.ts` map — display only, **rules unchanged**); deactivate/reactivate via service-role `auth.admin.updateUserById` ban (no schema) — deactivated users listed greyed.
- **Migration:** none (ban-based). **Risk:** admin-path changes — must not weaken `requireAdmin`; test that deactivated users cannot log in.
- **Acceptance:** matrix matches `visibility.ts`/action guards; deactivate blocks login, reactivate restores; last-admin cannot deactivate themselves.
- **Owner decisions:** confirm ban-based approach vs a `profile.active` column (column ⇒ migration + RLS review).

### P1-B2 — Users: multi-office membership
- **Scope:** junction table `profile_office` + RLS updates so a user can see N offices (visibility rules per HANDOFF §8: roles global, office visibility separate).
- **Migration:** **YES — new table + RLS policy changes. HIGH-CARE batch:** RLS edits touch tenant isolation; staging-first with the full RLS test plan re-run (`RLS_TEST_PLAN.md` exists).
- **Acceptance:** user with 2 offices sees both offices' rows everywhere; single-office users unchanged; cross-tenant isolation re-verified.

### P1-D1 — Report catalogue: finance set (AR/AP ageing, commissions, cost-variance, payment-method)
- **Scope:** report picker on `/reports` + 4 new server-computed reports reusing existing pure libs (`pl.ts`, `costsheet.ts`, `balance.ts`); CSV export via the P0-3 serializer pattern; `canSeeProfit` gating identical to P0-3 (cost/margin/AP reports **finance-roles only**, hidden — not empty — for others).
- **Migration:** none (reads only). **Risk:** medium — finance data; every new report must be gated and server-stripped like P0-3.
- **Acceptance:** each report's totals trace to a fixture reservation; Regular/Supervisor see only permitted reports/columns in UI **and** payload; CSV matches screen.

### P1-D2 — Report catalogue: sales/stat set (sales-&-conversion, market stats, room-nights, production ×2, cancellations)
Same pattern; mostly operational data; conversion stats reuse `pipeline.ts`. Migration: none. Risk: low-medium.

### P1-E — P0-derived polish (from `P1_BACKLOG_FROM_P0.md`)
Duplicate-alternate warn/prevent + blank alternate default (items 1–2); route auto-derivation from stays (9); CSV meta row if wanted (11); role-change persistence recheck (12); staging fixture tidy-up (15); lint cleanup (16). No migration; low risk; each is a mini-batch or rider on a related batch.

### P1-F — Document/export improvements
Rooming/Invoice Excel export (**true `.xlsx` ⇒ dependency approval — recommended `exceljs`; or Word/CSV stay the no-dep fallback**); per-option indicative pricing toggle (backlog 3); supplier-cost re-resolution for picked alternate (4); star-category matching (5); `/quote/multi` options (6). No migration; medium risk on pricing-adjacent items (same isolation discipline as P0-1).

### P1-G — Operational depth (sequence after A–F stable)
Reservation flow-stage pills → passenger Excel import (import = read `.xlsx` ⇒ dependency approval, or CSV-paste no-dep first) → Final-Itinerary structured sections → Guide-Sheet guide-only blocks (needs a "print-on-guide-sheet" note type — likely one small migration on `reservation_note` visibility enum) → then the Phase-4 P2 modules (Partners CRM v2, Work Queue, finance dashboard) as a separate planning round.

## 5. Risk ranking

| Batch | Risk | Why |
|---|---|---|
| P1-C | **Low** | snapshot-only, proven pattern, zero finance surface |
| P1-E | **Low** | small UI/polish, no data changes |
| P1-B1 | **Low–Medium** | admin/service-role path; mitigated by tests + no schema |
| P1-A | **Medium** | one migration + defaults feeding money-adjacent inputs (engine untouched, defaults pre-fill only) |
| P1-D1 | **Medium** | new finance reports — leak surface; P0-3 gating pattern mandatory |
| P1-D2 | **Low–Medium** | mostly operational aggregates |
| P1-F | **Medium** | pricing-adjacent + possible new dependency |
| P1-B2 | **High** | RLS/tenant-isolation changes — full RLS re-test required |
| P1-G | **Medium** (per item) | doc/ops depth; one small migration (note type) |

## 6. Migration / dependency list

- **No migration:** C, B1 (ban-based), D1, D2, E, F (all items), G-pills, G-import (CSV variant).
- **Migration needed (staging-first, owner-approved, reviewed file, backup):** A (`tenant_settings.config jsonb` — small/additive), B2 (`profile_office` + RLS — high-care), G-guide-sheet note type (small enum/column).
- **Dependency approval needed:** true `.xlsx` export **and/or** passenger `.xlsx` import (recommended: `exceljs`, one library covering both); nothing else.
- **Production:** untouched throughout P1; any production migration is a separate explicit approval, never bundled.

## 7. Role / security review (P1-specific leak surfaces)

- **P&L/profit/margin/AP:** P1-D reports are the main new surface — rule: reuse `canSeeProfit` + server-side stripping (P0-3 precedent); no new client payload may contain gated figures for Regular/Supervisor.
- **Supplier cost:** cost-variance report (D1) and supplier-cost re-resolution (F) stay within existing "cost lines visible in-office, P&L hidden" rule — no doc/export may surface supplier nets to partners.
- **Commission:** commissions report (D1) = finance-roles only.
- **Cross-office:** B2 is the critical one — RLS changes must be re-tested with the existing RLS test plan before sign-off; A's settings are tenant-level (admin/master RLS already enforced).
- **User permissions / service-role:** B1/B2 touch the admin client — `requireAdmin` guard stays; service key remains server-only; no key value ever surfaces.
- **Client-facing docs (C, F, G):** same discipline as P0-1 — names/dates/sale prices only.

## 8. Alpha testing recommendation

**Continue alpha in parallel — yes.** P1 batches are additive and staging-only; testers are unaffected between batches. Focus areas now: (1) the full quote → sales itinerary → convert (with hotel options) → reservation card → documents → invoice/payments → reports loop with real-shaped data; (2) Regular/Supervisor role experience (what they *can't* see); (3) CSV exports opened in Excel with AZ/KA/TR names; (4) entering a real upcoming tour end-to-end and flagging workflow friction — that feedback directly re-prioritizes P1-D/G.

## 9. P0-derived backlog integration

`P1_BACKLOG_FROM_P0.md` items are mapped: 1–2, 9, 11–12, 15–16 → batch **E**; 3–6 → batch **F**; 7 (source-quote live click) → closes itself during the first real conversion (or with fixture R-260702-ADF0's link, already clickable); 8 (typed header columns) → only if you ask for it during A/B2 migration work; 10 (`.xlsx`) → batch **F**; 13–14 → standing notes. They stay tracked separately from the Phase-4 audit items (which live in `PHASE_4_FIX_BACKLOG_DRAFT.md`).

## 10. Owner decisions needed before the first implementation batch

1. **Approve the recommended order** (C first, A on migration approval) — or keep strict A-first and approve the `tenant_settings.config jsonb` staging migration now.
2. **P1-C:** order-type list (proposal: series / guaranteed / on-request / custom-MICE)? Tour code free-text for now (auto-numbering arrives with A)?
3. **P1-A:** approve the one small staging migration; numbering patterns you want (e.g. `Q-{YY}{MM}-{seq}`, `INV-{YYMM}-{seq}`); initial markup ladder values.
4. **P1-B1:** ban-based deactivation (no migration) — OK?
5. **P1-F/G dependency:** approve `exceljs` (covers Excel export + passenger import) now, later, or never?
6. **Fixture tidy-up (E/15):** rename mangled AUDIT-P01 alt / cancel R-260702-ADF0 / clear QA header values — which, if any?
7. **Batch cadence:** keep "one batch → stop → owner review" exactly as in P0 (recommended)?

## 11. Recommended FIRST P1 batch: **P1-C — Quotation header fields + Generate Sales Itinerary button**

**Why first:** zero migration and zero dependency (nothing to approve except scope), highest everyday operator value (tour code / order type / airports appear on every offer; one-click doc), builds directly on the just-verified P0-1/P0-2 snapshot patterns and closes the quote→reservation flights hand-off, and it is the lowest-risk warm-up while you decide the A-migration and numbering questions.

**Proposed acceptance checklist (short, plan-level):**
- [ ] Builder captures tour code, order type, in/out airports+flights; saved in snapshot; survive save → reopen → new version.
- [ ] Sales Itinerary meta block shows them (client-safe wording; no internal data).
- [ ] Convert carries flights/route into the reservation snapshot → P0-2 header pre-filled.
- [ ] "Generate Sales Itinerary" button appears after save and opens the existing doc route.
- [ ] Old quotes without the fields open/render/convert unchanged; `parseSnapshot` coercion covered by tests.
- [ ] All existing tests green (331 baseline) + new tests; build green; screenshots captured; nothing else changed.

## 12. Final recommendation

- **P1 planning: READY** (this document).
- **Implementation: DO NOT start yet** — awaiting your answers to §10 and explicit approval of the first batch.
- **Approve next:** (1) the batch order, (2) P1-C as the first batch with its scope decisions, (3) the P1-A migration in principle so it can follow immediately after C.

---

**HARD STOP.** Planning only — no code, schema, migration, dependency, or commit. Awaiting owner/auditor review.
