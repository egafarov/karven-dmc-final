# Karven DMC Software — Project State Handoff (2026-07-10)

*For a developer (or session) picking up the project cold. Supersedes `PROJECT_STATE_HANDOFF_2026_07_07.md` for current status. Authoritative plan: `P2_ALPHA_CORE_LOGIC_DECISION_PLAN.md`. Authoritative decisions: `karven-app/DECISIONS.md`.*

## TL;DR

- **Product:** incoming DMC (travel-agency) operations automation. Brand MICE&Travel, legal entity "INTER SG" LLC. Offices: Baku + Tbilisi (Armenia handled via Tbilisi). Multi-user, role + office permissions, RLS-enforced. NOT a CRM.
- **Stack:** Next.js 16 App Router (Turbopack) + Supabase (Postgres, `@supabase/ssr` server client, RLS). Tests: Vitest. App lives in `karven-app/`.
- **Integration branch:** `p0-implementation` (protected — changes land via PR + protected merge). Latest commit `f1c0bf8`.
- **Just finished:** CORE-2A (AQA-023) — the Itinerary Constructor is now a reusable, date-free, nights-based **draft builder**. Merged (PR #19), migrated to staging + production (migration `0062`), deployed, production-sanity-checked. Verdict `CORE-2A_COMPLETE_WITH_TECH_DEBT`.
- **Next:** CORE-2B / AQA-024 — Quotation Builder "Use saved itinerary plan".

## Where the project is

The core reservation / quotation / finance backbone (phases P0, P1, and P2-CORE-1) is built and live; see `karven-app/DECISIONS.md` for the confirmed-decisions ledger and `CURRENT_STATE_FOR_OWNER.md` for the owner-facing summary. The active work stream is **"P2-Alpha core logic"** — reshaping the itinerary flow in response to the owner's Day-01/02 alpha testing. The target end-to-end flow is:

**Itinerary Constructor (reusable draft) → Quotation Builder ("use saved plan") → Quote / Sales Itinerary → Reservation → Rooming & supplier assignment → Final Itinerary & Invoice.**

The plan, batch order, and every AQA issue ID are defined in `P2_ALPHA_CORE_LOGIC_DECISION_PLAN.md` (§4 core model, §6 batch plan).

## What was just finished — CORE-2A / AQA-023 (Batch 1, sub-slice A)

The Constructor screen changed from a quote-tied, date-based tool into a **reusable draft-programme builder**: a plan is identified by nights + involved countries + halal flag, day items are authored with no fixed dates, and exact dates are assigned later in the quotation flow. Legacy date columns are kept for backward compatibility. Migration `0062` (additive) adds `nights`/`countries`/`halal` and is applied on both databases. Tests 818/0, lint 0 errors, build green. Full detail: **`P2_CORE_2A_CLOSEOUT_REPORT.md`** — its §5 "Outstanding Technical Debt" is the single record of CORE-2A debt (HIGH = non-atomic `savePlanItems()`).

## What remains

Batch 1 "Itineraries backbone" after CORE-2A:

- **AQA-024 (CORE-2B) — Quotation Builder "Use saved itinerary plan"** — the immediate next task (see below).
- AQA-025 — constructor day-card layout.
- AQA-026 — typical meals (placeholder meals at sales stage, real restaurants at supplier-assignment stage).
- AQA-027 — non-service programme notes ("Overnight in Baku", "Free time"…).
- AQA-028 — unified ITINERARIES navigation section.

Then: Batch 2 (supplier assignment & readiness), Batch 3 (dates/nights/days recompute logic), Batch 4 (Final Itinerary & documents rebuild), Batch 5 (pricing/P&L clarity). Order rationale is in the decision plan §6.

## What to implement next — CORE-2B / AQA-024

Build the flow that lists saved Constructor drafts **filtered by nights + involved countries**, imports a chosen draft into a quotation, **assigns concrete arrival/departure dates at that step**, and **re-prices** the imported plan under the quotation's rules (pax tiers, markup, seasons). This is the consumer of the date-free drafts CORE-2A now produces — it turns an authored draft into a priced quotation. Do **not** modify the Constructor's draft model; consume it. Proposed button label (owner default): "Use saved itinerary plan".

## How to work here (rules of the road)

- **Branching:** never push directly to `p0-implementation`; every change is a feature/docs branch → PR → **protected** merge. Never bypass branch protection; do not delete merged branches from the UI.
- **Migrations:** additive, sequentially numbered (next free number after `0062`). Apply to **staging → smoke test → production**, and apply to production **before** merging code that depends on the new schema (so code is never ahead of the DB).
- **Green bar:** `npm run test` (Vitest, 818 passing today), `npm run lint` (0 errors), and `next build` must stay green.
- **Safety:** no production data writes outside an explicitly approved migration; no secrets/keys/tokens/DB URLs in the repo; `git add` only the specific files you changed (the working tree carries a few pre-existing untracked artifacts — `.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg` — that must NOT be committed).
- **Source-of-truth docs:** `P2_ALPHA_CORE_LOGIC_DECISION_PLAN.md` (plan/batches), `karven-app/DECISIONS.md` (confirmed-decisions ledger — audits verify code against this), `P2_CORE_2A_CLOSEOUT_REPORT.md` (CORE-2A closeout + technical debt), `karven-app/KNOWN_LIMITATIONS_BEFORE_ALPHA.md`.

## Environments

- **Staging** Supabase ref `gkdevhytpemrziqxzyeq` (karven-staging) — migrations applied through `0062` (ledger `20260710055707`).
- **Production** Supabase ref `urlwatjtibfloefdbizd` — migrations applied through `0062` (ledger `20260710072843`).
- App deploys on Vercel; a merge to `p0-implementation` triggers the production deploy.

## Open technical debt

See `P2_CORE_2A_CLOSEOUT_REPORT.md` §5 "Outstanding Technical Debt" (the single record). Highest priority is **TD-2A-01 — non-atomic `savePlanItems()`** (HIGH, not blocking): make the item replace transactional. None of the current debt blocks CORE-2B.

---
*Handoff dated 2026-07-10 at the CORE-2A closeout. Update or supersede with a new dated handoff at the next milestone close.*
