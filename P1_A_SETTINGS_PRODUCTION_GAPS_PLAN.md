# P1-A — Settings Production Gaps: Implementation & Migration PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented, NO migration file created.** No app code, schema, dependency, or commit was touched while producing this plan.
**Branch:** `p0-implementation` (latest `e9b29ed`, tracked clean).
**Inputs:** live inspection of `src/app/settings/*` (page/client/actions + Brands/Blackout managers), `src/lib/settings/brand.ts`, all 7 document pages' brand usage, `lib/invoice/lines.ts` (`makeInvoiceNumber`), `lib/quote/status.ts` (`makeReservationCode`), builder FX/tiers defaults (`DEMO_INPUT`), migrations `0019/0021/0026/0028`, RLS policies; plus `P1_MASTER_PLAN.md`, `P1_BACKLOG_FROM_P0.md`, `PHASE_4_FIX_BACKLOG_DRAFT.md`, P0/P1-C reports.

---

## 1. Executive summary

P1-A closes the gap between "documents look right" (already true) and "the company runs on configured production settings" (not yet true). Inspection shows **more is already done than the Phase-4 audit assumed**: brands (white-label, per-partner/per-reservation override), company requisites, bank details, invoice notes, logos and the blackout calendar are **all persisted in real tables with correct RLS** and consumed by every document. What is genuinely missing: **tenant FX defaults, default markup ladder, child-policy defaults, document rules (validity/footer), configurable numbering, and a real per-brand stamp/signature** (the voucher prints a placeholder box today).
**Migration required: YES — one small additive migration** (a `config jsonb` column on `tenant_settings` + two stamp columns on `brand`). Nothing else needs schema. After your decisions in §12, P1-A is ready to implement sub-batch by sub-batch.

## 2. Current state (verified in code)

**Persisted & working today:**
- `tenant_settings` (0019/0021): brand_name, tagline, contacts, emergency, address, website, bank_details, invoice_notes, logo_url. RLS: select = tenant; write = **admin/master only**. Edited in Settings → "Company & documents" form; used as legacy fallback.
- `brand` (0026): full white-label rows (same requisite fields + logo + `is_default`, unique default per tenant, seeded from tenant_settings). Override chain **reservation.brand_id → partner.default_brand_id → tenant default** implemented in `lib/settings/brand.ts` and used by **all 7 document surfaces** (sales itinerary, invoice, voucher, rooming list, guide sheet, final itinerary + per-reservation brand selector). RLS write = admin/master.
- `blackout` (0028): persisted, managed in Settings, surfaced on Sales Itinerary remarks, reservation card (P0-2 header banner), final itinerary. **Already production-ready — excluded from P1-A scope.**
- Settings UI: single page (`/settings`) with three persisted sections (company form, BrandsManager, BlackoutManager); `canEdit` admin/master, blackout also supervisor. **Nothing on the page is prototype-only/unpersisted.**

**Missing (no storage, no UI — the P1-A gaps):**
- FX defaults: builder seeds FX from hardcoded `DEMO_INPUT` (USD/AZN/GEL/AMD/EUR values in code).
- Default markup ladder: tiers seeded from `DEMO_INPUT` (fixed pax/pct rows).
- Child-policy defaults: hard-coded bullet list in the Sales Itinerary.
- Document rules: offer validity hard-coded (`created_at + 14 days` in the doc); no footer-note config.
- Numbering: `INV-YYMMDD-XXXX` and `R-YYMMDD-XXXX` random-tail formats hard-coded; quotations have no number at all.
- Stamp/signature: voucher renders a dashed "Company stamp" placeholder + signature line; no stamp image, no per-brand on/off, nothing on the invoice.

## 3. P1-A proposed scope — sub-batches (adjusted after inspection)

*(Brand/requisites/bank persistence — the original A1/A2 ideas — are already done; they collapse into a verification pass inside A5.)*

### A1 — Config foundation + FX defaults
- **Value:** stop hardcoded demo FX; company-wide defaults pre-fill every new quote.
- **Scope:** the **one migration** (§4); pure `lib/settings/config.ts` (typed read/coerce of `tenant_settings.config`); Settings UI section "FX defaults" (currency:rate rows, add/remove); builder seeds `fx` from config when present (per-quote FX stays editable; frozen snapshots untouched).
- **Out of scope:** live FX feeds; changing engine math.
- **Files:** migration file, `lib/settings/config.ts` (+tests), `settings/SettingsClient.tsx` + `actions.ts`, `QuoteClient.tsx` (seed only), `quote/page.tsx` (load config).
- **Migration:** **yes (the single P1-A migration lands here).** **Risk:** medium (migration + money-adjacent defaults; engine untouched — defaults only pre-fill inputs).
- **Tests:** config coercion; builder-seed fallback to DEMO_INPUT when config absent; snapshot-freeze regression.
- **Smoke:** set FX in Settings → new quote pre-filled; old quote reopen unchanged. Screenshot before/after.
- **Owner decisions:** initial FX values; manual entry only (recommended).
- **Rollback:** revert commit; column additive/inert.

### A2 — Default markup ladder + child policy + document rules
- **Value:** consistent commercial defaults; less per-quote typing; correct validity on offers.
- **Scope (same `config` storage, no further migration):** markup ladder (pax-range → pct) pre-fills builder tiers; child-policy default lines feed the Sales Itinerary bullets; document rules: offer validity days (replaces hard-coded 14 — used when the quote has no explicit `valid_until`), optional document footer note. Settings UI sections for each.
- **Files:** `lib/settings/config.ts` (+), SettingsClient, QuoteClient (tier seed), sales-itinerary page (policy/validity/footer), tests.
- **Migration:** no. **Risk:** low-medium (doc wording + builder seeds; engine untouched).
- **Owner decisions:** default ladder values; child-policy default text; validity days.
- **Rollback:** revert; config keys inert.

### A3 — Numbering rules
- **Value:** professional document numbers (per your formats), quotations get a number.
- **Scope:** config patterns for invoice / reservation / quotation numbers with tokens `{YY}{MM}{DD}{RAND4}{SEQ}`; `makeInvoiceNumber`/`makeReservationCode` become pattern-driven (defaults = today's formats — **existing numbers never change**); quotation number assigned at save and shown on the doc/pipeline.
- **Sequential `{SEQ}`:** true sequences need an atomic counter (`document_counter` table or Postgres sequence per tenant) = **a second small migration** — only if you choose sequential over random-tail (D6).
- **Migration:** no for pattern-only; **yes (small)** if `{SEQ}` chosen. **Risk:** medium (uniqueness/concurrency if SEQ; pattern-only is low).
- **Tests:** pattern rendering; default-fallback equality with current formats; collision guard unchanged.
- **Owner decisions:** patterns + random vs sequential (D6).
- **Rollback:** revert; stored numbers keep whatever format they were issued with.

### A4 — Stamp / signature per brand
- **Value:** real stamped documents (the prototype's stamp requirement).
- **Scope:** `brand.stamp_url text` + `brand.show_stamp boolean` (in the same §4 migration); BrandsManager fields (URL + toggle, like logo_url today); voucher replaces the placeholder with the stamp image when enabled; invoice gets the same optional stamp/signature block (per D5 which docs).
- **Migration:** columns ride the single A1 migration. **Risk:** low (presentational).
- **Tests:** brand row mapping; render-with/without.
- **Owner decisions:** which documents must show stamp (D5); stamp images per brand (you provide the files/URLs).
- **Rollback:** revert; columns inert.

### A5 — Document integration & verification pass
- **Value:** confirms every doc reads settings end-to-end; kills the last hardcodes.
- **Scope:** sweep all 7 documents: replace remaining `DEFAULT_BRAND` example placeholders (e.g. sample emergency phone) with clean blanks; verify bank details print only on the invoice (see §6/§8); paired screenshots per document; no new features.
- **Migration:** no. **Risk:** low.
- **Rollback:** revert.

**Recommended order: A1 → A2 → A4 → A3 → A5** (foundation first; stamp before numbering because it is simpler; numbering last of the feature batches since D6 may add a second migration).

## 4. Migration assessment

- **No migration:** A2, A5, A3-pattern-only. Blackout: nothing needed (done).
- **Migration required — ONE small additive file (lands with A1):**
  ```sql
  -- 00xx_settings_production_config.sql (staging-first; production only on separate approval)
  alter table public.tenant_settings add column if not exists config jsonb not null default '{}';
  alter table public.brand add column if not exists stamp_url text;
  alter table public.brand add column if not exists show_stamp boolean not null default false;
  ```
  No new tables, no constraint/index changes, no RLS changes (existing tenant_settings/brand policies already restrict writes to admin/master). No backfill needed (defaults cover it); seed = none (empty config = current behavior).
- **Optional second migration (only if D6 = sequential):** `document_counter (tenant_id, kind, year, value)` with a unique key + an atomic `nextval`-style RPC; staging-first with a concurrency test.
- **Config JSONB layout (inside `tenant_settings.config`):**
  `fxDefaults: {USD:1, AZN:1.7, …}` · `markupLadder: [{minPax, pct}…]` · `childPolicy: [lines]` · `docRules: {validityDays, footerNote}` · `numbering: {invoice, reservation, quotation}` — one tolerant, unit-tested reader (`lib/settings/config.ts`), same coercion discipline as P0-1/P1-C.
- **Safety:** staging (`gkdevhytpemrziqxzyeq`) only; reviewed migration file in `supabase/migrations/`; table snapshot/row-count check before/after per `IMPLEMENTATION_SAFETY_CHECKLIST.md`; **production untouched — its migration is a separate explicit approval much later.**
- **Verification in staging:** apply → `list_tables`/select checks → app smoke (Settings loads, empty config = unchanged behavior) → full test suite.
- **Rollback:** additive columns are inert; revert app commit; optional `alter table … drop column` cleanup only if you ask.

## 5. Suggested schema design

Only what §4 shows — **no new tables** for A1/A2/A4/A5 (deliberately avoiding `document_defaults`/`currency_rates`/`brand_bank_accounts` tables: current volumes are tenant-level singletons and JSONB + existing `brand` columns cover them without over-engineering). The only candidate table is `document_counter` (A3, optional, D6). Blackout table already exists and stays as-is.

## 6. Document flow impact

| Document | P1-A effect | Reads (after P1-A) | Unchanged | Acceptance |
|---|---|---|---|---|
| **Invoice** | stamp block (A4), numbering pattern (A3), footer note (A2) | brand requisites+bank+notes (already), stamp, number pattern | lines/totals/payments math | number matches pattern; bank details present; stamp when enabled |
| **Voucher** | real stamp image replaces placeholder (A4) | brand + stamp | content/layout otherwise | stamp renders only when `show_stamp` |
| **Sales Itinerary** | child-policy defaults, validity days, footer (A2) | brand (already) + docRules/childPolicy | pricing tables, P0-1 options, P1-C meta | configured policy/validity print; defaults fall back to today's text |
| **Final Itinerary** | footer note only (A2, optional) | brand (already) | operational content | unchanged unless footer set |
| **Rooming List / Guide Sheet** | none (brand already) | brand | all | render unchanged |
| **Cost Sheet (embedded)** | none | — | all | unchanged |
| **Reports/CSV export** | none in P1-A | — | P0-3 behavior | unchanged |

**Security concern common to all:** bank details must continue to print **only on the invoice** (today: only invoice uses `BRAND.bank` — A5 re-verifies) and never in any client itinerary/voucher.

## 7. Role & permission model (proposal — decisions in §12)

- **View Settings page:** admin/master (today's UI); server RLS allows tenant-wide select of tenant_settings/brand — display-level restriction stays.
- **Edit company/brands/config (FX, ladder, policy, rules, numbering):** admin + master (current RLS, unchanged) — **proposal: keep**.
- **Bank details view/edit:** currently admin/master edit; visible inside Settings and on invoices. **Proposal:** keep edit = admin/master; **D8** decides whether Finance also gets edit (would require an RLS policy change — small migration addition).
- **Blackout:** admin/master/supervisor (unchanged).
- **Regular/Supervisor:** no Settings access beyond blackout (supervisor); documents they can open already show brand data — unchanged.
- **Office-level settings:** none in P1-A — all settings are tenant-level (offices share brands/config); per-office overrides would be a future item.

## 8. Data safety

- **Empty config = today's behavior** everywhere (every reader falls back to the current hardcoded defaults) — the migration alone changes nothing visible.
- **Frozen snapshots stay frozen:** FX/ladder/policy defaults only pre-fill **new** quotes; existing quotations/reservations/documents render from their snapshots (same rule as always). Numbering patterns apply to newly issued numbers only.
- **Backward compatibility:** no snapshot shape changes at all in P1-A; brand fallback chain untouched.
- **Leak prevention:** bank details remain invoice-only (A5 check); config values (markup ladder!) are internal — the Settings page is already admin/master and **no config value is ever put into a client document payload** except the deliberately client-facing child policy/validity/footer text.

## 9. Tests

Config reader coercion (junk/missing/partial → safe defaults); FX/ladder seed logic (config present vs absent = DEMO_INPUT fallback); numbering pattern renderer (tokens, default-pattern equality with current formats, collision-tail preserved); brand stamp row mapping; sales-itinerary policy/validity fallback; role tests (settings write rejected for non-admin/master — action-level guard test); migration verification script (staging: columns exist, defaults applied, row counts unchanged); full 343-test baseline stays green per sub-batch.

## 10. Browser QA plan (staging only)

Screenshots per sub-batch under `prototype_audit/screenshots/app/`: `settings_before_p1a.png` / `settings_fx_p1a.png` (A1) · `settings_defaults_p1a.png` + `sales_itinerary_rules_p1a.png` (A2) · `brand_stamp_p1a.png` + `voucher_stamp_p1a.png` + `invoice_stamp_p1a.png` (A4) · `settings_numbering_p1a.png` + new invoice/quote number check (A3) · per-document sweep set (A5). Checks: new quote pre-fills; old quote/doc unchanged; Regular user cannot edit settings (canEdit false view); bank details absent from voucher/itineraries; admin-session QA (fresh cookie capture needed — noted from P1-C).

## 11. Risks

| Area | Level | Why |
|---|---|---|
| Migration (A1 columns) | **Low-Medium** | additive, no data transform; first migration since baseline — process discipline matters more than content |
| Document breakage | **Low** | fallbacks preserve current output; A5 verifies each doc |
| Role/security | **Low-Medium** | config holds internal margins ladder — already admin/master gated; D8 (Finance edit) would touch RLS |
| Data compatibility | **Low** | no snapshot changes; frozen docs unaffected |
| Numbering (if SEQ) | **Medium** | concurrency/uniqueness — mitigated by counter table + test, or avoided by random-tail |
| Rollback | **Low** | additive columns inert; one commit per sub-batch |

## 12. Owner decisions required

1. **D1 — Config location:** one tenant-level config (recommended, per §5) — or do any settings need per-brand values beyond the stamp (e.g. per-brand footer note)?
2. **D2 — Brands list:** which brands must exist now (MICE&Travel is seeded; add others — names/logos)?
3. **D3 — Legal entities / requisites:** current tenant_settings + per-brand requisites cover you, or do you need distinct legal-entity blocks now?
4. **D4 — Bank accounts:** one bank block per brand (current model) is enough now, or multiple accounts per brand (would justify a `brand_bank_accounts` table — deferrable)?
5. **D5 — Stamp/signature:** which documents must show it — voucher only, voucher+invoice (recommended), or more? Stamp images per brand to be provided by you.
6. **D6 — Numbering:** global patterns per document type (recommended) — per brand/year needed? Random tail (no migration, collision-safe as today) or true sequential `{SEQ}` (extra counter-table migration)? Your desired formats (e.g. `INV-{YY}{MM}-{SEQ}`)?
7. **D7 — Settings edit roles:** keep admin+master (recommended) or admin-only for some sections?
8. **D8 — Finance role:** may Finance edit invoice/bank defaults (requires RLS change) or view-only via documents (recommended for now)?
9. **D9 — Blackout:** confirmed already-done and out of P1-A scope?
10. **D10 — Editable now vs later:** confirm sub-batch order A1→A2→A4→A3→A5, or re-order/trim.
11. **D11 — Approve the single staging migration** (§4) so A1 can start. **Production migration explicitly deferred** until you approve it separately (recommended: after alpha sign-off).
12. **D12 — Initial values:** FX rates, markup ladder, child-policy text, validity days — provide with A1/A2 approval (can start empty = current behavior).

## 13. Recommended first sub-batch: **A1 — Config foundation + FX defaults**

Safest useful start: it carries the one approved migration while the visible change is minimal (empty config = zero behavior change), establishes the tested config-reader pattern every later sub-batch reuses, and delivers immediate value (no more demo FX in new quotes).

**Proposed acceptance checklist:**
- [ ] Migration applied on staging only; columns exist; row counts unchanged; app boots with empty config = behavior identical everywhere.
- [ ] Settings shows an FX-defaults editor (admin/master only); values persist and round-trip.
- [ ] New quote pre-fills FX from config; per-quote FX still editable; quote without config falls back to current defaults.
- [ ] Reopened old quotes/snapshots byte-identical behavior; pricing engine untouched (regression guard).
- [ ] Config reader unit-tested (junk-safe); role guard tested; 343-test baseline green; build green; screenshots captured.
- [ ] Production untouched; no dependency; nothing committed without approval.

## 14. Final recommendation

- **P1-A planning: READY.** Implementation can start **after** your §12 answers — minimally D11 (approve the staging migration), D6 (numbering model), D5 (stamp documents), D12 (initial values, may be empty).
- **Migration approval required: YES** — one small additive file (plus an optional second only if sequential numbering is chosen).
- **Alpha testing: continues in parallel safely** (each sub-batch is additive with fallbacks).
- **Approve next:** D-answers → A1 implementation (plan-checklist above) → stop → review, per the standing cadence.

---

## 15. OWNER DECISIONS — received 2 July 2026 (§12 answered)

- **D1:** tenant-level config; per-brand only for stamp/signature. ✔
- **D2:** brands stay as-is: **MICE&Travel, Tempel Travel Caucasus**; new brands added later manually via Settings. ✔
- **D3:** current brand+requisites model sufficient. ✔
- **D4:** one bank-details block per brand; multiple accounts deferred. ✔
- **D5:** stamp/signature on **Voucher + Invoice only**; not on Sales/Final Itinerary, Rooming, Guide Sheet. ✔
- **D6:** numbering = **pattern + random tail, NOT sequential**; no counter table, no second migration; sequential deferred. ✔
- **D7:** Settings edit = admin + master (unchanged). ✔
- **D8:** Finance cannot edit Settings/bank defaults; admin/master only. ✔
- **D9:** blackout confirmed done — excluded from P1-A. ✔
- **D10:** sub-batch order approved: **A1 → A2 → A4 → A3 → A5**. ✔
- **D11:** **staging migration for A1 APPROVED** (`tenant_settings.config jsonb default '{}'`, `brand.stamp_url text`, `brand.show_stamp boolean default false`). **Production migration: NOT to be done.** ✔
- **D12:** A1 initial values = current hardcoded/demo defaults so behavior does not change. **FX defaults: USD 1 · AZN 1.7 · GEL 2.7 · AMD 387 · EUR 0.92.** Markup ladder / child policy / validity days untouched in A1 → go to A2. ✔

**HARD STOP.** Plan only — no code, no migration file, no schema change, no dependency, no commit, production untouched. A1 implementation starts on the owner's explicit go.
