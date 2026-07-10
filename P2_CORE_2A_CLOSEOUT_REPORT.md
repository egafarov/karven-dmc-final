# P2-CORE-2A — Itinerary Constructor Reusable Drafts · Closeout Report (AQA-023)

**Date:** 2026-07-10 (Asia/Baku) · **Type:** milestone closeout (documentation) · **Final audit verdict:** `CORE-2A_COMPLETE_WITH_TECH_DEBT`

**Milestone:** Batch 1 "Itineraries backbone" — sub-slice A (AQA-023)
**Merged PR:** #19 · **Merge commit:** `f1c0bf82ccd8727c0ba99c1ef940a96d30ba61a2`
**Implementation commit:** `8b82df5` · **Staging smoke report commit:** `8342baf`
**Repository:** egafarov/karven-dmc · **Integration branch:** p0-implementation

---

## 1. Scope delivered

The Itinerary Constructor is now a **reusable, date-free, nights-based draft-programme builder**. A plan is identified by **nights + involved countries + halal flag** instead of arrival/departure dates. Day-by-day items (dragged from the landmark/restaurant catalogue onto each day) are authored with no fixed dates; exact dates are assigned later, in the quotation flow — not in the Constructor. Legacy `start_date`/`end_date` columns are kept (nullable since migration 0048) for backward compatibility and are simply no longer required by the new UI.

**Changeset — 6 files (256 insertions, 45 deletions):**

- Modified: `karven-app/src/app/constructor/ConstructorClient.tsx`, `actions.ts`, `page.tsx`
- Added: `karven-app/src/lib/constructor/drafts.ts` (pure nights/countries/summary logic), `karven-app/src/lib/constructor/drafts.test.ts` (8 tests, 45 assertions), `karven-app/supabase/migrations/0062_constructor_reusable_drafts.sql`

## 2. Acceptance criteria (the approved 12 points)

| # | Criterion | Status |
|---|---|---|
| 1 | Constructor becomes a reusable draft builder | ✅ done |
| 2 | New plans are nights-based & date-free | ✅ done |
| 3 | Exact dates assigned later in the quotation flow | ✅ by design (not built here) |
| 4 | Keep legacy `start_date`/`end_date` for backward compat | ✅ done |
| 5 | Add nights / countries / halal metadata | ✅ done |
| 6 | Offices derived from countries (MVP) | ⛏️ **deferred** to the consumption flow — draft is authored under the creator's office; `countries[]` is captured so offices can be derived later. Intentional scope cut, not missing work. |
| 7 | Closed-day checks advisory only | ✅ done (date-free days use weekday −1; warnings never fire) |
| 8 | Do NOT touch Templates | ✅ respected |
| 9 | Do NOT implement Quotation Builder import | ✅ respected (that is AQA-024 / CORE-2B) |
| 10 | Do NOT implement typical meals / non-service notes | ✅ respected |
| 11 | Do NOT touch pricing / P&L / invoice / reservations / documents | ✅ respected |
| 12 | Nights capped 1–30 | ✅ done (server-side validation + DB CHECK) |

## 3. Migration status

`0062_constructor_reusable_drafts` — **additive only**: adds `nights integer`, `countries text[] not null default '{}'`, `halal boolean not null default false`; best-effort nights backfill (date span → else `greatest(1, max(day_no)-1)`, guarded 1..30); two idempotent named CHECK constraints (`nights` null-or-1..30; `countries <@ {AZ,GE,AM,TR}`). No RLS change (0048 office-scoped policies already cover the new columns). No column drops, no destructive rewrite.

- **Staging** (ref `gkdevhytpemrziqxzyeq`): applied — ledger `20260710055707`.
- **Production** (ref `urlwatjtibfloefdbizd`): applied — ledger `20260710072843`.
- Applied to production **before** the PR merge, so code was never ahead of the schema.

## 4. Production status & verification

- Merged through the protected PR flow (PR #19 → `p0-implementation`, merge commit `f1c0bf8`); production auto-deploy followed.
- **B5 read-only production sanity check:** `READY_WITH_NON_BLOCKING_OBSERVATIONS`.
- **Tests:** 818 pass / 0 fail (incl. `drafts.test.ts` 8, `conflicts.test.ts` 6). **Lint:** 0 errors (1 pre-existing `_lid` unused-var warning, carried from the original `save()`). **Build:** `next build` compiled successfully; `/constructor` present as a dynamic route.
- **Independent closeout audit:** three blind adversarial reviewer lanes (architecture/runtime; database/migration; security/testing/debt) run across two independent rounds — all converged on **no blocking defect and no security or data-loss blocker**. Migration rated additive/safe; office isolation confirmed intact (0048 policies on `itinerary_plan` and, via a join-to-parent policy, `itinerary_plan_item`).
- **Non-blocking observation (recorded conservatively):** intermittent RSC 503 responses of unconfirmed cause were observed during B5; they were non-blocking in the tested flows, and their origin and relationship, if any, to the release were not established.

## 5. Outstanding Technical Debt

This section is the **single authoritative record** of CORE-2A technical debt. **Every item is `Not blocking CORE-2A closeout`** — none prevented the merge, migration, deployment, or production sanity check. Priority: HIGH = fix soon (real risk under partial failure) · MEDIUM = latent, fix when convenient · LOW = minor / cosmetic / robustness.

### HIGH

- **TD-2A-01 — non-atomic `savePlanItems()`** — `karven-app/src/app/constructor/actions.ts:53–72`. Replaces a plan's items via `delete().eq("plan_id", …)` (line 58, whose error is not captured) then a separate `insert` (line 67) with no transaction: a transient partial failure between the two loses the items, and a silently-failed delete + successful insert yields duplicates. Not deterministic (rows are pre-validated), transient-only, user-recoverable (client keeps the list in memory with `dirty=true`), draft-only data, pattern pre-dates CORE-2A. Fix: one transactional RPC + check the delete error. `Not blocking CORE-2A closeout`.

### MEDIUM

- **TD-2A-02 — stale `Builder` state without `key={plan.id}`** — `karven-app/src/app/constructor/ConstructorClient.tsx:85` (state seeded 89–94). Builder seeds all editable state from props via `useState` with no `useEffect`/`key`, so a direct `?plan=A → ?plan=B` navigation keeps plan A's state and could overwrite plan B on Save. Not reachable via any in-app path (the drafts list interposes an unmount boundary); only a manual URL edit / bookmark / deep link triggers it. Fix: add `key={plan.id}`. `Not blocking CORE-2A closeout`.

### LOW (remaining confirmed review observations — each `Not blocking CORE-2A closeout`)

- **TD-2A-03** — `deletePlan` no affected-row check (`actions.ts:43–44`); an RLS-denied / nonexistent id returns silent success (fails closed).
- **TD-2A-04** — `normalizeNights` uses `Math.round` (2.5→3) while `daysFromNights` rejects non-integers (`drafts.ts:24`) — inconsistent.
- **TD-2A-05** — items can persist on a `day_no` beyond `nights+1` (`actions.ts:60`); no server-side clamp.
- **TD-2A-06** — `overlaps()` containment false-negative (`conflicts.ts:10–12`) — **pre-existing, UNCHANGED by CORE-2A**, advisory-only.
- **TD-2A-07** — country codes `{AZ,GE,AM,TR}` and nights range `1..30` triplicated across `drafts.ts`, `drafts.test.ts`, `0062_*.sql`; the first unit test is self-referential.
- **TD-2A-08** — `page.tsx` single-plan loader uses `select("*")` (`page.tsx:36`) — RLS-bounded over-fetch.
- **TD-2A-09** — migration `0062` has no down/rollback script, adds CHECK constraints without `NOT VALID`, and its idempotency guards match on `conname` only.
- **TD-2A-10** — no automated integration/E2E test of the server-action write path or RLS isolation (pure-unit coverage only).
- **TD-2A-11** — intermittent production RSC 503 of unconfirmed cause observed during B5; non-blocking in the tested flows; origin / relationship to the release not established.

## 6. Known limitations (intentional MVP boundaries — not incomplete work)

- Office derivation from countries is deferred to the consumption flow (see AC6).
- No integration/E2E coverage of the DB write path or RLS isolation; only the pure `drafts.ts` lib is unit-tested. Isolation is verified by reading the 0048 policies, not by an executing test.
- `updatePlan` / `deletePlan` / `savePlanItems` rely on RLS for tenant/office isolation rather than an app-layer assertion — by design; RLS is confirmed present and correct in 0048.
- The legacy nights backfill clamps a single-day plan to `nights = 1` (documented best-effort heuristic; in-range, non-corrupting).

## 7. Future work

- **Next milestone — CORE-2B / AQA-024:** Quotation Builder "Use saved itinerary plan" (filter drafts by nights + involved countries, import into a quotation, assign concrete dates, re-price). This is the consumer of the drafts CORE-2A now authors.
- Remainder of Batch 1: AQA-025 (constructor card layout), AQA-026 (typical meals), AQA-027 (non-service programme notes), AQA-028 (unified ITINERARIES navigation).
- Debt burndown (independent of CORE-2B): make `savePlanItems` transactional (single RPC + delete-error check); add `key={plan.id}`; inline field-level validation UX; accessibility; E2E persistence + RLS tests.

## 8. References

- Decision plan & batch order: `P2_ALPHA_CORE_LOGIC_DECISION_PLAN.md` (§4 core model, §6 Batch 1, AQA-023/024)
- Staging smoke: `P2_CORE_2A_B2_STAGING_SMOKE_REPORT.md`
- Architecture decisions: `karven-app/DECISIONS.md` (Itinerary Constructor / CORE-2A block)
- Technical debt: §5 "Outstanding Technical Debt" of this report (single authoritative record)
- Known limitations: `karven-app/KNOWN_LIMITATIONS_BEFORE_ALPHA.md`
- Project state: `PROJECT_STATE_HANDOFF_2026_07_10.md`, `CURRENT_STATE_FOR_OWNER.md`
- Migration: `karven-app/supabase/migrations/0062_constructor_reusable_drafts.sql`

---

**Verdict:** `CORE-2A_COMPLETE_WITH_TECH_DEBT` · **Next milestone:** CORE-2B / AQA-024. Closeout is documentation only — no code, migration, deployment or production change.
