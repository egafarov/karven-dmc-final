# Karven — Owner-Decision Ledger (Canonical, 2026-07-14)

```text
MANDATORY SESSION START:
Read this entire ledger before planning, coding, reviewing, testing, committing, or closing
any Karven business/implementation work. Chat memory is not authoritative. This file is the memory.
This file is the SINGLE canonical owner-decision source. It supersedes, as active instruction sets:
  - LEGACY_ALPHA_OWNER_DECISION_LEDGER_2026-07-13.md          (historical: original register + code-evidence detail)
  - Karven_Owner_Decision_Checkpoint_Addendum_20260714_v5.md   (historical: raw Q&A checkpoint, contains stale text)
Working evidence (kept, still valid): KARVEN_CANONICAL_OWNER_DECISION_RECONCILIATION_2026-07-14.md
(the 182-ID coverage matrix, contradiction register D-1…D-12, and per-ID provenance behind this ledger).
Never mark anything VERIFIED_DONE without source evidence + tests + runtime evidence (when UI/documents are involved).
Every implementation slice must list the Decision IDs it closes and update THIS ledger before commit.
```

**Repository:** `C:\DMC SOFT\DMC SOFTWARE` · **Integration branch:** `p0-implementation` @ `32dbecbf03f905d59e3e8815a6a9292bd61a24c9` (merge PR #24; retained local `feat/core-3a-supplier-assignment` @ `3bab3cc`, tree-equal). · **Production:** https://www.karvensoft.com (`urlwatjtibfloefdbizd`) · **Staging:** `gkdevhytpemrziqxzyeq`.

**Decision-ID system:** OD-001…017 (original ledger register, retained as historical anchors) · LEG-001…026 · CON-001…033 · OWN-001…017 · CH-001…040 · FIN-001…045 · ROLE-001…015 · INF-001…003 · OPEN-001 · NEW-01/NEW-02. Classifications: OWNER_EXPLICIT / OWNER_CLARIFICATION(_SUPERSEDES) / ASSISTANT_INFERRED_WORKING / DEFERRED_V2 / DEFERRED_BETA / EXTERNAL_LEGAL_REVIEW. Statuses: OWNER_APPROVED_NOT_STARTED · IMPLEMENTING · IMPLEMENTED_NOT_VERIFIED · VERIFIED_DONE · BLOCKED · DEFERRED_V2 · DEFERRED_BETA · SUPERSEDED. Risk: GREEN/AMBER/RED (RED = schema, RLS, cross-module financial locks, document source-of-truth, role/office permissions — never downgraded for a small-looking UI).

## 1. Executive summary

Every owner decision through 2026-07-14 is consolidated here: the original Legacy-Alpha register (OD-001…017), the v5 checkpoint (roles, rooming sync, child policy, finance workflows, Regular visibility), the post-v5 Q&A decisions carried by the reconciliation inventory (return-home date, priced hotel configurations A/B/C, the full shared-Constructor collaboration model, the ownership model), and the final owner confirmation on Regular × markup. **Zero blocking questions remain.** Three working interpretations stay labelled INF; one item is external legal review (OPEN-001). The scope rule applies globally: **Admin = global; Master = office tree; Finance/Supervisor = office tree; Regular = exact office** — every older joint "Admin / Master" wording is normalized accordingly. Implementation review may begin after the owner approves this merged ledger (§22).

## 2. Source hierarchy & authority order

1. Owner's latest explicit clarification (final: `Karven_Final_Owner_Confirmation_Pax_Tier_Markup_20260714.md`).
2. Earlier explicit owner decision not superseded.
3. Accepted architecture invariants (§3).
4. `ASSISTANT_INFERRED_WORKING` items, visibly labelled (§18).
5. Current code — implementation evidence only, never business authority.

Full per-ID provenance, the coverage matrix (182/182) and the contradiction register (D-1…D-12): `KARVEN_CANONICAL_OWNER_DECISION_RECONCILIATION_2026-07-14.md`. Original forensic code-evidence per OD item: the 2026-07-13 ledger (historical).

## 3. Architecture invariants (binding on every slice)

- **Duration:** Programme is the source of tour duration; Quotation stores authoritative duration; Departure = Arrival + Nights; hotels occupy nights but do not define duration. (AQA-004 stays SUPERSEDED.)
- **Snapshots:** Constructor source drafts create IMMUTABLE Quotation route snapshots (CON-018). Booking carries independent operational snapshots (child policy CH-031, truth fields). NO silent back-propagation from Booking to Quotation — ever (CH-034).
- **Immutability:** issued client documents and completed financial transactions are immutable; changes create versions/reversing entries, never rewrites (§15, §16).
- **Pricing safety:** no calculation/pricing-logic change without explicit owner approval; saved-plan import calls existing approved recalculation paths. Two pricing changes ARE owner-approved and pending normal implementation review: priced hotel configurations A/B/C (LEG-015/016) and children in pax/FOC (CH-019).
- **Invoice numbering:** keep the approved partner-style pattern; never generic `INV-NNNNN`; corrected-Invoice/Credit-Note numbering must join the same scheme, subject to OPEN-001 (external legal review).
- **Existing verified behavior:** the Preserve set (§20) must not regress; targeted change only on a new owner decision.

## 4. Role & scope model  · ROLE-001…015, INF-001…003, final markup confirmation

**Scope (OWNER_CLARIFICATION, normalizes ALL older wording):** Admin — the only global role (all offices, sub-offices, company legal entities) [ROLE-001]. Master — director of ONE office tree: primary office + all sub-offices; no unrelated trees [ROLE-002]. Finance — office tree; ALL approved financial actions across it: invoice issuance, corrected invoices, credit notes, payment registration/reallocation, unallocated-credit application, partner-credit refunds, financial reviews [ROLE-003]. Supervisor — office tree [ROLE-004]. Regular — exact office only, no sub-office inheritance [ROLE-005].

**Multi-office Bookings [ROLE-006]:** Regular sees the whole Booking read-only for route/operational context; sensitive financial info hidden; edits ONLY operational items of its exact office; the Booking owner's office never expands Regular access.

**Regular sees [ROLE-007/008 + final confirmation 2026-07-14]:** client-facing selling prices; supplier costs required for operational work (exact-office accessible items); **markup and other pricing inputs needed to prepare the current Quotation — Regular may SEE and EDIT markup inputs in current-Quotation pax tiers** (exact-office scope; supersedes every older "Regular must not see markup" wording); Invoice existence + general status (Draft/Issued/Paid); the exact warning `Invoice review required — booking price changed`; after completion the neutral `Invoice review completed` + completion date/time [ROLE-010/012/013].

**Regular never sees [ROLE-009…015]:** Provisional/Final profit, aggregate P&L, ultimate company earnings, any profit/margin percentage; Invoice amount and currency; payment details; outstanding balances; Unallocated credit; `Superseded`/`Partially credited`/`Fully credited`; Credit-Note existence/details; the internal financial document chain; the chosen review resolution; the reviewer's identity. **Supervisor equally never sees profit/P&L [ROLE-009].** Supplier-cost visibility ≠ profit visibility — never conflate.

**ROLE-015 (Unallocated-credit visibility, in full):** Admin — all balances; Master — own tree; Finance — own tree; **Booking owner — a narrow explicit entitlement: read-only view of the balance relevant to that Booking (its partner legal entity × the invoicing company legal entity), in that Booking's context only, with no apply/reverse rights;** Supervisor and Regular — no visibility unless later explicitly approved.

**INF (working interpretations — labelled, owner-accepted unless overridden; do NOT silently upgrade):**
- **INF-001** — Regular/Supervisor supplier-cost EDIT authorization: granted by Master (or Admin) per specific Booking, to a named user, within that user's normal office scope, valid only while Costing is open, revocable, fully audited, auto-ends on costing-complete/transfer/deactivation/revocation.
- **INF-002** — monetary Provisional/Final P&L visible to Admin (global), Master (tree), Finance (tree); NOT to Supervisor/Regular — even when the Supervisor owns the Quotation/Booking (role-based, not ownership-based).
- **INF-003** — organization-wide structural settings are Admin-only unless the owner explicitly defines them as office-tree defaults.

### 4.1 Canonical role matrix (action-level)

Scope shorthand: **G** global · **T** own office tree · **O** exact office · RO read-only · ✗ not allowed.

| Action | Admin | Master | Finance | Supervisor | Regular | Owner-specific entitlement | Basis |
|---|---|---|---|---|---|---|---|
| Org-wide structural settings | ✓ G | ✗ (unless owner defines tree defaults) | ✗ | ✗ | ✗ | — | INF-003 |
| Global Child Policy (default) | ✓ edit G | RO | RO | RO | RO | — | CH-002 |
| Constructor shared drafts — view | ✓ all shared drafts | ✓ all shared drafts | RO content, all shared drafts | ✓ all shared drafts | ✓ all shared drafts | — | CON-003/012 (shared library — drafts have no owning office; edit scope lives on the save rows) |
| Constructor — ordinary save own responsible items | ✓ G | ✓ T | ✗ | ✓ T | ✓ O | — | CON-005/006 |
| Constructor — Save As (incl. foreign/structural) | ✓ any viewable shared draft | ✓ any viewable shared draft | ✗ | ✓ any viewable shared draft | ✓ any viewable shared draft | — | CON-010/011/012 |
| Constructor — Archive / Restore (shared routes) | ✓ G | ✓ T | ✗ | ✗ | ✗ | — | CON-016 |
| Office↔country responsibility mapping | ✓ G | tree-delegated config only | ✗ | ✗ | ✗ | — | CON-004 |
| Quotation ownership (be owner) | ✓ G | ✓ T | ✗ | ✓ T | ✗ | owner = responsible person | OWN-001 (office-relation constraint not decided — §19 residual) |
| Booking ownership (be owner; carry-over) | ✓ G | ✓ T | ✗ | ✓ T | ✗ | Quotation owner carries into Booking if active & eligible | OWN-010/011/012 |
| Ownership transfer — normal / forced | initiate G / force G+reason | initiate T / force T+reason | ✗ | as current owner | ✗ | candidate must accept (normal) | OWN-005/007 |
| Quotation pax tiers — edit current Quotation (incl. markup) | ✓ G | ✓ T | RO | ✓ T | ✓ O | — | LEG-010 + final confirmation |
| Partner default tiers — manage | ✓ G | ✓ T | RO | ✗ | ✗ | — | LEG-009/010 |
| Booking operational items — edit | ✓ G | ✓ T | ✗ (financial only) | ✓ T | ✓ O (own-office items) | — | ROLE-006, CON-005 |
| Critical-item resolution (close) | ✓ G | ✓ T | financial categories only (T) | criticals of offices within own tree | propose/edit only | — | CON-028 (+ROLE-004 scope) |
| Supplier-cost visibility | ✓ G | ✓ T | ✓ T | ✓ T | ✓ O | — | ROLE-008 |
| Supplier-cost editing (Costing open) | ✓ G | ✓ T | ✓ T | via Master/Admin authorization (INF-001) | via Master/Admin authorization (INF-001) | — | LEG-023, INF-001 |
| Costing complete (set) | ✓ G | ✓ T | ✓ T | ✓ T (if allowed in Booking) | ✓ O (if allowed in Booking) | — (rule: any allowed employee, validation passing) | LEG-022 |
| Costing reopen | ✓ G + reason | ✓ T + reason | ✗ | ✗ | ✗ | — | LEG-022/023 |
| P&L visibility (money) | ✓ G | ✓ T | ✓ T | ✗ (even as owner) | ✗ | none — role-based | INF-002, ROLE-009 |
| Invoice review — close | ✓ G | ✓ T | ✓ T | ✗ (non-owner) | ✗ | Booking owner ✓ (incl. a Supervisor-owner) | FIN-002 |
| Invoice / corrected Invoice / CN — issue; void | ✓ G | ✓ T (where issuance permission retained — FIN-005) | ✓ T | ✗ | ✗ | Booking owner selects/requests only | FIN-005/009/011 |
| Payment reallocation | ✓ G | ✓ T | ✓ T | ✗ | ✗ | Booking owner requests | FIN-015 |
| Unallocated credit — apply / reverse | ✓ G | ✓ T | ✓ T | ✗ | ✗ | Booking owner: RO view of the balance of that Booking's partner legal entity × company legal entity only | FIN-018/025, ROLE-015 |
| Partner-credit refund (create / edit Pending / cancel / mark Paid) | ✓ G | ✓ T | ✓ T | ✗ | ✗ | — | FIN-034/040/041/043 |
| Rooming sync — Update calculation from Rooming | ✓ G | ✓ T | ✗ | ✗ | ✗ | Booking owner ✓ | CH-026 |
| Rooming sync — Restore Rooming from calculation | ✓ G | ✓ T | ✗ | ✓ responsible office within own tree | ✗ | Booking owner ✓ | CH-026 |
| Child Policy override (Quotation / Booking) | ✓ G | ✓ T | RO | ✗ unless owner | RO | Quotation/Booking owner ✓ | CH-005/032/033 |
| Impact Review bypass (`Proceed without review`) | ✓ G | ✓ T | ✗ | ✗ | ✗ | owner/Supervisor cannot (unless also Admin/Master) | CH-028 |
| Sales Itinerary — issue version | ✓ G | ✓ T | ✗ | ✗ | ✗ | Quotation owner ✓ | CON-033 |

## 5. Partner & payment terms  · LEG-001…005 (historical OD-001/002/003)

### S1 implementation status — closed 2026-07-19

- **LEG-001 — VERIFIED_DONE.**
- **LEG-002 — VERIFIED_DONE.**
- **LEG-003 — VERIFIED_DONE.**
- **LEG-004 — VERIFIED_DONE.**
- **LEG-005 — DEFERRED_V2** (unchanged; real hotel release-date logic remains V2).

Closure basis: committed source through `18bdc82750f3d24652be748adeab6ee31390f650`; clean local migration chain `0001→0071`; four SQL matrices (F1 / S3 / S1-geo / S1-payment) PASS; 1683/1683 Vitest across 107 files; ESLint 0 errors + `next build` TypeScript 0 errors; staging migrations `0069/0070/0071` (0071 applied 2026-07-19 12:51:26 UTC, ledger version `20260719125126`); authenticated desktop staging runtime; real staging-connected 375px visual pass; owner-accepted advisor waivers/deferments; targeted `0071` advisor closure (three findings removed, two expected new `unused_index` accepted); unchanged business fingerprints. Evidence: `KARVEN_S1_FINAL_CLOSURE_REPORT_2026-07-19.md`.

- **LEG-001:** Country = required normalized searchable single-select (names/variants/codes searchable; no uncontrolled variants). City = normalized, country-filtered single-select; changing Country clears City after confirmation; missing city → employee request, approved by Admin (global) / Master (tree); pending request visible but never silently canonical. Languages = controlled searchable multi-select (no `ENG`/`English`/`English language` duplicates). **Source market is REMOVED — not renamed, no region replacement.** Segment focus: no approved taxonomy — keep free text, do not invent (open, non-blocking).
- **LEG-002:** Payment terms are hard controlled choices: `Full prepayment` · `Upon arrival` · `50% after departure` · `Credit`. Payment timing and payment METHOD are separate fields.
- **LEG-003:** Full prepayment = 100% before arrival, optional `X calendar days before arrival` (blank = any time before arrival). Upon arrival = 100% on arrival before services; default method Cash — editable, never hard-locked. 50/50 = first 50% before arrival (optional X days; blank = any date before arrival); remaining 50% within **7 calendar days after the group returns to its home country**. Credit = mandatory `Credit days: X`, counted **from the return-home date** — never from invoice creation/sending, arrival, or local tour start.
- **LEG-004 (closes old OI-1):** Reservation has a separate **`Return home date`** — the actual date the group returns home; may be blank; **never silently derived from local tour end (`end_date`)**; required for Credit and second-50% deadline calculations; changes recalculate deadlines and are audited.
- **LEG-005 (DEFERRED_V2):** release-deadline-based payment ("full prepayment before free-cancellation deadline") is V2 with real hotel release-date logic; never faked via `option_release_date` or hold `release_date`.

## 6. Navigation, visual polish, small UX  · LEG-006/007/018/019/026 (historical OD-004/005/014/015)

- **LEG-006/026:** Dashboard → section → internal sub-navigation; NO permanent global nav bar (AQA-003 SUPERSEDED). Consistent page header: LEFT breadcrumb `Dashboard / Section / Current page` (Dashboard always a deterministic link; current item clearly identified; no browser-history-style "Back" as primary navigation), RIGHT page actions, BELOW section nav; long names degrade gracefully; mobile shortens breadcrumbs keeping the title.
- **LEG-007:** small, careful visual polish only (hierarchy, contrast, spacing, cards, status colors, typography, icons, hover/focus, action clarity, empty states, tables, responsive). Forbidden: radical redesign, new IA, workflow changes for aesthetics, decorative color everywhere, heavy gradients/shadows, toy icons, oversized cards, wholesale component replacement.
- **LEG-018:** reservation's source-quotation link opens in a new tab: `target="_blank" rel="noopener noreferrer"`; current reservation stays open.
- **LEG-019:** transport catalogue gets LOCAL cleanup only (Vehicle/Capacity/Recommended pax/Status/Actions; `Active`/`Inactive` not `off`; `—` for missing numerics; compact card on narrow screens) — no redesign.

## 7. Pax tiers & pricing visibility  · LEG-008/009/010/020 (historical OD-006), final owner confirmation

- **LEG-008:** the global default ladder has EXACTLY eight rows: `40+1 FOC Coach · 35+1 Coach · 30+1 Coach · 25+1 Coach · 20+1 Midi · 15+1 Midi · 10+1 Midi · 10+1 Sprinter` (both 10+1 rows distinct).
- **LEG-009:** hierarchy `Global default → Partner full setup → Quotation override`. Partner defaults may add/remove/reorder/duplicate/change rows entirely. Quotation override NEVER silently writes back; explicit `Save current tiers as partner default` requires confirmation.
- **LEG-010 (OWNER_EXPLICIT, final confirmation 2026-07-14):** Partner default tiers — Admin (global) and Master (tree) manage. Current-Quotation tiers — Admin (global), Master (tree), Supervisor (tree) and **Regular (exact office) may modify, INCLUDING seeing and editing the markup inputs** (pax/FOC/vehicle/order + markup %/pp). Finance is read-only for tier authoring. Never infer the reservation's real pax from a tier (AQA-019 truth preserved).
- **LEG-020:** NO margin/profitability percentages anywhere (internal or external). Quotation markup % stays an internal pricing input for authorized roles. P&L is money only.

## 8. Hotel configurations A/B/C  · LEG-015/016 — explicit supersession

- The old rule **"hotel alternates are never priced" is OBSOLETE** (historical note: it was the frozen P0-1/D1 code design and the 2026-07-13 ledger's OD-012 premise; superseded by the owner's later clarification).
- **LEG-015:** hotel options A/B/C are **full priced hotel configurations**. Programme, meals, transport, guide and attractions remain COMMON across options; only hotels (and hotel-related price) differ. Maximum three configurations. Option A is primary; B/C never replace A without explicit action.
- **LEG-016:** Sales Itinerary creation requires an explicit configuration choice (1/2/3) — NO default, cannot continue until chosen; render only the selected/available option columns/blocks; never render empty option blocks.
- External documents still never show margin percentages (LEG-020). Presentation rules from the historical OD-012 that survive: one comparative price table headed `Pax | OPTION A | OPTION B | OPTION C` (never long hotel names as headers); compact option-identification blocks grouped by city; hotel names clickable only when a catalogue website URL exists, plain otherwise, never broken links.

## 9. Programme content & client documents  · LEG-011…014, LEG-024/025 (historical OD-008…011, OD-017)

- **LEG-011:** auto-generated, non-priced, non-supplier, EDITABLE programme notes: arrival `Meeting at the {arrival city/airport}` (from stored route/airport data, never hard-coded), departure `Transfer to the airport` (final day; location only when supported), inter-city `Return to {city}`, overnight (Sales `Overnight in {city}`; Final = confirmed hotel name, `TBA` if unconfirmed). Source-data changes affecting an auto line prompt `Update automatically / Keep current / Review changes`; NEVER silently overwrite manual text; auto vs manually-edited provenance is tracked; no duplicate manual+auto lines for one semantic event.
- **LEG-012:** Sales programme uses typical meal labels (`Local Lunch`, `Asian Dinner`…) — real restaurant names never leak into Sales. Final day-by-day = `“{Meal type} at {confirmed restaurant}”`, `TBA` when unconfirmed. Dishes never appear in the day-by-day programme.
- **LEG-013:** Final document has a separate **MENUS** section: client-safe dish content only; the internal technical menu name is never shown; confirmed restaurant without a selected menu → `Menu: TBA`.
- **LEG-014:** guide & transport are summarized in INCLUDED by service type and day coverage, never repeated as per-day supplier lines. Transport types stay distinct (`Airport transfer on days 1 and 5`, `Coach service on days 2, 3 and 4`). Guide: `…throughout the programme` when fully covered, else explicit day list; no automatic `airport assistance only` phrasing (manual only). Coverage derives from authoritative service/programme scope.
- **LEG-024:** Invoice may be issued at any time; unconfirmed suppliers ⇒ clear WARNING, never a hard block.
- **LEG-025:** Final Itinerary is never globally hard-blocked. Hotel/restaurant/guide: confirmed concrete data when operationally confirmed, else `TBA`. **Transport company name never appears in Final** — unconfirmed transport affects internal readiness, the invoice warning and internal ops documents, but creates no TBA company line. **N/A ≠ TBA:** genuinely-not-applicable categories are omitted or shown as a contextually correct "not included", never as pending.
- Operational supplier assignment/readiness stays separate from the financial cost ledger; direct linkage remains DEFERRED_BETA (§17).

## 10. Shared Constructor & source-to-Quotation collaboration  · CON-001…033 (supersedes historical OD-007 where they conflict)

- **CON-001/002/003:** Constructor is a shared cross-country/cross-office route library; drafts carry creator/origin/audit metadata but NO exclusive business owner; all offices see shared drafts.
- **CON-004:** Office → Responsible-countries mapping is configurable and Admin-managed; a Master manages only office-tree configuration explicitly delegated to that tree.
- **CON-005:** each office ordinary-saves its responsible country/item parts; Admin global; Master tree; **Finance read-only for programme content**.
- **CON-006:** transition-day items carry ITEM-LEVEL country; responsible office derives from the mapping; different offices ordinary-save their own items on the same transition day.
- **CON-007:** `Save` updates the current shared draft; `Save As` creates a linked shared variant.
- **CON-008:** full audit = user, office, timestamp, affected country/section, action, source/version, diff.
- **CON-009:** material structural changes = add/remove day; total days/nights change; add/remove country; country order change; moving a whole day to another country; changing country-block boundaries.
- **CON-010:** a material change inside one's OWN section warns and defaults to Save As; overwriting the current draft only after explicit confirmation.
- **CON-011:** editing outside assigned countries, or changing whole-route structure/composition/order/boundaries ⇒ `Save` disabled; only `Save As`.
- **CON-012:** a Save-As variant is immediately visible to all offices; the original is unchanged; lineage retained.
- **CON-013:** ordinary edits inside an existing own-office day (attractions, texts, meals, item order) trigger no structural warning.
- **CON-014:** no whole-route lock; country sections save independently.
- **CON-015:** same-section concurrency never last-write-wins; options `Review changes` / `Reload latest` / `Save as`; presence indicator optional and non-blocking.
- **CON-016/017:** Archive/Restore of shared routes = Admin global / Master tree only; soft delete with mandatory reason, audited, lineage preserved; an archived route is fully read-only — no Quotation creation, no Save As until restored.
- **CON-018:** creating a Quotation from Constructor stores an IMMUTABLE route snapshot; later source changes never auto-update or auto-recalculate the Quotation.
- **CON-019/020/021:** the Quotation shows a newer-source-version notification with comparison; updates apply SELECTIVELY per changed country block (unchanged blocks and quotation-specific edits outside selected blocks remain); comparison is three-way — Original route / current Quote / new Constructor.
- **CON-022/023:** conflicts resolve at element level (`Keep Quote version` / `Accept Constructor version`); a new/removed day is an indivisible structural unit; a modified existing day may merge element-wise.
- **CON-024/025:** day add/remove requires Impact Review over duration/nights, accommodation, guide, transport, meals, paid attractions, pricing; never invent missing services/suppliers — unresolved changes become `Needs review`.
- **CON-026/027:** a Quotation draft may save with `Needs review`, but **Sales Itinerary issuance is blocked while CRITICAL unresolved items exist**. Critical categories: duration/nights, accommodation, guide coverage, transport coverage, meals, paid attractions, price calculation. (Final Itinerary/Invoice stay un-hard-blocked — different documents, LEG-024/025.)
- **CON-028:** each office resolves its own operational criticals; Supervisor closes criticals of offices within the Supervisor's office tree ("own-office" read per ROLE-004 scope); Regular edits/proposes but cannot close critical; Finance closes only financial critical categories; Admin globally, Master in tree.
- **CON-029/030:** closing a critical requires a mandatory resolution note + audit (person, role, office, time, old/new values, version; attachments optional); a later related change auto-REOPENS the item, keeps the old note, logs the trigger, and blocks Sales Itinerary again.
- **CON-031/032/033:** a released Sales Itinerary becomes `Outdated — quotation changed after issuance` (file unchanged; warning on resend/download; no PDF watermark); versions are sequential — latest valid is `Current`, older are `Outdated`; each new version gets an automatic INTERNAL-only change summary (Quotation owner/Admin/Master-tree review/edit it; other offices see only their own changes); **only the Quotation owner, Admin, or Master in tree may issue a Sales Itinerary version.**

- **LEG-017 (saved-itinerary picker in the Quotation Builder):** primary workflow = `Use saved itinerary` → filtered picker → preview → import → recalculate (existing approved pricing paths only — never duplicated math). Default match = same number of nights AND the exact same SET of involved countries. `Show similar plans` may add ±1 night and same countries in a different order. **Never show a plan containing an additional country;** a plan missing a required country is also not an exact match. The existing push-from-Constructor flow may remain as a shortcut, not the primary path. Import preserves provenance.

## 11. Quotation/Booking ownership & transfer  · OWN-001…017

- **OWN-001/011:** Quotation and Booking owners may be ONLY Supervisor, Master or Admin; Regular and Finance can never own.
- **OWN-002:** when Regular or Finance initiates `Use in Quotation`, an eligible owner must be assigned.
- **OWN-003:** Admin has inherited global access; Master inherited access only in its tree; ownership itself changes only by transfer.
- **OWN-004/005/006:** transfer only to an eligible owner; normal transfer initiated by the current owner or Admin/Master-in-tree and requires candidate ACCEPTANCE (owner stays responsible until then); requests have no expiry; candidate may decline without reason; initiator may cancel without reason; only ONE active transfer request per record.
- **OWN-007/008/009:** Admin (global) / Master (tree) may FORCE transfer immediately with a mandatory reason and no acceptance; a forced transfer cancels any pending request as `Cancelled by forced transfer` and notifies previous owner, new owner and the cancelled candidate; full ownership history and audit are preserved.
- **OWN-010/012:** the same model applies to Bookings/Reservations; the Quotation owner carries into the Booking if active and eligible.
- **OWN-013…017:** user deactivation is BLOCKED while the user owns active Quotations/Bookings — Admin/Master-in-tree must transfer them first (bulk transfer allowed). Blocking Quotation statuses: Draft, In progress, Sent, Under revision, Awaiting decision, Won-not-fully-handed-over; non-blocking: Lost, Cancelled, Archived, Won-fully-handed-over. Blocking Reservation statuses: Pending, Confirmed, In operation, Completed-with-open-Costing-or-unresolved-payments/refunds/penalties; non-blocking: Cancelled-after-settlement, Closed, Archived. (Status names ↔ current code machines: §19 mapping task — do not invent.)
- **Scope note (not decided — do not infer):** owner ELIGIBILITY is defined by role and active status only; whether the owner's office must relate to the record's office tree was never decided — listed as a §19 implementation-review confirmation item.

## 12. Child Policy, children & Rooming  · CH-001…040 (NEW-02 is thereby fully specified)

**Global policy.** CH-001: the simple full-package child-discount model is preserved. CH-002: ONE organization-wide global Child Policy for all offices; only Admin may change it; Master/Finance/Supervisor/Regular are read-only (no per-tree policies). CH-003: default = 0–2 free; 3–10 with extra bed −10%; 3–10 without extra bed −20%; 11+ adult price — discount computed from the full package selling price. CH-004: global changes apply ONLY to new Quotations; existing Quotations/Bookings keep their snapshots, never auto-recalculate.

**Quotation override.** CH-005: enabled/edited by Quotation owner / Admin / Master-in-tree; Regular & Finance view-only. CH-006: no reason required; recalculates; audited (old/new, user, role, office, timestamp). CH-007: prominent internal `Custom Child Policy` badge; client documents show the exact applied rules without a "custom" label. CH-008: editable fields = free-age boundary, adult-from-age boundary, extra-bed discount, no-extra-bed discount. CH-009/010/011: exactly three consecutive bands `0–X free / X+1…Y−1 discounted / Y+ adult`; no gaps/overlaps/extra bands; the discount band contains ≥1 whole age (AdultFrom ≥ FreeThrough + 2); discounts are whole integers 0–100% (0% = full adult price; 100% = free for that band/bed condition).

**Entry & ages.** CH-012: child block supports ages 0–12; 11–12 = adult price but stay in the child/rooming block; 13+ entered as adult. CH-013: children UI collapsed/hidden by default; fully hidden when no children. CH-014/015: rows carry DOB or Age-on-arrival, Quantity, Extra bed where applicable, plus internal Applied rule / Price per child / Group total; qty=1 uses DOB or age; qty>1 may share an age; exact-DOB children are separate rows. CH-016/017: DOB primary, age fallback; age determined on the group arrival date; DOB/arrival changes recalculate; a MANUAL age stays unchanged when arrival changes (no auto `Needs review` for that alone) and must be a whole integer. CH-018: extra bed hidden for 0–2; mandatory Yes/No for 3–12; for 11–12 it is Rooming-only (no price effect).

**Pax & FOC.** CH-019: operational pax/FOC = adults + children 3–12; infants 0–2 are EXCLUDED from operational pax, transport capacity, pax-tier and FOC but INCLUDED in total persons travelling and Rooming. (Owner-approved pricing-model change; passes normal implementation review.)

**Rooming generation.** CH-020/021/022: on Quote→Booking, grouped child rows create individual unnamed Rooming placeholders; infant rows get the automatic note exactly `BABY COT PLEASE` (no extra-bed controls/status); 3–12 rows carry exactly `WITH EXTRA BED` or `WITHOUT EXTRA BED`.

**Supplier free text.** CH-023: `supplier.child_policy` stays an internal hotel note; never drives pricing, client documents or overrides; conflicts raise a non-blocking internal warning only.

**Rooming ↔ calculation.** CH-024/025: Rooming is operational and never silently changes calculation; mismatches are visible; exactly two explicit actions — `Update calculation from Rooming` and `Restore Rooming from calculation`. CH-026: Update-calc = Booking owner / Admin / Master-tree (NOT Supervisor/Regular/Finance); Restore-Rooming = Booking owner / a Supervisor whose office tree contains the responsible office (= the office responsible for the affected accommodation/operational items per the office↔country responsibility model, CON-004/006) / Admin / Master-tree; Regular & Finance see the mismatch but cannot sync. CH-027: sync that changes pricing, child category, extra-bed status, accommodation conditions or another critical input ⇒ Impact Review by default + recalculation. CH-028: `Proceed without review` = Admin (global) / Master (tree) only, with explicit second confirmation + mandatory reason + full audit; recalculation still occurs; affected items stay `Needs review`; Sales Itinerary issuance stays blocked until criticals are resolved.

**Policy actions.** CH-029/030: `Apply latest company Child Policy` on a Quotation = Quotation owner/Admin/Master-tree; shows comparison; replaces the snapshot; recalculates; audited; with an active Custom policy it needs a separate explicit confirmation and removes the custom status. CH-031: Quote→Booking copies the applied policy into an INDEPENDENT Booking snapshot (immune to later global/Quotation changes). CH-032/033: `Update Booking Child Policy` and Booking-specific Custom policy = Booking owner/Admin/Master-tree (Supervisor/Regular/Finance cannot); explicit action + comparison + recalculation + Impact Review + audit; no reason required for Custom. CH-034: Booking policy NEVER propagates back to the source Quotation — no automatic and no manual reverse sync. CH-035/036/037/038: `Restore Child Policy from source Quotation` = the ORIGINAL creation-time snapshot (not the Quotation's current policy); `Apply current Child Policy from source Quotation` = the exact CURRENT Quotation policy incl. active Custom (never substituting the company default); both = Booking owner/Admin/Master-tree with comparison, confirmation, recalculation, Impact Review, audit; the Booking `Custom` status is removed/applied per the copied policy.

**Documents.** CH-039: a Child-Policy change after client-document issuance marks affected documents `Outdated — Booking changed after issuance`; issued files stay unchanged; regeneration creates a new version; full history. CH-040: the Sales Itinerary prints the EXACT default/custom policy text — default lines: `0–2 free of charge` / `3–10 with extra bed: 10% discount` / `3–10 without extra bed: 20% discount` / `11+ adult price` (this supersedes the old `rates on request` wording); calculated child prices are NOT shown (optional checkbox = V2).

## 13. Costing & P&L  · LEG-021/022/023 (historical OD-016), INF-001/002

- **LEG-021:** no supplier costs ⇒ `Profit is not calculated` (never a fake 100%). Costing open ⇒ `Provisional profit`. `Costing complete` requires: ≥1 active cost line; all required fields filled; no active pending lines; all active lines confirmed; no amount/currency validation errors.
- **LEG-022:** any employee otherwise allowed in the Booking may set `Costing complete` when validation passes. While complete, ALL cost/profit-affecting data is locked for EVERYONE — including Admin and Master; no elevated bypass; server-enforced. Reopen = Admin (global) / Master (tree) only, with a mandatory reason; reopening returns profit to Provisional; completion, reopening, reasons and later changes are audited. `Final profit` is displayed only while costing is complete.
- **LEG-023:** Finance may create, edit and confirm cost lines while Costing is OPEN, within its office tree; **Finance cannot reopen completed Costing.** (Supersedes the old "Finance read-only" assumption; the current code's `auth_can_edit_money` post-tour-start bypass for admin/master/finance is implementation evidence that must be REALIGNED to these rules.)
- Regular/Supervisor cost editing goes via Master (or Admin) authorization — INF-001 (§4). Monetary P&L visibility — INF-002 (§4). No percentages anywhere — LEG-020 (§7).

## 14. Finance workflows  · FIN-001…045

**Invoice review after Booking price change.** FIN-001: never auto-edit/auto-void/delete the Invoice; show exactly `Invoice review required — booking price changed`. FIN-002: close = Finance (tree) / Booking owner (including a Supervisor-owner) / Admin / Master (tree); a NON-owner Supervisor and Regular see the warning (per their ROLE-012 visibility) but cannot close. FIN-003: closing requires EXACTLY ONE resolution — `Issue corrected Invoice` / `Create Credit Note` / `Keep original Invoice unchanged`. FIN-004: keep-unchanged ⇒ mandatory reason + audit (reviewer, role, office, timestamp, old/new Booking price, resolution). FIN-005: DIRECT issuance of corrected Invoices / Credit Notes = Finance (tree) / Admin / Master (tree, where issuance permission is retained); the Booking owner selects/requests but cannot issue without a financial/admin role.

FIN-005 note: the "where issuance permission is retained" qualifier for Master is owner wording; HOW that retention is configured (by whom, at what level) was not decided — §19 implementation-review confirmation item; do not invent.

**Corrected Invoice.** FIN-006: the original is never overwritten — it becomes `Superseded`; the corrected Invoice is a NEW document with a NEW unique number referencing the replaced one; full version chain + audit. FIN-014: payments never move automatically to the corrected Invoice.

**Credit Note.** FIN-007: own unique number + mandatory reference to the original Invoice; the original is NOT `Superseded` — it becomes `Partially credited` (0 < active credited < amount) or `Fully credited` (= amount). FIN-008: multiple CNs allowed; total ACTIVE credited amount never exceeds the Invoice amount. FIN-009/010: void CN = Finance (tree)/Admin/Master (tree) + mandatory reason; the document stays in history as `Voided`, excluded from the active credited total; the Invoice status recalculates automatically.

**Void Invoice.** FIN-011: only Finance (tree)/Admin/Master (tree) + mandatory reason; never deleted; number never reused; full history. FIN-012/013: cannot void while any ACTIVE Credit Note or any ACTIVE payment remains — first void CNs and refund/reverse/reallocate payments.

**Payment reallocation.** FIN-015: `Reallocate payment` is explicit (source document, destination document, amount, confirmation, audit); executed by Finance (tree)/Admin/Master (tree); the Booking owner sees the issue and may request. FIN-016: partial reallocation allowed; bounded by the source payment's unapplied balance AND the target Invoice's outstanding balance; the remainder stays on the source.

**Unallocated credit.** FIN-017: excess payment may remain as partner-level `Unallocated credit` — never auto-applied; explicit financial action + confirmation + audit only. FIN-018/019: applying it to an Invoice = Finance (tree)/Admin/Master (tree); partial use allowed. FIN-029: it never blocks closing a specific Booking by itself. FIN-030/031/032: jointly scoped to the PARTNER legal entity AND the COMPANY legal entity that received the funds; never transferable across partner legal entities (including related brands/contacts/groups) or between company legal entities (credit received by INTER SG LLC is usable only against an INTER SG LLC invoice, never MTI LLC); stored at partner-legal-entity level (branch-agnostic — usable for any branch of that same legal entity, company entity still matching). FIN-033: the partner financial overview shows SEPARATE, non-transferable balances per company legal entity × currency; no combined totals across entities/currencies. Visibility per ROLE-015.

**Cross-currency.** FIN-020/021: application in another currency requires an explicit rate + rate date + source/converted amounts + full audit; the system prefills the current rate; Finance (tree) / Admin (global) / Master (tree) may change it (no reason); both proposed and applied rates are stored. FIN-022: a completed allocation stores an IMMUTABLE transaction snapshot; later system-rate changes never recalculate it. FIN-023/024: rate precision ≤ 6 decimals; money by currency precision; direction always `1 unit source = X target` (e.g. `1 USD = 1.700000 AZN`); never display an inverse rate.

**Reverse credit allocation.** FIN-025: only via explicit `Reverse credit allocation` = Finance (tree)/Admin/Master (tree) + mandatory reason; the original allocation is kept; a REVERSING ENTRY returns the credit and recalculates the Invoice outstanding. FIN-026: cross-currency reversal returns EXACTLY the original source amount in the original source currency using the original snapshot — never the current rate, never a new FX difference. FIN-027: reversal may move the Invoice `Paid → Partially paid/Unpaid`, recalculates outstanding, REOPENS the financial review, preserves history. FIN-028: outstanding balance blocks the final `Closed` status; the Booking may stay operationally `Completed` (`Closed` semantics → §19 mapping).

**Refund partner credit.** FIN-034/035: `Refund partner credit` = Finance (tree)/Admin/Master (tree); mandatory reason + source amount + source currency + payout currency + method + audit; partial refunds allowed, never exceeding available credit; the remainder stays on the partner profile. FIN-036/037/038: cross-currency refunds use the approved rate controls + immutable snapshot; the SOURCE credit amount is primary (reserved/deducted exactly); the payout amount is derived and rounded by payout-currency precision; the source amount is never reverse-calculated; rounding differences are stored separately on the transaction — they neither return to credit nor create debt. FIN-039: workflow `Pending refund → Paid`; Pending reserves the source amount (available credit is reduced; money not yet paid); Paid permanently deducts it. FIN-040: only Finance (tree)/Admin/Master (tree) mark `Paid`; actual payment date + payment reference are MANDATORY; attachment optional. FIN-041: cancel Pending = same roles + mandatory reason; reserved amount returns. FIN-042: a Paid refund is IMMUTABLE — no cancel, no void, no delete, no reverse (owner-declared irreversible; do not invent a reverse flow). FIN-043/044/045: while Pending the same roles edit amount/currency/method without a reason (reserve recalculates; audit old/new); amount-only change keeps the selected rate (no auto-refresh) and recalculates the converted amount; a payout-CURRENCY change clears the old rate and BLOCKS save until the system rate is explicitly refreshed or a new manual rate is entered (old pair stays in audit history).

## 15. Audit & immutability principles (all financial and policy operations)

Never silently overwrite issued documents. Never silently synchronize Rooming, calculation, Booking or Quotation policy. Preserve old/new values; user, role, office, date, time; document lineage; immutable snapshots for completed exchange-rate transactions. Use reversing entries instead of deleting completed financial operations where reversal is allowed. Where the owner declared an operation irreversible (e.g. Paid refunds), do NOT invent a reverse flow.

## 15A. Decision-ID coverage index (every ID individually greppable; home section given)

- **LEG:** LEG-001 §5 · LEG-002 §5 · LEG-003 §5 · LEG-004 §5 · LEG-005 §5/§17 · LEG-006 §6 · LEG-007 §6 · LEG-008 §7 · LEG-009 §7 · LEG-010 §7 · LEG-011 §9 · LEG-012 §9 · LEG-013 §9 · LEG-014 §9 · LEG-015 §8 · LEG-016 §8 · LEG-017 §10 · LEG-018 §6 · LEG-019 §6 · LEG-020 §7 · LEG-021 §13 · LEG-022 §13 · LEG-023 §13 · LEG-024 §9 · LEG-025 §9 · LEG-026 §6.
- **CON:** CON-001 · CON-002 · CON-003 · CON-004 · CON-005 · CON-006 · CON-007 · CON-008 · CON-009 · CON-010 · CON-011 · CON-012 · CON-013 · CON-014 · CON-015 · CON-016 · CON-017 · CON-018 · CON-019 · CON-020 · CON-021 · CON-022 · CON-023 · CON-024 · CON-025 · CON-026 · CON-027 · CON-028 · CON-029 · CON-030 · CON-031 · CON-032 · CON-033 — all §10.
- **OWN:** OWN-001 · OWN-002 · OWN-003 · OWN-004 · OWN-005 · OWN-006 · OWN-007 · OWN-008 · OWN-009 · OWN-010 · OWN-011 · OWN-012 · OWN-013 · OWN-014 · OWN-015 · OWN-016 · OWN-017 — all §11.
- **CH:** CH-001 · CH-002 · CH-003 · CH-004 · CH-005 · CH-006 · CH-007 · CH-008 · CH-009 · CH-010 · CH-011 · CH-012 · CH-013 · CH-014 · CH-015 · CH-016 · CH-017 · CH-018 · CH-019 · CH-020 · CH-021 · CH-022 · CH-023 · CH-024 · CH-025 · CH-026 · CH-027 · CH-028 · CH-029 · CH-030 · CH-031 · CH-032 · CH-033 · CH-034 · CH-035 · CH-036 · CH-037 · CH-038 · CH-039 · CH-040 — all §12.
- **FIN:** FIN-001 · FIN-002 · FIN-003 · FIN-004 · FIN-005 · FIN-006 · FIN-007 · FIN-008 · FIN-009 · FIN-010 · FIN-011 · FIN-012 · FIN-013 · FIN-014 · FIN-015 · FIN-016 · FIN-017 · FIN-018 · FIN-019 · FIN-020 · FIN-021 · FIN-022 · FIN-023 · FIN-024 · FIN-025 · FIN-026 · FIN-027 · FIN-028 · FIN-029 · FIN-030 · FIN-031 · FIN-032 · FIN-033 · FIN-034 · FIN-035 · FIN-036 · FIN-037 · FIN-038 · FIN-039 · FIN-040 · FIN-041 · FIN-042 · FIN-043 · FIN-044 · FIN-045 — all §14.
- **ROLE:** ROLE-001 · ROLE-002 · ROLE-003 · ROLE-004 · ROLE-005 · ROLE-006 · ROLE-007 · ROLE-008 · ROLE-009 · ROLE-010 · ROLE-011 · ROLE-012 · ROLE-013 · ROLE-014 · ROLE-015 — all §4.
- **INF/OPEN/NEW:** INF-001 §4/§18 · INF-002 §4/§18 · INF-003 §4/§18 · OPEN-001 §18 · NEW-01 §17 · NEW-02 §12/§17.
- **Historical anchors:** OD-001…017 (2026-07-13 ledger; superseded/refreshed as mapped in the canonical reconciliation §C); AQA-001…031 (§20).

## 16. Supersession register (historical rules that must NOT survive as active instructions)

| # | Old rule (kept as history only) | Superseded by |
|---|---|---|
| 1 | "Regular must not see supplier costs" (v5 §22.1) | ROLE-008 / v5 §23.1 — Regular & Supervisor see operational supplier costs |
| 2 | "Regular must not see markup" (v5 §22.1) | Final owner confirmation 2026-07-14 — Regular sees & edits markup in current-Quotation tiers (LEG-010, §7) |
| 3 | "Hotel alternates are never priced" (P0-1/D1 design; 2026-07-13 ledger OD-012 premise) | LEG-015/016 — full priced A/B/C configurations (§8) |
| 4 | "Finance is (always) read-only for cost lines" (2026-07-13 ledger OD-016 assumption) | LEG-023 + ROLE-003 — Finance manages cost lines while Costing is open, tree-scoped (§13) |
| 5 | Generic global `Admin / Master` wording anywhere | ROLE-001/002 — Admin global; Master office-tree (§4) |
| 6 | Old own-office-day programme model (2026-07-13 ledger OD-007) where it conflicts | CON-004/005/006/028 + ROLE-006 — shared-Constructor item/country/office model (§10) |
| 7 | "Global Child Policy scope unresolved" (v5 §20.2/§24.6) | CH-002 / v5 §25 — one org-wide Admin-only default (§12) |
| 8 | "Impact Review bypass scope unresolved" (v5 §20.3) | CH-028 / v5 §24.5 — Admin global / Master tree (§12) |
| 9 | Child-policy document wording "3–10 … rates on request" (current code default) | CH-040 — exact four-line default text with explicit percentages (§12) |
| 10 | Stale "unresolved" entries closed by the reconciliation (v5 §20.1 partial; §23.2-open; §23.4-open; old ledger OI-1/3/4/5/6/8/9) | §§4–14 above + §18; the surviving non-blocking residuals are enumerated in §19.1 (segment focus also noted in §5) |
| 11 | Permanent global role-aware navigation bar (AQA-003) | LEG-006 — Dashboard → section → sub-navigation (§6) |
| 12 | Hotel-derived tour duration (AQA-004) | §3 duration invariant |

## 17. Deferred register (stays deferred — do not implement or close silently)

- Release-deadline-based payment terms → **DEFERRED_V2** (LEG-005).
- Optional calculated child prices in the Sales Itinerary → **DEFERRED_V2** (CH-040).
- Supplier-assignment ↔ cost-line linkage/reconciliation → **DEFERRED_BETA** (AQA-031; §9).
- **NEW-01 Combo Tickets** — remains a SEPARATE implementation gap (engine+catalogue exist; live quotation path absent: loader → stable ID mapping → selection UI → snapshot → recalculation → tests → runtime). Not deferred, but never swallowed into unrelated work; separate scope/acceptance/evidence.
- **NEW-02 childPolicy de-demo** — now fully specified by §12 (CH-001…040); implement as part of the Child-Policy stack; the demo constants (`DEMO_INPUT.childPolicy`, engine `DEFAULT_CHILD`, `combos`/`childPolicy` stubs in `QuoteClient`) are implementation evidence to be replaced.

## 18. Inferred & external-review items (visibly separated — never silently upgraded)

- **INF-001 · ASSISTANT_INFERRED_WORKING** — Master-authorization mechanics for Regular/Supervisor cost edits (§4). Owner-accepted working model; may be overridden.
- **INF-002 · ASSISTANT_INFERRED_WORKING** — monetary P&L role matrix (Admin G / Master T / Finance T; Supervisor/Regular never, even as owner) (§4).
- **INF-003 · ASSISTANT_INFERRED_WORKING** — org-wide structural settings Admin-only unless defined as tree defaults (§4).
- **OPEN-001 · EXTERNAL_LEGAL_REVIEW** — country-specific tax/accounting requirements for Invoice/Credit-Note numbering, voiding and refund documentation (AZ/GE at minimum). Until reviewed: keep the partner-style numbering invariant; do not invent legal formats.

## 19. Implementation-review items (NOT business conflicts; do not invent)

### 19.1 Non-blocking residual checks

- Segment focus taxonomy — undecided; keep free text (LEG-001, §5).
- Transport-name practice: verify whether `itinerary_day.transport` currently receives company names, so Final suppression (LEG-025) is applied meaningfully.
- Client-safe menu field: verify `restaurant_menu.content` (never internal `name`) as the MENUS source (LEG-013).
- Regular field-by-field UI checklist: derive the exact hide-list per surface from ROLE-007…015 (§4).
- Ownership office-relation: confirm whether owner eligibility carries any office-tree constraint (§11 scope note).
- FIN-005 Master issuance-retention: confirm how the "issuance permission retained" flag is configured and by whom (§14).
- INF-001/002/003: optional one-line owner re-confirmations at implementation review (working models already accepted).

### 19.2 Status-mapping table (required before S12/S13)

The canonical business vocabulary and the current code use different status names. Implementation review must produce an explicit mapping table, without inventing business rules:

- **Quotation:** business `Draft / In progress / Sent / Under revision / Awaiting decision / Won (± handed over) / Lost / Cancelled / Archived` ↔ code `draft / sent / follow_up / revised / won / lost / expired`.
- **Booking/Reservation:** business `Pending / Confirmed / In operation / Completed / Closed / Cancelled / Archived` ↔ code `option / confirmed / in_operation / completed / archived / cancelled`; **`Closed` is NEW** — final status blocked by outstanding balance (FIN-028), distinct from operational `Completed` and from `Archived`.
- **Invoice:** business `Draft / Issued / Paid / Partially paid / Unpaid / Superseded / Voided / Partially credited / Fully credited` ↔ code `draft / sent / paid …` (current set is smaller; new states required).
- "Booking" (business term) = "Reservation" (code term) throughout.

## 20. AQA disposition & Preserve set (carried forward)

- **SUPERSEDED:** AQA-003 (global nav → LEG-006), AQA-004 (duration invariant).
- **VERIFIED_DONE — Preserve set (tests must stay green; targeted change only on new owner decision):** AQA-005 (end_date independence), AQA-011 (days = nights + 1), AQA-014 (duration in nights), AQA-019 (actual/expected pax truth — tiers never imply real pax), AQA-021 (cost-action feedback), AQA-023 (constructor raw reusable model), AQA-025 (card meta layout), AQA-027 (manual non-service notes), AQA-028 (Itineraries section + nav), AQA-029 base render (nights+1 / per-night hotel / [TBC] semantics), AQA-031 operational/financial separation. **Implementation caution:** code tests that PIN the old "alternates never priced" design (hotelOptions) and the old default child-policy doc text will need owner-decision-driven updates inside the LEG-015/016 and CH-040 slices — that is a sanctioned test change, not a regression.
- **All other AQA items** map into the canonical decisions above (full table: 2026-07-13 ledger §5 + reconciliation §C).

## 21. Implementation roadmap (updated; each slice lists its Decision IDs, updates this ledger before commit, and passes the §22 omission scan)

- **S1 — Partner geography & payment model: VERIFIED_DONE.** LEG-001/002/003/004 closed with source + local tests + staging schema/runtime + real 375px visual evidence + advisor closure. LEG-005 remains DEFERRED_V2. Final closure: 2026-07-19; evidence: `KARVEN_S1_FINAL_CLOSURE_REPORT_2026-07-19.md`.
- **S2 — Header/nav + restrained polish + small UX:** LEG-006/007/018/019/026. GREEN/AMBER.
- **S3 — Pax tiers:** LEG-008/009/010 (final markup rule) — ladder, partner level, reorder, roles. AMBER.
- **S4 — Programme content & auto-notes + Sales/Final separation:** LEG-011/012/013/014 (readiness selector first, see S7). AMBER.
- **S5 — Priced hotel configurations + Builder picker:** LEG-015/016 (RED — approved pricing change) + LEG-017.
- **S6 — Costing lock & monetary P&L:** LEG-020/021/022/023 + INF-001/002 (RED — money lock; includes stripping margin % everywhere and realigning 0055).
- **S7 — Final/Invoice readiness consumption:** LEG-024/025 (readiness selector; TBA/N-A; transport suppression; invoice warning). AMBER.
- **S8 — Rooming sync & Impact Review:** CH-024…028 (+ Impact-Review core shared with CON-024/030). RED-adjacent (recalculation triggers).
- **S9 — Child Policy stack:** CH-001…023, 029…040 (+ NEW-02 de-demo). RED (pricing + snapshots).
- **S10 — Shared Constructor collaboration:** CON-001…017 (library, mapping, Save/Save-As, concurrency, archive). RED (permissions/RLS).
- **S11 — Source-to-Quotation updates & Sales versioning:** CON-018…033 (+ issued-document subsystem prerequisite). RED (document source-of-truth).
- **S12 — Ownership & transfer:** OWN-001…017 (+ §19 status mapping). AMBER/RED (permissions).
- **S13 — Finance documents & money movement:** FIN-001…045 (+ legal-entity data model; OPEN-001 external input for numbering formats). RED.
- **S-N1 — Combo tickets live integration:** NEW-01 (separate). AMBER.
- Sequencing constraints: the readiness selector precedes S4-Final parts and S7; the issued-document subsystem precedes S11 versioning and CH-039; Impact-Review core precedes S8/S9/S11; status mapping (§19) precedes S12/S13 states.

## 22. Session protocol & omission scan

(1) Read this ledger fully. (2) Git preflight: `origin/p0-implementation` must equal `32dbecbf…` or STOP and reconcile. (3) One slice at a time; list Decision IDs; update this ledger BEFORE commit. (4) Omission scan before every PR: AQA-001…031, NEW-01/NEW-02, LEG/CON/OWN/CH/FIN/ROLE/INF/OPEN — every ID accounted; owner wording preserved; every deferment explicit; supersessions (§16) not resurrected. (5) Blind reviewer compares implementation against the ENTIRE ledger. (6) VERIFIED_DONE only with source + tests + runtime evidence.

**Exact allowed next action:** S1 is closed. The owner selects the next still-open roadmap slice under a separate conflict-reviewed LOCKED prompt. No further S1 schema/product work is authorized unless required by a newly discovered regression or a new explicit owner decision. Do not begin another slice in this documentation-closure task.

---

## SLICE-01A Implementation Status — Canonical Page-Shell Foundation (2026-07-14)

Branch `feat/slice-01a-canonical-page-shell` cut from the verified integration base `origin/p0-implementation @ 32dbecbf03f905d59e3e8815a6a9292bd61a24c9` (HEAD tree == origin tree == `4cfee5e5735c638e432a8b4c7e4d1985c6849`). Presentation-only; risk tier GREEN/AMBER. No schema / migration / RLS / pricing / calculation / role / workflow / route change.

### Decision-ID statuses set by this slice

- **LEG-006 (canonical page shell / nav pattern) -> IMPLEMENTING.** Shared reusable `PageHeader` (`karven-app/src/components/nav/PageHeader.tsx`) + pure breadcrumb model (`karven-app/src/lib/nav/pageHeader.ts`), adopted on the 5 representative pages below. Left breadcrumb = Dashboard deterministic link -> ancestor links -> current page as inert `aria-current` text; right action slot; optional section-nav slot; graceful truncation; responsive (title retained, ancestors degrade, actions wrap). NO permanent global nav bar. Full cross-page rollout is deferred to **SLICE-01B**.
- **LEG-026 (approved page-header pattern) -> IMPLEMENTING.** Same component; typed API `{ title, breadcrumbs, actions, sectionNav, description }`; current item never a fake link; Dashboard always links to `/dashboard`.
- **LEG-007 (restrained visual polish) -> IMPLEMENTING.** Minimal `kv-*` tokens in `globals.css` (brand + five status tone pairs, all consumed) and two small primitives `Button` + `Badge` (`karven-app/src/components/ui/primitives.tsx`). No new palette, no heavy gradients/shadows/toy icons, no wholesale replacement; existing `components/ui.ts` (`inp`) untouched.
- **LEG-018 (source Quotation opens a new tab) -> VERIFIED_DONE.** `ReservationHeader.tsx` source-quote link now `target="_blank" rel="noopener noreferrer"` with an accessible `sr-only` "(opens in a new tab)"; href unchanged; current reservation tab preserved. Source + unit tests (5) + build + authenticated runtime all pass — owner-verified 2026-07-14: on reservation `R-260709-8FD8`, activating "open quotation" opened a NEW browser tab at the correct `/quotations/<id>/sales-itinerary` URL while the reservation stayed open in its tab; `rel="noopener noreferrer"` prevents any opener/security exposure.
- **LEG-019 (Transport catalogue local cleanup) -> VERIFIED_DONE.** `TransportClient.tsx` **Vehicles tab only**: `Active`/`Inactive`, `Activate`/`Deactivate`, no `Passive`, no user-facing `off`, `—` for missing numerics, right-aligned `Max cap.`, controlled horizontal overflow (`overflow-x-auto` + `min-w`) on narrow screens; all actions/behaviour preserved; internal `active` boolean unchanged. Companies/Routes tabs intentionally untouched. Source + unit tests (9) + build + authenticated runtime all pass — owner-verified 2026-07-14. A minor column-spacing polish (Max cap. / Suggested pax / Notes abutted) was found during runtime QA and fixed in a separate follow-up commit `1719054`; re-verified green.

### Adopted representative pages (5)

Dashboard, Reservations list, Reservation detail, Quotations, Transport catalogue. Every existing action link, sub-nav (`ItinerariesNav` preserved as the Quotations section-nav), table, KPI, panel and modal is retained — only the ad-hoc header/identity strip was replaced by `<PageHeader>`.

### Evidence

Full suite 91 files / 1344 tests passing — including AQA-028 (`itinerariesIntegration` 30 + `ItinerariesNav` 31) and CORE-3A supplier-assignment integration (10), all preserved — plus 34 new SLICE-01A tests. `next build` clean (TypeScript 0 errors, 34 routes). `eslint` 0 errors. Production server boots against staging: `/login` 200, protected routes 307 (route behaviour + auth-gate unchanged, no 500s). Shipped CSS chunk contains `kv-brand`, `kv-ok-soft`, `kv-neutral-soft`, `overflow-x-auto`, `sr-only`. Four independent review lanes (scope/arch, regression/preserve-set, a11y/responsive, visual/diff-scope): all PASS, zero violations.

### Owner visual approval (2026-07-14) — APPROVED

Authenticated runtime verification completed under the owner's login. Routes exercised: `/login` (200), `/dashboard`, `/reservations`, `/reservations/<id>` (incl. `R-260709-8FD8` which carries a source quotation, and `AUDIT-VISUAL-001`), `/quotations`, `/transport`; no console errors. Desktop views of all 5 pages verified; the owner independently verified the 375px mobile view (browser window-resize was clamped in the session, so the owner confirmed 375px directly). LEG-018 new-tab behaviour confirmed; LEG-019 Vehicles-tab wording/spacing confirmed; one minor column-spacing polish found and fixed (commit `1719054`). **The owner approved the visual result on 2026-07-14.** LEG-006/007/026 full cross-page rollout continues as **SLICE-01B** (not started in this task).

### Session-protocol omission scan (per section 22)

No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**`, reservation/assignment/cost/partner business logic, `.env*`). No schema / RLS / pricing / role / workflow / route change. No test deleted or weakened (4 test files added). Exactly the 14 manifest files changed (7 modified + 7 new). Protected QA artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched. The SLICE-01A code commit (`4b7ab98`) contained implementation files only; the runtime column-spacing fix is commit `1719054`. This ledger and the slice implementation report are committed as tracked evidence in the runtime-verification finalization commit (`docs`). Secret scan run before each commit.


---

## SLICE-01B1 Implementation Status — Page-Shell Rollout (catalogues) (2026-07-14)

Branch `feat/slice-01b-page-shell-rollout` from `82a5a8e`; implementation commit `23bd3e1`. Presentation-only; no schema / migration / RLS / pricing / calculation / role / workflow / route change.

### Rollout status (this slice)

- **LEG-006 / LEG-026 (canonical page shell + header pattern) -> IMPLEMENTING (partial rollout).** The shared `PageHeader` is now adopted on 6 more pages (the reference catalogues): Partners, Restaurants, Guides, Landmarks, Optionals, Extra services — total adoption 11 pages (5 from SLICE-01A + 6 here). Each: breadcrumb Dashboard -> section, title, description, and the existing conditional "+ New …" action preserved (exact `canEdit`/view-state conditions + onClick). NOT VERIFIED_DONE: full cross-page rollout is incomplete (deferred set below).
- **LEG-007 (restrained visual polish) -> IMPLEMENTING.** No new tokens/primitives needed; the catalogues reuse the SLICE-01A shell verbatim.
- **LEG-018 / LEG-019 -> VERIFIED_DONE (preserved, not regressed).** Not touched by this slice.

### Deferred to SLICE-01B2 (documented, not done)

Management/server pages (Offices, Users, Settings, Reports, Pricing), Hotels (`HotelsClient`/`HotelsManager` — needs page-vs-manager inspection), Partner detail (`partners/[id]`), the itinerary-module pages (Library, Templates, `templates/[id]` — the ItinerariesNav/AQA-028 pattern), and the full-screen builders (Constructor, Quote, `quote/multi`). Split under the §2 size gate + three materially different shell patterns.

### Excluded surfaces (outside the authenticated app shell)

Login/auth (`/login`); `/` root redirect; QA harness (`/qa/itinerary-collab`); printable/client-render documents (`reservations/[id]/{final-itinerary,guide-sheet,rooming-list,voucher}`, `quotations/[id]/sales-itinerary`); the printable Invoice (`invoices/[id]`). Documents / non-shell surfaces — the standard authenticated header is intentionally not forced onto them (§4).

### Evidence

Full suite 92 files / 1370 tests passing (AQA-028 + AQA-025 areas preserved) — +26 new source-pin tests (`pageShellRolloutB1.test.ts`). `eslint` 0 errors (0 new warnings; net −1, Partners' logo `<img>` warning removed). `next build` clean (TypeScript 0 errors). Authenticated runtime (owner login): all 6 catalogue routes load, no console errors; Partners + Guides rendered correctly (breadcrumb / title / description / action). Five independent review lanes (coverage, nav/workflow, a11y/responsive, regression/Preserve-set, diff scope): all PASS. **Owner approved the SLICE-01B1 visual result on 2026-07-14.** 375px: same session tooling limitation (window-resize clamped) — identical PageHeader already 375px-approved in SLICE-01A.

### Session-protocol omission scan (per section 22)

No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**`, reservation/assignment/cost/partner business logic, `.env*`). No schema / RLS / pricing / role / workflow / route change. No test deleted or weakened (1 test file added). Exactly 7 files changed (6 catalogue clients + 1 test) in commit `23bd3e1`. Protected QA artifacts untouched. This ledger + the SLICE-01B report are committed as tracked evidence in a separate `docs` finalization commit.


## SLICE-01B2A Implementation Status — Page-Shell Rollout (first B2 batch) (2026-07-14)

Branch `feat/slice-01b2-page-shell-rollout` from `f16da8b`; implementation commit `cb6d96a`. Presentation-only; no schema / migration / RLS / pricing / calculation / financial-visibility / role / workflow / document-content / route change.

### Rollout status (this slice)

- **LEG-006 / LEG-026 (canonical page shell + header pattern) -> IMPLEMENTING (partial rollout).** The shared `PageHeader` is now adopted on 5 more pages — total adoption **16 pages** (5 SLICE-01A + 6 SLICE-01B1 + 5 here): Offices, Users, Settings, Pricing, and the Partner detail (`partners/[id]`). Patterns: Offices/Users/Settings/Pricing = `Dashboard -> section` (current crumb inert); Partner detail = `Dashboard -> Partners -> {partner name}` (`{name}` inert, mono `{code}` retained in the title). Existing header actions moved into the action slot with exact render/permission conditions preserved — Offices `+ New office` (`isAdmin && !current && !creating`), Pricing `Reset to demo` (`setInput(structuredClone(DEMO_INPUT))`); Users/Settings/Partner-detail are action-less. NOT VERIFIED_DONE: full cross-page rollout is incomplete (deferred set below).
- **LEG-007 (restrained visual polish) -> IMPLEMENTING.** No new tokens/primitives; the 5 surfaces reuse the SLICE-01A shell verbatim (logo + ad-hoc `<- back` strip removed; breadcrumb replaces the back-link).
- **LEG-018 / LEG-019 -> VERIFIED_DONE (preserved, not regressed).** Not touched by this slice; the 11 already-migrated pages (incl. the AQA-028 ItinerariesNav clients) untouched — full suite green.

### Classification of the deferred B2 surfaces (inspected read-only; migration deferred)

- **Hotels shell owner = `HotelsManager.tsx`.** `hotels/page.tsx` renders `HotelsManager` (title "Suppliers · Hotels"); `HotelsManager` embeds `HotelsClient` (title "Hotels & Rates") as its "resolver" tab, so `HotelsClient` currently carries a second in-page header. B2B must place one PageHeader on `HotelsManager` and demote `HotelsClient`'s embedded header ("never two PageHeaders per page").
- **Builders (Constructor, Quote, Multi-Quote) — preliminary MIGRATE-able; no builder-specific exception anticipated.** All three use the standard `min-h-screen bg-slate-50 p-6` container + an application-level header strip, with NO sticky / full-viewport / builder chrome. The §4 builder exception (and its blocking question about closing LEG-006/026) therefore does NOT arise for this partial; final MIGRATE classification + runtime proof deferred to B2B (Constructor/Quote carry ItinerariesNav -> MIGRATE_WITH_SECTION_NAV; Multi-Quote has none).

### Deferred to SLICE-01B2B (documented, not done)

Reports (`reports/page.tsx`, server page — needs server-safe JSX actions), Hotels (`HotelsManager` shell + embedded `HotelsClient`), the itinerary-module P2 pages (`library/LibraryClient.tsx`, `templates/TemplatesClient.tsx`, `templates/[id]/page.tsx` — AQA-028 ItinerariesNav via `sectionNav`; `templates/[id]` is a server page), and the P3 builders (`constructor/ConstructorClient.tsx`, `quote/QuoteClient.tsx`, `quote/multi/MultiQuoteClient.tsx`). **8 surfaces.** Split under the §2 size gate — "the builder work proves materially distinct".

### Excluded surfaces (outside the authenticated app shell)

Unchanged from SLICE-01B1: Login/auth (`/login`); `/` root redirect; QA harness (`/qa/itinerary-collab` + nested); printable/client-render documents (`reservations/[id]/{final-itinerary,guide-sheet,rooming-list,voucher}`, `quotations/[id]/sales-itinerary`); the printable Invoice (`invoices/[id]`).

### Evidence

Full suite **93 files / 1403 tests passing** (baseline 1370 not weakened; +33 new source-pin assertions in `pageShellRolloutB2A.test.ts`, incl. regex-anchored action-slot preservation + exact title pins). `eslint` **0 errors** (30 pre-existing warnings; the 4 removed header logos net-reduced `<img>` warnings). `next build` clean (**TypeScript 0 errors**). Six independent review lanes (coverage; nav/workflow; a11y/responsive; AQA/regression + LEG-018/019 preserve; server/client boundaries; builder/scope): 5 PASS; the coverage lane's one point — anchor the action assertions inside `actions={…}` because the label/handler strings pre-exist in the old source — was addressed by strengthening the tests before commit. Authenticated runtime (owner login `admin@a.test`, fresh `:3000` dev server): Offices (admin `+ New office` visible), Users, Settings (single page header; sub-managers intact), Partner detail (`Dashboard -> Partners -> WINGON`; long-name check = graceful breadcrumb ellipsis + two-line title wrap, exercised via client-state only with nothing saved), Pricing (`Reset to demo`) — correct breadcrumb / title / action, single header, no horizontal overflow, no console errors. **Owner approved the SLICE-01B2A visual result on 2026-07-14** (desktop + 375px via DevTools device mode for Offices and Partner detail; window-resize clamped as in prior slices).

### Session-protocol omission scan (per section 22)

No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**`, `lib/reservation/**` business/calc, assignment/cost/payment/partner actions, role/capability logic, RLS/policy, `.env*`). No schema / migration / RLS / pricing / calculation / financial-visibility / role / workflow / document-content / route change. No test deleted or weakened (1 test file added; existing AQA-028 / AQA-025 + LEG-018/019 suites preserved and green). No already-migrated page altered; no P2 / P3 / Hotels / Reports surface edited (those were inspected read-only for classification only). Exactly **6 product/test files** changed in commit `cb6d96a`. Protected QA artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched. LEG-006 / LEG-007 / LEG-026 remain **IMPLEMENTING** (owner-directed; B2B surfaces outstanding); LEG-018 / LEG-019 remain **VERIFIED_DONE**. This ledger + the SLICE-01B2 report are committed as tracked evidence in a separate `docs` finalization commit.


## SLICE-01B2B Implementation Status — Page-Shell Rollout (PARTIAL, non-builder) (2026-07-14)

Branch `feat/slice-01b2b-page-shell-rollout` from `5fb77da`; implementation commit `ed8671f`. Presentation-only; no schema / migration / RLS / pricing / calculation / financial-visibility / role / workflow / document-content / route change. **Scope correction (owner decision):** the three full-screen builders (Constructor, Quote, Multi-Quote) are OUT OF SCOPE — restored to HEAD (`git restore --source=HEAD`, verified empty diff) and deferred to a separate final builder slice (not to be started without a new prompt).

### Rollout status (this slice)

- **LEG-006 / LEG-026 (canonical page shell + header pattern) -> IMPLEMENTING (partial).** PageHeader adopted on 5 more (non-builder) surfaces — total adoption **21 pages** (5 SLICE-01A + 6 SLICE-01B1 + 5 SLICE-01B2A + 5 here): Reports (server), Hotels (HotelsManager shell owner + HotelsClient embedded-panel demotion), Library, Templates, Template detail (server). Breadcrumbs: Reports = `Dashboard → Reports`; Hotels = `Dashboard → Hotels`; Library/Templates = `Dashboard → Itineraries → {module}` (inert "Itineraries" crumb + ItinerariesNav via `sectionNav`); Template detail = `Dashboard → Itineraries → Templates → {name}`. NOT VERIFIED_DONE: 3 builders + authenticated runtime still outstanding.
- **LEG-007 (restrained visual polish) -> IMPLEMENTING.** No new tokens/primitives; reuse of the SLICE-01A shell.
- **LEG-018 / LEG-019 -> VERIFIED_DONE (preserved, not regressed).** Not touched by this slice.

### Hotels single-header + AQA-028

- **Hotels shell owner = `HotelsManager.tsx`** (one PageHeader, `Dashboard → Hotels`, `+ New hotel` gate kept). `HotelsClient.tsx` (the `top === "resolver"` embedded panel) demoted: page `<main>` + logo + `<h1>Hotels & Rates</h1>` + `← Dashboard` removed → verified 0 PageHeader / 0 `<main>` / 0 `<h1>` / 0 logo → exactly one header on `/hotels`.
- **AQA-028 preserved:** only library + templates migrated (ItinerariesNav → `sectionNav={<ItinerariesNav />}`, exactly one, self-closing; `href="/dashboard"` literal retained; import kept). quotations (01A) + constructor + quote (reverted to HEAD) untouched. Integration test `itinerariesIntegration.test.ts` (30) GREEN.

### Deferred to the final builder slice (documented, not done)

`constructor/ConstructorClient.tsx`, `quote/QuoteClient.tsx`, `quote/multi/MultiQuoteClient.tsx` — 3 full-screen builders. Restored to HEAD. Includes the §300 Constructor build-mode builder-exception decision + runtime proof. Do NOT start without a new prompt.

### Evidence

Full suite **94 files / 1418 tests passing** (baseline 1403 not weakened; +15 in `pageShellRolloutB2B.test.ts`). `eslint` **0 errors** (25 pre-existing warnings). `next build` clean (**TypeScript 0 errors**). `git diff --cached --check` clean; secret scan on staged diff = no matches. Unauthenticated runtime: all 5 in-scope routes resolve `307` (redirect to login), no 500. Six independent review lanes re-run on the actual 6-file diff: D/E/F PASS; A (coverage) CONCERN→resolved (non-builder set complete per the prompt's 8-surface list); B (nav) CONCERN→resolved (HotelsManager Dashboard crumb IS linked `href="/dashboard"`, back-nav preserved); C (a11y) CONCERN→runtime-confirm (no blocking defect; Library open-tour `<h1>` is an early return, mutually exclusive with the list PageHeader). **Authenticated desktop runtime verification COMPLETED 2026-07-15** under the owner's login (`admin@a.test`): all five surfaces correct (breadcrumbs / titles / actions / single page-level h1), console clean, no horizontal overflow — **Hotels single-header confirmed on BOTH the Manage and Rate-resolver tabs** (HotelsClient demotion: no second logo/header/h1; resolver content sits under the one canonical shell). **375px owner-verified** via DevTools device mode (Reports — six actions wrap, no overflow; Hotels — usable, no duplicate header; Template-detail — 4-level breadcrumb wraps acceptably). **The owner APPROVED the visual result of all five non-builder surfaces on 2026-07-15.** Recorded in the follow-up docs commit `docs: add slice 01b2b authenticated runtime verification` (implementation `ed8671f` + earlier docs `f9c84ed` preserved unchanged). LEG-006/026/007 remain IMPLEMENTING solely because the 3 builders are still deferred to a separate slice.

### Session-protocol omission scan (per section 22)

No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**`, `lib/reservation/**` business/calc, assignment/cost/payment/partner actions, role/capability logic, RLS/policy, `.env*`). No schema / migration / RLS / pricing / calculation / financial-visibility / role / workflow / document-content / route change. No test deleted or weakened (1 test file added; AQA-028 / AQA-025 + LEG-018/019 suites preserved and green). No already-migrated page altered. **The 3 builder files remain at HEAD (empty diff) — no builder change shipped.** Exactly 6 product/test files changed in commit `ed8671f`. Protected QA artifacts untouched. LEG-006 / LEG-007 / LEG-026 remain **IMPLEMENTING**; LEG-018 / LEG-019 remain **VERIFIED_DONE**. This ledger + the SLICE-01B2B report are committed as tracked evidence in a separate `docs` commit.


---

## SLICE-01B2C Implementation Status — Final Builder Shell Alignment (2026-07-15)

Branch `feat/slice-01b2c-builder-shell-alignment` from `7179d5b`; implementation commit `9dc5fa3`. Presentation-only; no schema / migration / RLS / pricing / calculation / financial-visibility / role / workflow / document-content / route change. This is the FINAL shell slice — it aligns the three full-screen builders and closes the S2 canonical page-shell rollout.

### Decision-ID statuses set by this slice

- **LEG-006 (canonical page shell / nav pattern) -> VERIFIED_DONE.** The last three builder surfaces adopt the canonical `PageHeader` for their application-level strip: Constructor **list mode** (`Dashboard → Itineraries → Constructor`), Quote (`Dashboard → Itineraries → Quotation Builder`), Multi-Quote (`Dashboard → Multi-country Quote`). With these, no normal authenticated app-shell surface remains on an ad-hoc header — total canonical adoption = **24 app-shell surfaces** across S2 (21 prior + Constructor list + Quote + Multi-Quote). Left breadcrumb (Dashboard deterministic link → ancestors → inert current crumb), right action slot, section-nav slot; graceful truncation; responsive. NO permanent global nav bar.
- **LEG-026 (approved page-header pattern) -> VERIFIED_DONE.** Same shared component + typed API `{ title, breadcrumbs, actions, sectionNav, description }`; current item never a fake link; Dashboard always links to `/dashboard`. No new pattern introduced for the builders.
- **LEG-007 (restrained visual polish) -> VERIFIED_DONE.** No new tokens/primitives; the builders reuse the SLICE-01A shell verbatim (logo + ad-hoc back-link strip removed on the migrated strips; breadcrumb replaces the back-link). No redesign, no new IA, no workflow change for aesthetics.
- **LEG-018 / LEG-019 -> VERIFIED_DONE (preserved, not regressed).** Not touched by this slice.

### Constructor build-mode exception (owner-approved, documented)

Constructor has two modes: **list/draft-selection** (normal app shell → migrated to PageHeader) and **active build/workspace** (builder-specific). Per the owner's explicit written approval (2026-07-15), the build/workspace mode is kept fully builder-specific — NO PageHeader, NO ItinerariesNav. Its toolbar (`← Drafts`, editable plan name, nights, halal, countries, unsaved indicator, `Use in quotation →`, `Save draft`, `Delete`), day tabs, library sidebar, and the entire working area are byte-identical to base (`if (!plan)` binary mode discriminator; only the `!plan` list branch changed). The owner ruled this counts as a correct canonical-shell implementation, not an incomplete migration. Build mode has no page-level h1 by design — this is the documented single-h1 exception for that mode.

### AQA-028 preserved

Constructor (list) + Quote keep the `ItinerariesNav` import, exactly one self-closing `<ItinerariesNav />` (via `sectionNav`), the literal `href="/dashboard"` in source, and no inline `aria-label` / `aria-current`. Multi-Quote has no ItinerariesNav (none invented). The already-migrated ItinerariesNav clients (quotations 01A, library/templates 01B2B) are untouched. Integration test `itinerariesIntegration.test.ts` (30) GREEN.

### Evidence

Full suite **95 files / 1425 tests passing** (baseline 1418 not weakened; +7 in `pageShellRolloutB2C.test.ts`). `eslint` **0 errors** (23 pre-existing warnings). `next build` clean (**TypeScript 0 errors**, "Compiled successfully"). `git diff --cached --check` clean; secret scan on the staged diff = no matches; `git diff -- karven-app/src/lib` empty (no pricing/calculation/lib change). Six independent review lanes on the final 3-file diff: B/C/D/E/F PASS; A (builder-mode coverage) CONCERN → resolved (Constructor `if (!plan)` binary discriminator classifies both modes; Quote/Multi are single-mode single-return; owner exception documented verbatim). **Authenticated desktop runtime verification COMPLETED 2026-07-15** under the owner's login (`admin@a.test`). The dev server surfaced two dev-only environment artifacts unrelated to this change — a Next.js DevTools "Segment Explorer" crash (`Cannot read properties of undefined (reading 'page.tsx')`, entirely inside `next-devtools`; Next.js issue #81722) and a browser-extension hydration warning (`fdprocessedid` on a `<select>`) — both ABSENT from production. Verification was therefore performed against a **production build** (`next build` + `next start` on `:3000`, same origin, owner session preserved): all four surfaces render correctly with **zero console errors** — Constructor list (breadcrumb / single h1 / ItinerariesNav / `← Dashboard` / New-Draft form + 3 drafts), Constructor build (full builder toolbar incl. `← Drafts` / `Use in quotation →` / `Save draft` / `Delete`, day tabs, library — no PageHeader/breadcrumb/ItinerariesNav), Quote (breadcrumb / single h1 / 5 action links / ItinerariesNav / relocated "no warnings" status block), Multi-Quote (breadcrumb / single h1 / sale-currency selector + Single-quote link / no ItinerariesNav). No duplicate header, no horizontal overflow, no workspace degradation on any surface. **375px owner-verified** via DevTools device mode for the four distinct patterns. **The owner APPROVED the visual result of all builder surfaces on 2026-07-15.** With this slice, LEG-006 / LEG-007 / LEG-026 are VERIFIED_DONE and **S2 (Header/nav + restrained polish + small UX) is fully complete**.

### Session-protocol omission scan (per section 22)

No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**`, `lib/reservation/**` business/calc, assignment/cost/payment/partner actions, role/capability logic, RLS/policy, `.env*`). No schema / migration / RLS / pricing / calculation / financial-visibility / role / workflow / document-content / route change (`git diff -- karven-app/src/lib` empty). No test deleted or weakened (1 test file added, +7 tests; AQA-028 / AQA-025 + LEG-018/019 suites preserved and green). No already-migrated page altered. The Constructor build/workspace mode is byte-identical to base (owner-approved builder-specific exception). Exactly **4 product/test files** changed in commit `9dc5fa3` (3 builder clients + 1 test). Protected QA artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched. LEG-006 / LEG-007 / LEG-026 -> **VERIFIED_DONE**; LEG-018 / LEG-019 remain **VERIFIED_DONE**. Omission scan: all S2 Decision IDs (LEG-006 / 007 / 018 / 019 / 026) accounted; no deferment remains; no superseded item (§16) resurrected. This ledger + the SLICE-01B2C report are committed as tracked evidence in a separate `docs` commit.


---

## SLICE-02 Implementation Status — Profit Display Cleanup & Provisional State Wording (2026-07-15)

Branch `feat/slice-02-profit-display-cleanup` from `d67938b`; implementation commit `f1fed9d`. Presentation-only; no schema / migration / RLS / pricing-formula / calculation / rounding / currency / financial-visibility / role / workflow / document-content / route change. This is the display-only (S6a) part of the S6 Costing/P&L work — it strips all profit/margin percentage presentation and introduces truthful provisional-state wording. The Costing lock and the `Final profit` state remain deferred to S6b/c.

### Decision-ID statuses set by this slice

- **LEG-020 (no margin/profit percentages anywhere; P&L is money only) -> VERIFIED_DONE.** Every user-facing profit/margin **percentage** display and export was removed: the Reservation P&L card Margin stat; the Reports Margin column in all four tables (P&L-by-office, by-month, by-partner, management) + the Total footer; the Margin column in every P&L CSV export (all-rows / filtered / by-office / by-month / by-partner); and the tier-table Margin column in the Pricing Engine and the Quotation Builder. The `marginPct` presentation field was dropped from the `PL` view-model (`reservationPL`) and the `margin` field from the reports `ExportRow` / `GroupSummary` / `ByOfficeExportRow` types after a full usage check (no non-display consumer). **Markup %** stays an intact internal pricing input everywhere (pricing, quote, multi-quote, settings). The engine `marginPct()` function is kept (internal, still imported by the quote to build the persisted snapshot). Monetary Revenue / Supplier cost / Commission / Profit / Net / Sell / Triple-net / AR / AP are unchanged. Unrelated percentages (partner/restaurant commission %, optional guide/TL %, child discounts, quotations Win-rate %) and the monetary optionals "Margin pp" (`usd(pl.net)`) are preserved.
- **LEG-021 (profit-state wording) -> IMPLEMENTING.** The S6a wording is implemented on the Reservation P&L card, keyed off the **actual count of active supplier cost lines** (`activeLines.length`, deliberately NOT `pl.cost === 0`, so a genuine zero-amount cost line is not mistaken for "no costs"): no active supplier cost lines -> **`Profit not calculated`** (no false monetary value, even when revenue is non-zero); active cost lines exist -> **`Provisional profit`** + the existing USD amount. **`Final profit` is never shown.** LEG-021 stays IMPLEMENTING because the complete Costing-complete/reopen model (which backs a real `Final profit`) is deferred to **S6b/c**. S6 is NOT complete.

### Percentage inventory & classification (full usage check)

Single profit-% field in the app = `marginPct`. Removed from display/export/view-model (Reservation card, Reports x4 tables + footer, 5 CSV exports, Pricing, Quote; PL / ExportRow / GroupSummary / ByOffice types). Kept: engine `marginPct()` pure function + its unit tests (forbidden pricing-engine area, untouched); quote `results[].margin` persisted in the saved snapshot (persistence unchanged). Markup % inputs kept. Unrelated % (commission / guide / TL / child-discount / win-rate) kept. Optionals monetary "Margin pp" kept.

### Evidence

Full suite **96 files / 1430 tests passing** (baseline 1425 not weakened; +6 net new source-pins in `profitDisplayCleanupS02.test.ts`, -1 removed group-margin test). `eslint` **0 errors** (23 pre-existing warnings). `next build` clean (**TypeScript 0 errors**, "Compiled successfully"). `git diff --cached --check` clean; secret scan on the staged diff = no matches. Forbidden-area diff EMPTY (`lib/pricing/engine.ts`, `lib/finance`, `lib/auth`, `lib/quote`, `supabase/**` untouched). Six independent review lanes on the final 11-file diff: A coverage, B calculation-immutability, C markup-preservation, D role/confidentiality, E reports/export-completeness, F wording/runtime-truthfulness — **all PASS**. **Authenticated desktop runtime on a production build** (`next build` + `next start` on `:3000`, owner login `admin@a.test`): Reports shows no Margin column in any table with monetary figures intact; Pricing Engine and Quote show no Margin column with Markup % preserved; the Reservation P&L card on a no-cost booking (`R-260709-8FD8`, revenue USD 18,441.20, **0 cost lines**) truthfully shows **`Profit not calculated`** (not a false $18k profit) with no Margin stat and no console errors; the `Provisional profit` cost-present path was CONFIRMED at authenticated runtime in the 2026-07-15 follow-up: reservation `AUDIT-VISUAL-001` (`aa000000-0000-4000-8000-000000000001`, Confirmed) with **6 active supplier cost lines** (TOTAL COST USD 4,352.93) shows **`Provisional profit` = USD 7,597.66** (= revenue 11,600.00 - cost 4,352.93 + commission 350.59), no Margin/`Margin %` stat, no `Final profit`, no console errors; the no-cost path was re-confirmed on `R-260709-8FD8` (0 lines -> `Profit not calculated`). **375px:** live owner check **waived** (owner could not perform it; authorized finalization on runtime + review evidence) — recorded accurately: mobile-layout risk is reduced (columns removed; responsive grid `grid-cols-2` / `overflow-x-auto` unchanged), with no claim of mathematical impossibility.

### Session-protocol omission scan (per section 22)

No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**` engine formulas, `lib/quote/**` calc, `lib/reservation/**` calc, RLS/policy, role/capability logic, `.env*`). No schema / migration / RLS / pricing-formula / rounding / currency / financial-visibility / role / workflow / document-content / route change. No client-facing invoice or itinerary document changed. No test deleted or weakened to fit the implementation (margin-output pins were updated to the new no-Margin layout; +6 net new source-pins; AQA / LEG-018/019 / role-visibility suites preserved and green). Exactly **11 product/test files** changed in commit `f1fed9d`. Protected QA artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched. LEG-020 -> **VERIFIED_DONE**; LEG-021 -> **IMPLEMENTING** (S6a wording done; `Final profit` + Costing-complete/reopen deferred to S6b/c). No P&L visibility widened; existing `canP` gating unchanged. S6 is NOT marked complete. This ledger + the SLICE-02 report are committed as tracked evidence in a separate `docs` commit.


## SLICE-03 Implementation Status - S7a Pure Document Readiness Selector Foundation (2026-07-15)

Branch `feat/slice-03-document-readiness-selector` from `82d549a`; implementation commit `2aeca10`. RISK TIER GREEN - pure deterministic library foundation. No schema / migration / RLS / server-action / loader / UI / document-renderer / role / pricing / calculation / workflow / route change. This is the S7a foundation: ONE shared pure selector that later S4/S7 consumer slices will use for Final-Itinerary TBA/N-A composition, Invoice soft warnings, programme composition and reservation readiness badges. No consumer is wired in this slice.

- **LEG-024 (Invoice issuable anytime; unconfirmed suppliers -> WARNING, never a hard block) -> IMPLEMENTING.** The selector encodes the soft-warning model: `invoiceHardBlocked` is a `false` literal, `canIssueInvoice` a `true` literal, and incomplete supplier categories surface as machine-readable `SUPPLIER_CATEGORY_UNRESOLVED` issues (rooming as a separate `ROOMING_NOT_RECEIVED` issue) - never a block. NOT VERIFIED_DONE: no Invoice UI/document consumes it yet.
- **LEG-025 (Final Itinerary never globally hard-blocked; hotel/restaurant/guide confirmed-else-TBA; transport company name never in Final; N/A != TBA) -> IMPLEMENTING.** Per-category `finalDisposition`: hotel/guide/restaurant = `na` when the category is N/A, `confirmed` when ready with confirmed active assignments, else `tba`; transport = ALWAYS `internal_only` and NO supplier/company name is ever produced (the selector carries no supplier names at all). `finalItineraryHardBlocked` is a `false` literal, `canGenerateFinalItinerary` a `true` literal. NOT VERIFIED_DONE: no Final renderer consumes it yet.

### What was implemented (foundation only)

Two files (363 insertions): `karven-app/src/lib/reservation/documentReadiness.ts` (121) + `documentReadiness.test.ts` (242). The selector `computeDocumentReadiness(input)` projects the B1 supplier-assignment domain plus one external `roomingReceived` boolean into: ordered per-category readiness (hotel, transport, guide, restaurant) with ready / isNA / activeCount / confirmedActiveCount / unresolvedActiveCount / finalDisposition; aggregate `supplierReady`; `roomingReceived`; `readyForFinalItinerary` = `readyForInvoice` = `supplierReady && roomingReceived`; const non-blocking capability flags; and a deterministic `issues` list. It REUSES the B1 readiness authority - `isReservationSupplierReady`, `isSupplierCategoryReady`, `activeAssignmentsForCategory` from `./supplierAssignment` - and does NOT duplicate or alter those rules (`supplierAssignment.ts` unchanged; `git diff` shows only the 2 new files). Pure: the only import is the sibling pure module; no I/O, no wall-clock/random, no input mutation (filter/map only).

### Gates (independently re-run from the 82d549a base)

Full suite **97 files / 1452 tests passing** (baseline 1430 not weakened; +22 new invariant + integration tests in `documentReadiness.test.ts` pinning all 20 required invariants). `eslint` **0 errors** (23 pre-existing warnings; 0 in the 2 new files). `next build` clean (**Compiled successfully; TypeScript 0 errors**). `git diff --cached --check` clean; secret scan on the staged diff = no matches. No authenticated browser runtime is required (pure library, no UI/route/document behavior change) - the production build was still run.

### Six independent review lanes (on the final 2-file diff + test evidence)

A Domain-rule reuse **PASS** (B1 helpers reused, not duplicated/altered); B LEG-024/025 semantics **PASS** (soft-warning / no-hard-block, TBA/N-A distinction, transport suppression correctly encoded); C Purity & type design **PASS** (deterministic, no I/O, no mutation, no React/Supabase coupling, readonly consumer-safe API with literal non-blocking flags); D Edge-case completeness **PASS** (missing row, N/A, cancelled, multiple, zero-active, rooming states all covered); E Scope & regression **PASS** (no UI/document/loader/schema/RLS/role/pricing/workflow file changed; full suite green); F Future-consumer suitability **PASS** (S4/S7 can consume without reimplementing readiness or exposing transport names).

### Session-protocol omission scan (per section 22)

No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**` calc, RLS/policy, role/capability logic, server actions, loaders, `.env*`). No schema / migration / RLS / server-action / loader / UI / document-renderer / role / pricing / calculation / workflow / route change. `supplierAssignment.ts` (the B1 authority) is unchanged - readiness reused, not duplicated. No test deleted or weakened (1 test file added, +22 tests; supplier-assignment / reservation / Final / Invoice suites preserved and green). Exactly **2 product/test files** changed in commit `2aeca10`. The selector is NOT wired into any consumer (Reservation UI, Final Itinerary, Invoice, Sales Itinerary, programme renderer, exports, server actions) - application runtime behavior is unchanged. Protected QA artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched. LEG-024 / LEG-025 remain **IMPLEMENTING** (foundation implemented + test/build-verified; consumer/runtime evidence deferred). **S7 is NOT marked complete.** Deferred to later S4/S7 consumer slices: wiring the selector into the Final Itinerary renderer (TBA/N-A/transport-suppression), the Invoice soft-warning surface, programme composition, and reservation readiness badges; those slices carry the UI/document/runtime evidence that can move LEG-024/025 to VERIFIED_DONE. This ledger + the SLICE-03 report are committed as tracked evidence in a separate `docs` commit.


## SLICE-03 CORRECTION - Duplicate-Row Invariant 21 (2026-07-15)

Corrective follow-up to the SLICE-03 / S7a foundation. Append-only: the initial commits `2aeca10` (impl) + `72d4f41` (docs) are preserved UNCHANGED; the fix lands as corrective commit `6d57bfd` on top (history: initial impl -> initial docs -> corrective impl -> corrective docs). No consumer wired; no schema/RLS/role/pricing/UI/document/loader/server-action change.

### Defect (found before any consumer wiring)

The initial `documentReadiness.ts` derived each category's `ready`/`isNA` from `matching[0]`, so DUPLICATE rows for one mandatory category could yield a category-level `ready: true` / disposition `confirmed` while the aggregate `supplierReady` was already `false` (the B1 helper `isReservationSupplierReady` rejects `states.length !== 1`). That internal contradiction would have handed a later Final-Itinerary / Invoice consumer an inconsistent readiness result. Because no consumer was wired, no runtime behaviour was affected. Original SLICE-03 history is NOT erased or hidden - it is preserved and this correction is recorded transparently on top.

### Fix + invariant 21

Per-category `ready` and `isNA` are now gated on `hasExactlyOneState = matching.length === 1`, mirroring the B1 aggregate rule (reused, not duplicated). Missing (0) OR duplicate (>1) rows are now UNRESOLVED at category level: `ready=false`, `isNA=false`, disposition `tba` (transport stays `internal_only`), `SUPPLIER_CATEGORY_UNRESOLVED` emitted, `supplierReady=false`, other categories unaffected, assignment counts unchanged. Category-level result now AGREES with overall `supplierReady`. This is pinned as **invariant 21** with 3 dedicated tests (duplicate hotel with a ready control proving the first row alone would be ready; every hotel/guide/restaurant duplicated -> tba; duplicate transport -> internal_only + still warns). No existing invariant weakened.

### Gates + reviews (corrective commit 6d57bfd)

Full suite **97 files / 1455 tests passing** (was 1452; +3 invariant-21 tests). `eslint` **0 errors** (23 pre-existing warnings; 0 in the 2 files). `next build` clean (**Compiled successfully; TypeScript 0 errors**). `git diff --cached --check` clean; secret scan = no matches. Six review lanes on the cumulative SLICE-03 state - A domain-rule reuse, B duplicate-row consistency, C LEG-024/025 semantics, D edge cases, E purity/scope, F future-consumer safety - **all PASS**. No authenticated runtime required (pure lib, no consumer wired); production build still run.

### Session-protocol omission scan (per section 22)

Append-only correction: `2aeca10` and `72d4f41` preserved unchanged (not reset / amended / rebased / squashed / replaced; branch not recreated from 82d549a). No forbidden path touched (no `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**` calc, RLS/policy, role/capability, server actions, loaders, `.env*`). No schema / migration / RLS / server-action / loader / UI / document-renderer / role / pricing / calculation / workflow / route change. `supplierAssignment.ts` unchanged - B1 reused, not duplicated. No test deleted or weakened (supplier-assignment / reservation / Final / Invoice suites preserved and green). Exactly **2 product/test files** changed in `6d57bfd`. The selector is still NOT wired into any consumer (Reservation UI, Final Itinerary, Invoice, Sales Itinerary, programme renderer, exports, server actions) - runtime behaviour unchanged. Protected QA artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched. **LEG-024 / LEG-025 remain IMPLEMENTING** (foundation + invariant 21 verified by tests/build; consumer/runtime evidence still deferred). **S7 remains incomplete.** This ledger + the SLICE-03 report update are committed as tracked evidence in corrective docs commit `docs: record slice 03 duplicate-row invariant verification`.


## F1 Implementation Status - Office-Tree Capability & RLS Foundation (2026-07-16)

Branch `feat/f1-office-tree-capability-rls` from `12e3614`; implementation commit `ea9b80b`. RISK TIER RED (schema / recursive hierarchy / SQL security / RLS) - verified end-to-end on a LOCAL DISPOSABLE Supabase database only (Docker `supabase_db_f1-localdb`, supabase/postgres 17.6.1.143); staging and production were NEVER touched, no push/PR/link/deploy. One authoritative office-scope model now exists for both layers: **admin -> global; master/finance/supervisor -> assigned office + ALL descendants; regular -> exact office only; non-admin with NULL office / unknown role -> none.**

- **ROLE-001 (Admin the only global role) -> VERIFIED_DONE.** Helper + row evidence: admin with NULL office accesses all tenant offices/rows (no fake office id needed), zero cross-tenant rows (tenant boundary anchored in every policy).
- **ROLE-002 (Master = one office tree) -> VERIFIED_DONE.** master@RootA sees/writes the full subtree incl. the grandchild; master@ChildA1 cannot reach parent/sibling/unrelated roots (was: direct children only - grandchildren were invisible pre-0066).
- **ROLE-003 (Finance = office tree, financial actions) -> VERIFIED_DONE (scope).** finance@ChildA1 SEES the full subtree; tree WRITES on operational tables remain excluded (manage = minus finance; finance keeps own-office writes per Q1). Financial-action gates themselves stay with the existing role-gated policies (0055-0058) - unchanged here.
- **ROLE-004 (Supervisor = office tree) -> VERIFIED_DONE.** supervisor@ChildA1 sees and operationally writes the subtree (canonical upgrade from exact-office; Q2-2026-07-02 wording normalized by this ledger).
- **ROLE-005 (Regular = exact office, no inheritance) -> VERIFIED_DONE.** regular@ChildA1 sees/writes ONLY A1 - the A1a grandchild stays invisible; owner/creator metadata grants nothing (no ownership clause exists in the scope helpers).
- **ROLE-006 (multi-office Booking item-level behavior) -> IMPLEMENTING.** F1 only exposes the primitives (subtree/accessible-ids/scope kinds); Booking-wide read-only context, item office assignment and item-level edit enforcement stay with the later Constructor/Booking consumer slices.
- **INF-003 -> ASSISTANT_INFERRED_WORKING (unchanged label).** office_write policy is now admin-only, matching the already-admin-only server action.

### What was implemented

ONE migration `0066_office_tree_scope.sql`: hierarchy hardening on the EXISTING `office.parent_office_id` (partial index; FK made explicit `on delete restrict`; `office_no_self_parent` CHECK; SECURITY DEFINER `private.office_parent_guard()` trigger rejecting self-parent, direct/multi-level cycles, cross-tenant parenting and cross-tenant child orphaning); new `private.office_subtree_ids(root)` (recursive CTE, tenant-bounded, cycle-safe via path array, depth<=64) and `private.auth_accessible_office_ids()`; canonical rewrite of the BODIES of `private.auth_can_see_office` / `auth_can_manage_office` (signatures unchanged -> all ~40 consuming policy predicates from 0032/0033/0053/0055-0058/0059/0064 stay byte-identical and are upgraded at once); exactly TWO policies rewritten: `office_write` -> admin-only; `profile_self` -> self OR admin(tenant) OR master/finance over their office tree (was tenant-wide - ROLE-002/003 violation). Grants: new functions EXECUTE to `authenticated` only. NO closure table, NO hardcoded office ids, NO destructive backfill - existing offices remain roots (AM->GE preserved); NO AZ/GE/AM hierarchy assignment in the migration.

TS: new pure `src/lib/auth/officeScope.ts` - `officeScopeKind` (global/office_tree/exact_office/none), `officeSubtreeIds`, `isOfficeInTree`, `accessibleOfficeIds`, `canAccessOffice`, `canManageOffice` - mirroring the SQL layer 1:1; `officeScopeFixtures.ts` shares the 72-row matrix with the SQL suite; `policySpec.ts/.test.ts` updated deliberately (byte-exact new quals captured from pg_policies on the local DB; helper semantics; office-write admin-only pin). Existing `capabilities.ts` / `visibility.ts` untouched (display/profit gates unchanged).

### Local disposable DB evidence (no staging/production)

`supabase db reset` applied the FULL chain 0001->0066 to a fresh disposable DB (exit 0) - fresh-apply AND over-chain proof in one run; migration runs only via the migration ledger (no ad-hoc execution). `supabase/tests/f1_office_tree_matrix.sql` (single transaction, ROLLBACK at end, DB left unchanged) passed completely: **72 helper-matrix expectations; 9 accessible-set users; 9 row-level SELECT users; 8 row-level WRITE probes; 7 profile-visibility users; 3 office-write probes; hierarchy guards (self-parent, direct cycle, multi-level cycle, cross-tenant parent, cross-tenant child move, unknown role rejected, RESTRICT deletion, child-first deletion ok); malformed-cycle traversal terminates finite.** RLS verified ENFORCED under the real `authenticated` role with `auth.uid()` fixtures (JWT-claim GUCs). Local-image note: the supabase/postgres:17 image grants client roles no CRUD on migration-created tables (hosted projects do) - the suite grants CRUD transactionally for the probes and rolls it back.

### Contradiction scan (section 6 of the F1 prompt)

Corrected in F1: one-level child model in `auth_can_see_office`/`auth_can_manage_office` (now full descendants); supervisor exact-office (now tree per ROLE-004); `office_write` admin+master (now admin-only per INF-003); `profile_self` tenant-wide for master/finance (now tree). Deferred to NAMED later slices, each already owner-flagged: Reports one-level parent/child office filter in `app/reports/page.tsx` (display grouping over RLS-granted rows -> S10 Reports consumer adopts officeScope); user-management master office-assignment breadth (`lib/users/list.ts`, `app/users/actions.ts` service-key path -> user-management slice; server actions are out of F1 scope); `reservation_note` AMF tenant-wide SELECT branch (note-visibility consumer slice); `audit_log` tenant-wide AMF read (G3/D11); shared catalogues tenant-wide (G4/D11 BY DESIGN); blackout tenant-wide read (G5 accepted). Not access decisions: `capabilities.ts` display matrix; pure calc modules (`pl.ts`, `segments.ts`). No unexplained contradictory occurrence remains.

### Six independent review lanes

A Schema & migration safety **PASS** (existing relation reused; index; explicit RESTRICT; guard trigger; no backfill; roots preserved; single migration; fresh + over-chain apply proven; rollback block documented). B SQL security & RLS **PASS** (SECURITY DEFINER with pinned `search_path` everywhere incl. the trigger; least-privilege grants; `auth.uid()` authority only - role never a trusted argument; no dynamic SQL; no recursive policy loop - helpers are definer; no global fallback - unknown role/null office proven none). C Canonical role matrix **PASS** (all Admin/Master/Finance/Supervisor/Regular/null/unknown semantics proven at helper AND row level). D TS/SQL parity **PASS** (identical 72-row matrix passes both layers; mechanical string pins lock the SQL suite to the TS fixtures; accessible sets equal). E Scope restraint & regression **PASS** (exactly 7 product/test files; 101-policy count preserved with only 2 rewritten; no UI/pricing/Costing/finance-workflow/ownership/Constructor/document change; full suite green). F Future-consumer suitability **PASS** (S3/S1/S6b/c/F5/S10/S12/S13 consume `officeScope.ts` + `auth_accessible_office_ids()`/`auth_can_see_office` without a second office-tree model; ROLE-006 primitives ready, behavior deferred).

### Session-protocol omission scan (per section 22)

No forbidden operation: no push/PR/merge/deploy; staging/production untouched (all DB evidence from the disposable local container); no `git add -A`/`.`; protected artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched; pre-existing untracked docs preserved. No pricing / calculation / Costing / payment / document / Constructor / ownership / UI / server-action / loader change; `supplierAssignment.ts`, `visibility.ts`, `capabilities.ts` unchanged. No test deleted; policySpec pins updated DELIBERATELY for the 2 rewritten policies (file's own protocol). Gates: vitest **98 files / 1541 tests** (baseline 1455 + 86), eslint **0 errors** (23 pre-existing warnings), `next build` TypeScript **0 errors**, `git diff --cached --check` clean, secret scan no matches. Exactly **7 product/test files** in `ea9b80b`. **ROLE-001..005 -> VERIFIED_DONE; ROLE-006 -> IMPLEMENTING; INF-003 stays ASSISTANT_INFERRED_WORKING.** Business-table RLS is NOT claimed complete (G2/G3 residuals stay owner-gated); later slices are NOT marked complete. This ledger + the F1 report are committed as tracked evidence in a separate `docs` commit.


## S3 Implementation Status - Pax-Tier Hierarchy Global -> Partner -> Quotation (2026-07-16)

Branch `feat/s3-pax-tier-hierarchy` from `ca7463b`; implementation commit `221e745`; DB-enforcement follow-up `df7e805`; security hardening `4e6ac8e` (all preserved unchanged; this documentation lands as a separate `docs` commit). RISK TIER AMBER (persisted pricing inputs, migration, permissions, UI authoring). Staging migrations `0066 -> 0067 -> 0068` applied ONE BY ONE to `gkdevhytpemrziqxzyeq` (karven-staging, ap-southeast-1) after explicit owner backup/PITR confirmation, each behind a hard gate; production `urlwatjtibfloefdbizd` untouched. **Owner 375px visual approval: OK** (2026-07-16; /pricing, /quote, Partner `ZZS3 — S3 Test`; tier tables, origin badges, add/remove/up/down/duplicate controls, confirmation dialogs, inherited/custom states; 11.5% renders correctly; all eight canonical rows readable; no horizontal overflow, no clipped critical action, no blocking visual defect).

- **LEG-008 (canonical eight-row global ladder) -> VERIFIED_DONE.** `GLOBAL_PAX_TIER_LADDER` (deep-frozen, `lib/pricing/paxTiers.ts`): `40+1 FOC Coach 11% · 35+1 Coach 11.5% · 30+1 Coach 12% · 25+1 Coach 13% · 20+1 Midi 14% · 15+1 Midi 15% · 10+1 Midi 16% · 10+1 Sprinter 17%` — both 10+1 rows DISTINCT; storage uses the existing `bus` enum for Coach; FOC stays quotation-level `leaders=1` (NOT redesigned as a row field). Staging Commercial default re-saved through the Settings UI from the recorded historical 4-row set (40/11, 30/12, 10 Sprinter/17, 10 Midi/16) to the canonical 8; `11.5` persists WITHOUT integer rounding; leaders=1 and validityDays=30 preserved; saved quotations/versions and reservations byte-unchanged (fingerprints re-verified).
- **LEG-009 (hierarchy + full-replacement semantics) -> VERIFIED_DONE.** Resolution `Quotation override -> Partner full setup -> Global default` in ONE pure resolver (`resolvePaxTiers`); origin ∈ {`global`,`partner`,`quotation`} persisted EXPLICITLY as `snapshot.tiersOrigin` (never inferred from equality; legacy snapshots without the field parse as authored overrides). Partner setup and Quotation override are FULL replacements, never patches; order + duplicate rows preserved verbatim in DB, snapshot and UI; the FIRST inherited-row edit creates the explicit override; confirmed Reset returns to the CURRENT inherited resolution; Partner-default changes never rewrite saved snapshots (proven live: `S3 TEST` snapshot md5 constant across partner setup changes); quotation edits never silently write back to Partner; `Save current tiers as partner default` is explicit + confirmed and PRESERVES the current quotation override; historical versions immutable (13 pre-existing quotations fingerprint-constant through the entire runtime).
- **LEG-010 (roles) -> VERIFIED_DONE.** Partner defaults: Admin global / Master office-tree ONLY (0067 column guard via F1 `auth_can_see_office`; Finance/Supervisor/Regular -> 42501 `PARTNER_PAX_TIERS_FORBIDDEN`, proven on the local disposable DB AND live on staging with rollback). Current-Quotation tiers: Admin global, Master tree, Supervisor tree, Regular exact office (INCLUDING markup % / pp inputs; never P&L/profit presentation), Finance READ-ONLY at THREE layers — UI (`tiersReadOnly`), server actions (`assertQuotationAuthor` in BOTH save paths) and DB (0068 `quotation_tiers_guard`: Finance INSERT -> `FINANCE_QUOTATION_AUTHORING_FORBIDDEN`; Finance UPDATE changing `snapshot.tiers` or `snapshot.tiersOrigin` -> `FINANCE_QUOTATION_TIERS_FORBIDDEN`; unrelated non-tier behavior stays under the existing 0009 policy — a NARROW guard, not a Finance-policy rewrite).
- **LEG-020 stays VERIFIED_DONE** (no margin/profit percentage reintroduced anywhere — source pins + runtime); **ROLE-001..005 stay VERIFIED_DONE; ROLE-006 stays IMPLEMENTING; INF-003 stays ASSISTANT_INFERRED_WORKING** (F1 semantics unchanged by S3; now also live on staging).

### What was implemented / hardened

15-file implementation `221e745`: pure domain `lib/pricing/paxTiers.ts` (ladder, bounds, origins, resolver, write-path validation, row ops with `t<i>` override remap) + config/demo pins + `snapshot.tiersOrigin` + Quotation Builder authoring (origin badge, confirmed Reset, confirmed Save-as-partner-default, Finance read-only) + Partner detail `PaxTiersCard` (inherit/custom, confirmed replace/remove) + Pricing Engine reorder/duplicate + `savePartnerPaxTiers` action + migration `0067` + `s3_pax_tier_matrix.sql` + TS source pins. DB-enforcement follow-up `df7e805`: migration `0068` (Finance tier guard + partner audit capture), matrix finance-probe FLIP (the 2026-07-02 Q1 posture pin superseded for TIER storage), 0068 pins. Security hardening `4e6ac8e` (owner review): 0067 stripped of the intermediate generic full-row audit — the partner audit FIRST appears in 0068; `partner_audit_redact` rewritten as a strict `jsonb_build_object` ALLOWLIST (not a denylist); explicit `revoke all ... from public, anon, authenticated` on all seven new functions across 0066-0068; both SQL matrices gained exact-key audit and privilege sections; two-state local verification (State A through 0067 / State B full chain).

### Audit allowlist (exact-key contract, proven locally AND live on staging)

INSERT after_json / UPDATE before_json / DELETE before_json = EXACTLY `office_id, pax_tiers_origin, pax_tiers_rows, tenant_id`; UPDATE after_json = the same + `pax_tiers_changed`. The payload NEVER contains partner name/contacts, language/market/geography fields, `default_pax_tiers`, tier `pct`/`pp`, credit/payment/commission fields, notes, full old/new rows, or future columns (live temp-column probe with a secret marker on staging, rolled back). A custom->custom replacement with the SAME row count still produces a flagged audit row. actor/action/table_name/row_id/reason live in audit_log's own columns and are not duplicated inside the JSON. New internal functions have NO direct client EXECUTE (public/anon/authenticated revoked; live 42501 denial probes BEFORE execution, incl. cross-tenant roots); the pre-existing RLS helpers `auth_can_see_office`/`auth_can_manage_office` keep their ACLs (policies evaluate as the calling role) — proven functional by the row-level matrices.

### Staging apply + gates (2026-07-16, after owner backup confirmation)

Identity gate `get_project` = `gkdevhytpemrziqxzyeq` / karven-staging / ap-southeast-1 ONLY. Fresh pre-apply baseline matched the reviewed package exactly (ledger tail `0065_fix_cancel_clear_confirm_audit`; all target objects absent; fingerprints quotation 13/`8acd60fd3c6fde362ea81954bc55e5ba`, partner 1/`7564f0fdf82f1d31f7e6ead9a5fde41c`, reservation 12/`6490faa36160fae08f05ce25cfeb0cff`; 4-row Commercial default; security advisors = the 7 pre-existing items). **0066 gate:** index / FK `ON DELETE RESTRICT` / CHECK / trigger / three functions / tree helper bodies / `office_write` admin-only / `profile_self` tree — byte-quals; privileges locked; live impersonation matrix on REAL staging users (admin global + row-level tenant isolation 3 offices + HQB write 0; master/finance/supervisor GE-tree incl. the GE->AM edge; finance manages own office only; regular exact office incl. AM child NOT seeing the GE parent; non-admin NULL office -> none; unknown role impossible 23514; profile visibility 9/6/6/1/1; office writes 1/0/0) + hierarchy integrity (self-parent, direct cycle, multi-level cycle, cross-tenant parent, cross-tenant move-with-children, RESTRICT deletion) — all BEGIN..ROLLBACK. **0067 gate:** column/CHECK/guard present, all partners stayed NULL; HARD GATE: `audit_partner` ABSENT, zero partner triggers to the generic capture, zero partner audit rows; partner role matrix (admin sets/replaces/clears; order+duplicates verbatim; master in-tree allowed / out-of-tree 0 rows; finance/supervisor/regular 42501; column-narrow finance notes write passes; empty array 23514). **0068 gate:** ledger tail exactly `0066 -> 0067 -> 0068`; allowlist contract (INSERT/UPDATE/DELETE exact keys + inherit->custom, custom->custom same-count, custom->inherit + future-column probe); Finance DB guard live (tiersOrigin write, tiers write, INSERT all 42501; non-snapshot and non-tier-snapshot writes pass; trusted context passes; admin/master/supervisor/regular authoring live; out-of-scope 42501); privilege flags + live denial probes. Fingerprints re-verified IDENTICAL after every gate (partner compared in pre-0067 shape `to_jsonb - 'default_pax_tiers'` — the new NULL column changes JSON shape, not data). Advisors after = the SAME 7 pre-existing items by object+severity+type; ZERO new WARN+. Read-only app smoke on the production build (`:3000`, owner session): /pricing (8 rows, sums equal the test pins, reorder/duplicate controls, no margin output), /quote, /partners/[id] — no 500, console EMPTY across all three.

### Approved persistent runtime changes (complete reconciliation)

ONLY: (1) the canonical 8-row Commercial default (`tenant_settings.config.quoteDefaults.tiers`; leaders=1, validityDays=30 preserved; saved via the Settings UI "Reset to built-in defaults" -> "Save commercial defaults"); (2) Partner **`ZZS3 — S3 Test`** (code ZZS, tier `test`, office AZ) — created for evidence, FINAL STATE `Inherits global defaults` (`default_pax_tiers` NULL), NOT deleted / NOT archived (audit evidence preserved); (3) Quotation **`S3 TEST — Pax Tier Runtime`** (`Q-260716-25EB`, v1, partner ZZS3) — snapshot `tiersOrigin='quotation'`, 9 override rows (fractional 11.6 edit, reorder, duplicated rows), status **Lost** via the existing inline pipeline workflow (status-only change; snapshot md5 constant; version/audit evidence intact); (4) exactly **5 partner audit rows, ALL for ZZS3, ALL allowlist-shaped** (INSERT inherit/0 -> custom 8 -> custom 7 -> custom 8 -> inherit 0; actor = owner admin uid). Live behavior chain: Global inheritance (8 canonical) -> Partner inheritance (updated 7-row setup after change) -> first-edit override -> reorder/duplicate persisted -> override SURVIVES a partner-default change -> confirmed Reset-to-inherited -> confirmed Save-as-partner-default (override preserved) -> Lost. Unchanged: WINGON (byte-identical, still inherits), 13 pre-existing quotations (fp constant at every step), 12 reservations (fp constant), 4 offices, 10 profiles, all other tenant_settings keys.

### AQA-019

Tier pax is a pricing scenario, never the actual group size: no Reservation was created during the entire S3 runtime (count/fingerprint constant); the `S3 TEST` snapshot contains no S3-added actual/expected pax fields (0 occurrences); tier surfaces never write reservation pax fields (source pins in `paxTierAuthoringS3.test.ts`).

### Pricing / snapshot safety

No pricing formula changed (engine untouched — forbidden area); unchanged inline engine fixtures kept identical monetary outputs, and the canonical ladder's pinned money (nets 592.28 / 608.55 / 630.25 / 660.62 / 668.68 / 732.11 / 858.97 / 813.97; sells 657.44 / 678.54 / 705.88 / 746.50 / 762.30 / 841.93 / 996.41 / 952.35) is reproduced in tests AND on /pricing at runtime; markup % remains a working input for authorized roles; NO profit/margin percentage reintroduced (LEG-020); rounding/currency behavior unchanged; fractional `11.5%` fully supported end-to-end (validation, storage, snapshot, render); legacy snapshots remain readable (tolerant parse; `tiersOrigin` optional); saved versions immutable after Partner-default changes.

### Six independent review lanes (final cumulative state: 221e745 + df7e805 + 4e6ac8e + staging evidence + runtime + owner 375px)

A Tier hierarchy & persistence **PASS** (exact ladder, both 10+1 rows, precedence, full replacement, order/duplicates, no silent propagation). B Pricing & snapshot safety **PASS** (formulas untouched, markup preserved, no margin %, legacy compatibility, immutable versions, no partner-driven snapshot mutation). C Roles, RLS, privileges, audit **PASS** (role matrices at UI/action/DB layers, F1 tree integration incl. staging GE->AM, narrow Finance DB guard, no helper privilege leak, exact allowlist, no generic audit after 0067). D UI & owner visual result **PASS** (Pricing/Quote/Partner workflows, origin badges, controls, inline confirmations, recorded owner 375px approval). E AQA & scope restraint **PASS** (AQA-019, LEG-020, duration/snapshot authority untouched; no child-policy / hotel-option / combo / Costing / P&L / unrelated work). F Migration & operational safety **PASS** (staging-only apply, one-at-a-time hard gates, owner backup precondition, production never referenced, fingerprints preserved, zero new advisor WARN+, approved-fixture reconciliation exact).

### Session-protocol omission scan (per section 22)

No forbidden operation: no push/PR/merge/deploy; production `urlwatjtibfloefdbizd` untouched; staging writes limited to the three approved migrations + the three approved fixtures (fully reconciled above); no `git add -A`/`.`; protected artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched; pre-existing untracked docs preserved. Pricing-engine formulas, Costing, payments, client documents, Constructor, ownership untouched. No test deleted or weakened (suite grew 1541 -> 1580; matrices only gained sections). Final code gates @ `4e6ac8e`: vitest **100 files / 1580 tests passing**, eslint **0 errors** (23 pre-existing warnings), `next build` **TypeScript 0 errors**, `git diff --cached --check` clean, secret scan clean. **LEG-008 -> VERIFIED_DONE; LEG-009 -> VERIFIED_DONE; LEG-010 -> VERIFIED_DONE.** Preserved: **LEG-020 VERIFIED_DONE; ROLE-001..005 VERIFIED_DONE; ROLE-006 IMPLEMENTING; INF-003 ASSISTANT_INFERRED_WORKING; LEG-024/025 IMPLEMENTING.** NOT marked complete: S5, S-N1, hotel options (LEG-015/016), child policy, combo consumer work, document-readiness consumption (S4/S7), Finance workflow (S13), Constructor workflow, any later slice. Explicitly deferred: ROLE-006 item-level Booking behavior; S7 consumer wiring; G2/G3 residuals; `auth_accessible_office_ids` stays internal-only until a consumer slice grants it minimally. This ledger + `KARVEN_S3_PAX_TIER_HIERARCHY_REPORT_2026-07-16.md` are committed as tracked evidence in `docs: verify pax tier hierarchy`.
