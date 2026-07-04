# P1-B1 — Users: Permission Matrix + Ban-based Deactivation: Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented, no migration needed, no user touched.**
**Branch:** `p0-implementation` (latest `096d46d`, tracked clean; A-series closed).
**Inputs:** live inspection of `app/users/{page,UsersClient,actions}`, `lib/users/list.ts`, `lib/supabase/admin.ts`, capability code (`lib/finance/visibility.ts`, `lib/reservation/phase.ts`, action guards across settings/brands/blackout/users/costs), RLS migrations (0019/0026/0028/0032/0033 — read-only), P0-4 verification, backlog docs.

---

## 1. Executive summary

B1 gives the Users screen the two things the prototype promised and P0-4 deferred: a **truthful permission matrix** (read-only display derived from the real code rules — no rule changes) and **safe deactivate/reactivate** of team members via Supabase Auth ban (leaver can't log in; history stays attributed; nothing deleted). **B1 stays entirely app/admin-tooling level: no schema change, no RLS/policy change** — cross-office membership and RLS work are B2, separate and later. **Migration: NOT needed** — inspection confirms Auth already carries ban state (`banned_until` on the very `listUsers` objects the page loads) and the admin client already used for create/role-update supports `updateUserById({ ban_duration })`. Ready to implement after §13.

## 2. Current state (verified)

- **/users:** admin/master-gated (`loadUsers` + UI banner); needs service key (P0-4 done). Table: Email / Name / Role(select) / Office(select) — inline updates via `setUserRoleOffice`. Create form (email/password/name/role/office) via `createUser` (admin API, office validated against tenant, profile set explicitly).
- **Status:** **none** — no active/inactive concept anywhere; `ban` unused in the codebase (grep hits are "bank"); no `profile.active` column.
- **Permission matrix:** **none** — only the one-line hint "Roles drive data access; office sets visibility."
- **Real capability rules in code (matrix source-of-truth candidates):** `canSeeProfit` admin/master/finance · `canSeeAllOfficeFinance` admin only · `canEditMoney` (post-tour-start money edits) master/admin · `canSeeAudit` (activity log) admin/master/finance · notes delete-any admin/master · Settings/brands/users/company admin/master · blackout admin/master/supervisor · quotations/reservations/documents create-edit: all authenticated (office-scoped by RLS) · office scoping: RLS row-level (0032/0033) — display-level "own office" for everyone except admin's consolidated finance.
- **Guards:** server-side `requireAdmin` (admin/master) on user actions + RLS on profile writes; `SUPABASE_SERVICE_ROLE_KEY` server-only via `createAdminClient`/`hasServiceKey` (never returned to the client — only the boolean).
- **Limitations:** no status, no matrix, self-role-change and last-admin-demotion are currently possible via the role select (pre-existing; B1 adds guards for ban path and can note role-path as polish), P0-4's "role change persists" recheck still pending.

## 3. Proposed B1 scope

| Part | Detail | Migration | Risk |
|---|---|---|---|
| **A. Permission matrix (display-only)** | new pure `lib/auth/capabilities.ts` — single table of {capability × role} derived from the ACTUAL rules above (imports/mirrors `canSeeProfit` etc. where exported; asserted equal by tests so it can never drift); read-only matrix card on /users | No | none (no enforcement change) |
| **B. Status display** | `loadUsers` maps `banned_until` → `active: boolean` (already in the fetched auth objects — zero extra queries); Team table gets a Status badge column | No | none |
| **C. Deactivate (ban)** | `setUserActive(userId, false)` server action: requireAdmin guard + tenant check (same as role update) → `admin.auth.admin.updateUserById(id, { ban_duration: "87600h" })` (~10 years); profile/role/office untouched; confirmation prompt in UI | No | auth-lockout guarded (§7) |
| **D. Reactivate (unban)** | same action with `ban_duration: "none"`; role/offices unchanged | No | low |
| **E. Audit** | reuse the **existing** `audit_log` if its trigger covers profile — inspection: audit triggers cover financial tables, not auth; **no audit hook for ban exists → documented as B-later polish** (no new table in B1, per instruction) | No | gap documented |
| **F. Tests + QA** | §10/§11 | No | — |
- **Out of scope:** RLS/policies (B2), multi-office membership (B2), new columns, role-rule changes, audit table, password reset flows, D/E/F/G.
- **Rollback:** one revert; any banned QA user unbanned as part of QA cleanup.

## 4. Permission matrix design (from actual code — not invented)

Rows (capability → roles with ✓): See own-office records — all (RLS) · See all offices consolidated finance — admin · See profit/P&L/margin — admin/master/finance · Reports finance columns + by-office export — admin/master/finance · Reports operational (revenue/AR) + CSV — all · Edit money after tour start (corrections) — admin/master · Activity log — admin/master/finance · Delete any note — admin/master · Quotations/reservations/documents create-edit — all (office-scoped) · Supplier costs & operations — all (office-scoped; P&L still hidden per role) · Blackout calendar edit — admin/master/supervisor · Settings/brands/numbering/defaults — admin/master · Manage users — admin/master. Office scoping note under the table: "AM is a virtual office under GE; office visibility is enforced server-side (RLS) and is separate from roles" (matches HANDOFF §8). Final wording locked during implementation against the code; the test suite asserts matrix ⇄ helper equality for every exported rule.

## 5. Ban/deactivation design — recommendation

**Option A (RECOMMENDED): Supabase Auth ban.** `updateUserById({ ban_duration: "87600h" })`; unban with `"none"`. Login blocked by GoTrue itself (defense at the auth layer, not app checks); status readable from the already-fetched `banned_until`; profile row, role, offices, and all historical `created_by`/audit attributions untouched; nothing deleted. Option B (app status field) — needs a migration + does NOT actually block login without extra checks everywhere → rejected for B1. Option C (display-only mapping) — is just A's read half. **A gives block+display with zero schema changes.**

## 6. Data/model impact

**Migration: NO.** No profile/table changes; no metadata writes needed (ban state lives in auth); `loadUsers` already receives it. Historical attribution preserved (rows reference the auth UUID which remains).

## 7. Server actions / security

- **Who manages users:** recommend keeping **admin + master** (current `requireAdmin`); D-question if you want admin-only for deactivation specifically.
- Server-side guard mandatory (existing pattern); tenant check identical to `setUserRoleOffice` (target's profile must be in the actor's tenant).
- **Self-deactivation blocked** (recommended): action rejects `userId === actor.id`.
- **Last-admin protection** (recommended): action counts active tenant admins; refuses to ban the last one. (Feasible: profiles + ban states are both in hand.)
- Service key stays server-only; never logged/printed; only the existing boolean reaches the client. No production.

## 8. UI proposal

Team table columns: **Email · Name · Role(select) · Office(select) · Status(badge: Active emerald / Inactive slate) · Action(Deactivate/Reactivate button + `confirm()` prompt)**. Inactive rows greyed; role/office selects remain enabled while inactive (D-question). Matrix as a separate card below the table ("Role capabilities — read-only; office visibility is separate") with the §4 explanation lines. Non-admin/master see today's banner (page content already hidden for them — strongest read-only). Compact, existing styles.

## 9. Audit / activity log

Existing `audit_log` (0036) is trigger-based on business tables; profile/auth changes are not covered and the ban API bypasses SQL triggers entirely. **B1 will not add an audit table** (instruction); deactivation/reactivation logging goes to the backlog as B-later polish (one insert into audit_log via admin client could be added then).

## 10. Tests

Matrix: `capabilities.ts` output ⇄ real helpers equality (`canSeeProfit`, `canSeeAllOfficeFinance`, `canEditMoney` role sets, guard lists) for all 5 roles; snapshot of the full matrix rows. Status: `banned_until` → active mapping (null/past date/future date). Actions (pure-logic parts): self-deactivation rejected; last-admin rejection logic (pure function over {id, role, active}[] — unit-tested); guard requires admin/master (existing harness pattern: action throws for other roles — logic-level test). Existing 377 baseline green; create-user flow untouched (no changes to it beyond the file being shared).

## 11. Browser QA plan (staging only, disposable user only)

/users loads (needs **fresh admin cookies** — the standing note; matrix + status column visible; screenshot). QA flow with a **new disposable user `test-b1-ban@karven.local`** (create via the page or SQL-free admin action; NEVER the owner/admin/existing team/`test-regular-audit`): deactivate → badge Inactive → login attempt fails ("banned" error) → role/office unchanged → reactivate → login works → badge Active. Regular user: /users shows the admin-only banner (no controls). Screenshots: `users_matrix_status_b1.png`, `users_deactivated_b1.png`, `users_reactivated_b1.png`. All QA state restored (user left active or removed-by-ban? — left **active**; disposable user disposition = D-question). **Note:** admin session required for the click path — if cookies are still expired at implementation time, the ban/unban path can be driven via a server-action test harness + SQL/API verification, but a 2-minute owner login would make this batch's QA complete; flagged now.

## 12. Risks & mitigations

Auth lockout: **the** risk — mitigated by self-ban block + last-admin block + disposable-user-only QA + 10-year-ban (reversible) instead of deletion. Last-admin: guarded in-action. Service-role misuse: same boundary as today (server-only module). Status mismatch: single source (auth `banned_until`), no duplicated state. Audit gap: documented (§9). B2 confusion: zero RLS/schema surface in B1 — guard-diff on `supabase/migrations` + policy files will prove it.

## 13. Owner decisions required before implementation

1. **D1 — Who manages users:** keep **admin + master** (current behavior, recommended) or admin-only for deactivation?
2. **D2 — Ban-based deactivation** (Option A, §5) — confirm.
3. **D3 — Self-deactivation blocked** — confirm (recommended yes).
4. **D4 — Last-admin deactivation blocked** — confirm (recommended yes).
5. **D5 — Inactive users visible by default** in the list (greyed + badge, recommended) — confirm; add an "hide inactive" filter toggle or skip in B1?
6. **D6 — Role/office editable while inactive** (recommended yes — prep before reactivation) — confirm.
7. **D7 — Disposable QA user `test-b1-ban@karven.local`** may be created; afterwards keep (active) as a fixture or leave banned? (recommended: keep active, documented).
8. **D8 — Commit scope** = users-module files + capabilities lib + tests only — confirm.
9. **D9 — B2/RLS remains separate and not started** — confirm.
10. **D10 — Admin cookies:** can you re-capture an admin session (2 min) at implementation time so the ban/unban click-path QA is complete? (Not blocking — fallback documented in §11.)

## 14. Recommended implementation order

**B1.1** `lib/auth/capabilities.ts` + equality tests → **B1.2** status mapping in `loadUsers` + badge column → **B1.3** `setUserActive` action (guards: role, tenant, self, last-admin) + buttons/confirm → **B1.4** browser QA with the disposable user (+ Regular banner check) → **B1.5** verification report. One commit after review.

## 15. Acceptance checklist

- [ ] Matrix renders and every row is asserted equal to the live code rule (tests)
- [ ] Status column reflects auth ban state; no schema change
- [ ] Deactivate blocks login (live, disposable user); role/offices preserved; reactivate restores login
- [ ] Self-ban and last-admin-ban rejected (tests + guard)
- [ ] Admin/master-only server-side; Regular sees banner only; no service-key value anywhere
- [ ] Create-user + role/office update flows unchanged
- [ ] 377-baseline + new tests green; build+lint green; guard diff: no migrations/policies/RLS/unrelated modules touched
- [ ] Screenshots; QA user disposition per D7; nothing committed; production untouched; no dependency

## 16. Final recommendation

**B1 is ready after your §13 answers** (D1–D4 are the substantive ones; the rest have recommended defaults). **Migration: NOT needed. RLS untouched. Production untouched and deferred.** No blocking decision beyond D2 confirmation.

---

**HARD STOP.** Plan only — no code, no migration, no user touched, no commit, production untouched. B2/D/E/F/G not started. Awaiting owner/auditor review.
