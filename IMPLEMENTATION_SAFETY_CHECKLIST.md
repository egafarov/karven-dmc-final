# Implementation Safety Checklist (P0)

**Date:** 1 July 2026 · Use this **before touching any code** and at each P0 gate. Still READ-ONLY until the owner approves the implementation phase.

---

## 1. Branch & baseline
- [ ] The audit branch `prototype-porting-verification-audit` holds only audit docs/fixtures — **do not** implement P0 on it.
- [ ] Create a fresh implementation branch, e.g. **`p0-implementation`**, from the current **app baseline** (the stabilization/main branch, not the audit branch).
- [ ] **Record the baseline commit** at kickoff: `git rev-parse HEAD` → paste here → `__________` (audit started from `1488af5` on `alpha-stabilization`; confirm the live baseline before branching).
- [ ] Confirm a clean working tree before starting (`git status --short` empty except known audit docs).
- [ ] One P0 item per commit (or small PR); never mix two P0 items in one commit.

## 2. Environment refs (verify each session)
- [ ] **Production** Supabase ref: `urlwatjtibfloefdbizd` — **do not touch.** (Schema-complete but data-empty.)
- [ ] **Staging** Supabase ref: `gkdevhytpemrziqxzyeq` — all dev/testing here.
- [ ] App reads `.env.local` (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY point at **staging** for this work).
- [ ] Confirm the running dev server is pointed at **staging** before any manual test (check the URL / a known staging record).

## 3. Environment secret safety
- [ ] `SUPABASE_SERVICE_ROLE_KEY` (P0-4) added by the **owner**, server-only, **never** `NEXT_PUBLIC_…`.
- [ ] `.env.local` stays git-ignored (`.env*` already in `.gitignore`); never commit it.
- [ ] No secret key pasted into code, reports, screenshots, commit messages, or chat.
- [ ] `prototype_audit/_capture/cookies.json` + the harness **must not be committed** — add `prototype_audit/_capture/` to `.gitignore` (or delete it) before the first `git add` in this branch.

## 4. Database & migration safety
- [ ] **No production migration** without explicit written owner approval (binding rule from Phase 0).
- [ ] **P0 target = zero migrations.** All four P0 items are designed migration-free (Reports/Users = none; Reservation header + Quote hotel options = `snapshot` JSONB).
- [ ] If a schema change becomes unavoidable, it is a **P1** item: apply to **staging only**, via a reviewed migration file, never straight to prod.
- [ ] **Backup before ANY migration:** even on staging, snapshot the affected tables (`select … into` or a `pg_dump` of the table) and record row counts before/after. Production: no migration at all in P0.
- [ ] Fixtures `AUDIT-VISUAL-001` (+ plan/template/quotations/blackout) stay on **staging**; do not delete (kept for re-verification).

## 5. Tests — run before AND after each P0 item
- [ ] **Before** starting an item: `cd karven-app && npm test` → record the green baseline (currently 245+ tests).
- [ ] **After** the item: `npm test` → must be **≥ baseline, all green**; no test removed to make it pass.
- [ ] `npm run build` succeeds (catches type errors + the `/constructor`-style prod-only issues).
- [ ] New logic gets a new unit test (per the plan's test-plan lines).
- [ ] **Visual recheck** per item using the Phase 4 harness: capture the app screen + compare to its prototype; save under `prototype_audit/screenshots/app/` with a `_p0` suffix.

## 6. Per-item gate (repeat for P0-4 → P0-3 → P0-2 → P0-1)
- [ ] Baseline tests green + baseline screenshot captured.
- [ ] Implement on `p0-implementation`, one item.
- [ ] `npm test` + `npm run build` green.
- [ ] Visual recheck vs prototype passes.
- [ ] `P0_ACCEPTANCE_CRITERIA.md` checklist for that item passes.
- [ ] Owner smoke-test sign-off.
- [ ] Commit; then proceed to the next item.

## 7. Rollback readiness
- [ ] Each P0 item is a discrete commit → revert = one `git revert`.
- [ ] Snapshot-based changes (flights, hotel options) are back-compatible: absent fields behave like today.
- [ ] Keep the baseline commit hash handy to hard-reset the branch if needed.

## 8. Non-negotiables
- [ ] Do not leave READ-ONLY mode until the owner explicitly approves the implementation phase.
- [ ] Do not start with catalogue refinements, Guide Chart, or Work Queue.
- [ ] First implementation work = **P0 only**, in the sequence P0-4 → P0-3 → P0-2 → P0-1.
