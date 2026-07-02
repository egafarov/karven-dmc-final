# P0-4 — Role/Office Persistence Recheck (deferred rider): QA Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — role and office changes persist across refresh, full navigation away/back, and are confirmed in the database. QA-only: **no code changes, no migrations, no commits, production untouched.**

## 1. Environment

| Item | Value |
|---|---|
| Branch / commit | `p0-implementation` @ `4190c5e` (B1) — tracked git status clean before and after |
| Environment | **Staging only** (`gkdevhytpemrziqxzyeq`); production ref never touched |
| Session | Fresh admin cookies (owner-refreshed via receiver for B1); headless click-path QA |
| User tested | `test-b1-ban@karven.local` — disposable B1 fixture (owner-approved). No owner/real admin/master/team/production user modified |

## 2. Baseline & test values

| | Role | Office | Status |
|---|---|---|---|
| Original (SQL + UI, matched) | regular | **AM** | Active |
| Temporary | supervisor | AZ | Active |
| Restored | regular | AM | Active |

*Note: the fixture's current baseline office is AM (not the AZ it was created with in B1 — office was AM at recheck start per SQL); restore targeted the actual observed baseline.*

## 3. Steps & results (all via UI selects → `setUserRoleOffice`, then fresh page loads)

1. `git status --short` — tracked clean (only known untracked reports + `prototype_audit/`) ✔
2. Fresh-load row read: `regular / AM / Active` (matches SQL baseline of all 9 tenant profiles) ✔
3. Role → **supervisor**: "Updated ✓"; **fresh reload** → `supervisor / AM / Active` ✔
4. Office → **AZ**: "Updated ✓"; **fresh reload** → `supervisor / AZ / Active` ✔
5. Refresh persistence: every read above is a brand-new page load (server render), not client state ✔
6. Navigate away/back: /users → /dashboard → /users: `supervisor / AZ / Active` both reads ✔
7. DB truth mid-test: SQL showed `supervisor / AZ / active=true` ✔
8. **Restore** role → regular ("Updated ✓", fresh reload `regular / AZ`), office → AM ("Updated ✓", fresh reload `regular / AM`) ✔
9. Final fresh-load re-check: `regular / AM / Active` ✔
10. Final SQL sweep of **all 9 tenant profiles** — byte-identical to the pre-test baseline (roles, offices, active flags); **no other user changed** ✔
11. `test-b1-ban@karven.local` remains **Active** ✔

## 4. Artifacts & scope confirmations

- Screenshot: `prototype_audit/screenshots/app/p04_role_office_persistence_recheck.png` (mid-test state, gitignored)
- QA script: `prototype_audit/_capture/p04_qa.js` (gitignored)
- Tests run: none needed (QA-only order); no app code touched, so 390-test baseline unaffected
- **No code changes · no migrations · no RLS/policy changes · nothing committed · production untouched · no user deleted or banned**

## 5. Blockers

None. The original P0-4 concern (role change not persisting after refresh) is **not reproducible** — persistence works end-to-end (UI → server action → profile table → server re-render).

*Recheck complete. Nothing committed. B2/D1 not started. Awaiting owner/auditor approval.*
