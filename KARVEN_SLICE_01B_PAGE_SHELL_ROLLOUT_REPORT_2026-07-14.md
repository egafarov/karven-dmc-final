# KARVEN — SLICE-01B Page-Shell Rollout Report (2026-07-14)

**Verdict:** `SLICE_01B_PARTIAL_ROLLOUT_COMPLETE` — the reference-catalogue batch (SLICE-01B1) is implemented, verified, and owner-approved; the remainder is split into **SLICE-01B2** (documented below). Presentation-only.

**Risk tier:** GREEN/AMBER — broad presentation rollout. No schema / migration / RLS / pricing / calculation / role / workflow / route / data change.

---

## 1. Preflight

- Repository `C:\DMC SOFT\DMC SOFTWARE`; source branch `feat/slice-01a-canonical-page-shell` @ HEAD `82a5a8e` (chain: 82a5a8e → 1719054 → 4b7ab98 → 32dbecb). Verified commit `82a5a8e` present, nothing staged, tracked worktree clean.
- New branch `feat/slice-01b-page-shell-rollout` created from `82a5a8e`. Protected artifacts (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) untouched.

## 2. Route / surface inventory (whole app route tree, inspected — not from memory)

Discovered authenticated product surfaces and their classification:

- **Already migrated (SLICE-01A):** dashboard, reservations (list), reservations/[id] (detail), quotations (list), transport.
- **Pattern P1 — standard catalogue/management shell (back-link + `<h1>` + actions):** partners, restaurants, guides, landmarks, optionals, extra-services, offices, users, settings, reports, pricing, partners/[id].
- **Pattern P2 — itinerary-module (ItinerariesNav sub-nav / AQA-028):** library, templates, templates/[id].
- **Pattern P3 — full-screen builders:** constructor, quote, quote/multi.
- **Excluded (not the authenticated app shell):** login (auth); `/` root redirect; qa/itinerary-collab (+ nested) QA harness; the reservation documents final-itinerary / guide-sheet / rooming-list / voucher; quotations/[id]/sales-itinerary (document); invoices/[id] (printable invoice).

## 3. Size-gate decision → split

Three materially different shell patterns (P1 catalogue, P2 itinerary-module, P3 builder) plus the 20–24-file gate → split. **SLICE-01B1 (this task)** = the 6 pure reference-catalogue pages (one uniform pattern). The remaining P1 management/server pages, P2, P3, hotels, and partner detail are **deferred to SLICE-01B2**.

## 4. Exact allowed-file manifest (7 files)

**Representative page adoption (6):** `src/app/partners/PartnersClient.tsx`, `src/app/restaurants/RestaurantsClient.tsx`, `src/app/guides/GuidesClient.tsx`, `src/app/landmarks/LandmarksClient.tsx`, `src/app/optionals/OptionalsClient.tsx`, `src/app/extra-services/ExtraServicesClient.tsx`.
**Test (1):** `src/components/nav/pageShellRolloutB1.test.ts`.
**Docs (untracked-then-committed):** this report + the SLICE-01B1 section appended to `LEGACY_ALPHA_OWNER_DECISION_LEDGER_2026-07-14.md`.
No shared PageHeader change and no CSS change were needed (the SLICE-01A shell was reused verbatim).

## 5. Included vs deferred routes

- **Included (migrated):** `/partners`, `/restaurants`, `/guides`, `/landmarks`, `/optionals`, `/extra-services` (6).
- **Deferred to SLICE-01B2:** `/offices`, `/users`, `/settings`, `/reports`, `/pricing`, `/hotels`, `/partners/[id]`, `/library`, `/templates`, `/templates/[id]`, `/constructor`, `/quote`, `/quote/multi`.
- **Excluded surfaces:** see §2.

## 6. Before / after shell pattern

Before (per page): a `<div className="flex items-center justify-between">` header — an optional `karven-logo` img (Partners only), a small `← Dashboard` link, an `<h1>` title, a description `<p>`, and a conditional `+ New …` action button.
After: `<PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: <section> }]} title=<h1 text> description=<p text> actions={<the exact conditional + New button>} />`. The `← Dashboard` affordance is now the breadcrumb Dashboard link; the logo is dropped on subpages (kept only on the Dashboard root). Partners keeps its `next/link` import (used in the table); the other five had `Link` swapped for `PageHeader` (dead-import removal). Descriptions preserved verbatim (HTML entity `&amp;`→`&`; Guides keeps `<b>group cost</b>` + em-dash as a JSX fragment).

## 7. Decision-ID statuses

- **LEG-006 / LEG-026 → IMPLEMENTING** (partial rollout; 11 pages now on the shell; full rollout completes in SLICE-01B2).
- **LEG-007 → IMPLEMENTING** (no new polish needed; shell reused).
- **LEG-018 / LEG-019 → VERIFIED_DONE, preserved** (not touched, not regressed).

## 8. Tests / lint / build

- Targeted: `pageShellRolloutB1` 26 tests pass.
- Full suite: **92 files / 1370 tests pass** (AQA-028 `itinerariesIntegration` 30 + `ItinerariesNav` 31, AQA-025 area `contributionUiShell` 13, supplier-assignment 10 — all preserved). No test deleted or weakened.
- `eslint`: **0 errors**, 34 warnings (all pre-existing; net −1 vs baseline — Partners' logo `<img>` warning removed; the 6 files add no new warnings).
- `next build`: **compiled successfully; TypeScript 0 errors.**

## 9. Authenticated runtime evidence (owner-approved)

Owner logged in manually (credentials never handled). All 6 catalogue routes load under auth with **no console errors**. Partners rendered the migrated shell (breadcrumb Dashboard / Partners, title, description); Guides rendered fully at desktop (breadcrumb Dashboard / Guides, title "Suppliers · Guides", description with bold + em-dash, and the "+ New guide" action top-right); restaurants / landmarks / optionals / extra-services all navigated and loaded cleanly. Browser screenshot capture was intermittently timing out (CDP) — mitigated by using a fresh tab; two clean desktop captures obtained.

**Mobile / 375px:** same tooling limitation as SLICE-01A (the browser window-resize is clamped in this session, so a tool-captured 375px view was not possible). The migrated shell is the identical PageHeader already 375px-approved in SLICE-01A; the owner independently reviewed the catalogues and approved.

## 10. Owner approval

The owner approved the SLICE-01B1 visual result on 2026-07-14 (approve-and-commit).

## 11. Reviewer findings and fixes (5 lanes) — all PASS

- **A Coverage / omission:** all 6 migrated; no leftover `<h1>`/logo. PASS.
- **B Navigation / workflow:** every `+ New …` action preserved with exact condition + onClick; no route/IA/workflow/copy change; Dashboard affordance via breadcrumb. PASS.
- **C Accessibility / responsive:** single semantic `<h1>` + `<nav aria-label="Breadcrumb">` from PageHeader; responsive/focus inherited; actions wrap, never hidden; false-condition actions collapse cleanly. PASS.
- **D Regression / Preserve-set:** no ItinerariesNav (AQA-028) or card (AQA-025) impact; no test weakened; state/actions/role-gating unchanged. PASS.
- **E Diff scope / visual consistency:** PageHeader reused (no duplicate); no CSS rewrite; only header strip + import changed per file; exact manifest. PASS.
- **Non-blocking notes (no fix required):** the new test was untracked during review (now staged in commit `23bd3e1`); Partners' import sits on line 2 (cosmetic); Partners' logo + `← Dashboard` intentionally folded into the breadcrumb.

## 12. Diff integrity & protected artifacts

- `git diff --check`: clean (only benign LF→CRLF normalization notices).
- Implementation commit `23bd3e1`: 7 files, +99 / −55.
- Protected artifacts `.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg` untouched.

## 13. No-schema / no-RLS / no-pricing / no-workflow proof

No file under `supabase/migrations/**`, `lib/db/**`, `lib/pricing/**`, `lib/quote/**`, `lib/reservation/** business logic`, assignment/cost/partner actions, or `.env*` was touched. Only 6 page-client header strips + 1 test changed. Role gating (`canEdit`), server actions, forms, tables, filters, and business copy are unchanged.

## 14. Remaining work

**SLICE-01B2:** roll the shell onto the deferred set (§5) — management/server pages, hotels, partner detail, itinerary-module pages (preserving ItinerariesNav/AQA-028), and the full-screen builders (classify whether the generic shell fits or a builder-specific header is warranted). On completion + approval, LEG-006/026 → VERIFIED_DONE and LEG-007 → VERIFIED_DONE if the restrained-polish scope is demonstrably complete.
