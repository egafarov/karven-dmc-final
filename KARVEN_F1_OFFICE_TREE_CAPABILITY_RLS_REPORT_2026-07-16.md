# KARVEN F1 - Office-Tree Capability & RLS Foundation

**Date:** 2026-07-16 · **Risk tier:** RED (schema / recursive hierarchy / SQL security / RLS)
**Verdict:** `F1_OFFICE_TREE_SCOPE_FOUNDATION_COMPLETE`

## 1. Exact base and preflight

- Repository `C:\DMC SOFT\DMC SOFTWARE`; branch **`feat/f1-office-tree-capability-rls`** from **`12e3614`** (verified exact; chain `12e3614 ← 6d57bfd ← 72d4f41 ← 2aeca10 ← 82d549a` intact; nothing staged; tracked worktree clean; protected artifacts + pre-existing untracked docs preserved; `:3000` free after reboot - dev server not needed for F1).
- Implementation commit **`ea9b80b`** (7 files, +945/−11); documentation commit **(this one)**.
- No push / PR / merge / deploy; staging & production untouched; local disposable DB only.

## 2. Discovery inventory (read-only, §1 of the prompt)

| Concern | Current implementation | Gap | F1 solution |
|---|---|---|---|
| Office hierarchy | `office.parent_office_id` exists since 0001 (AM→GE seeded, depth 1) | No index; no cycle/self/cross-tenant guards; FK implicit NO ACTION | Reuse the existing relation; add partial index, explicit `ON DELETE RESTRICT`, CHECK + guard trigger. No closure table |
| SQL scope helpers | `private.auth_can_see_office` (0032) / `auth_can_manage_office` (0033) - **one level** (direct children); supervisor exact-office | Contradicts ROLE-002/003/004 (full tree) | Rewrite helper **bodies** (same signatures); add `office_subtree_ids(root)` + `auth_accessible_office_ids()` |
| Policy plumbing | ~40 policies across 0032/0033/0053/0055-0058/0059/0064 call the two helpers - a single chokepoint | - | Helper-body upgrade lifts every consumer at once; predicates stay byte-identical |
| Contradictory policies | `office_write` = admin+master (INF-003 breach; server action already admin-only); `profile_self` = master/finance read EVERY tenant profile | 2 policies | Rewritten in 0066 (within the ≤6 limit) |
| Role storage | `profile.role` CHECK ('admin','master','supervisor','regular','finance'); role read via SECURITY DEFINER from profile; **no JWT role claims; никогда из клиента** | - | Reused as-is |
| Admin & office | 0011 backfilled admins to AZ; helpers grant admin by role | - | Admin global with NULL office proven (no fake id) |
| TS capability layer | Only display matrix (`capabilities.ts`) + profit gates (`visibility.ts`); `reports/page.tsx` duplicates one-level child logic | No authoritative office-tree TS layer | New pure `lib/auth/officeScope.ts`; Reports adoption deferred to S10 |
| Current-user loader | `lib/supabase/actionContext.ts` reads own profile (tenant/office/role) | - | Unchanged; consumers later |
| DB test infra | None (vitest node only; no config.toml, no Docker before F1) | No way to verify RED migration | Docker Desktop + WSL2 installed (owner); `npx supabase` scratch project OUTSIDE the repo (`C:\DMC SOFT\f1-localdb`); repo gains `supabase/tests/f1_office_tree_matrix.sql` |
| Pinned specs | `policySpec.ts/.test.ts` pin quals byte-exact + helper semantics | 2 quals + docs change | Updated deliberately per that file's own protocol |

Feasibility: safe model = **reuse the existing nullable self-reference**; existing offices remain roots; no destructive backfill; migration count = **1**; RLS adoption boundary = helpers + exactly 2 foundational policies (`MIGRATE_IN_F1`), everything business-specific = `DEFER_TO_CONSUMER_SLICE`.

## 3. Chosen hierarchy design + migration safety

Narrowest safe model: keep `office.parent_office_id uuid references office(id)`, now with partial index `office_parent_office_id_idx (where parent_office_id is not null)`, explicit **`ON DELETE RESTRICT`** (drop/re-add of the auto-named FK, verified on the local DB), `office_no_self_parent` CHECK, and a SECURITY DEFINER **`private.office_parent_guard()`** BEFORE trigger (insert/update of `parent_office_id, tenant_id`) rejecting: self-parent (`OFFICE_SELF_PARENT`), cycles via ancestor walk with depth cap 64 (`OFFICE_PARENT_CYCLE` / `OFFICE_TREE_TOO_DEEP`), cross-tenant parents (`OFFICE_PARENT_CROSS_TENANT`), and tenant moves that would orphan children cross-tenant (`OFFICE_CHILDREN_CROSS_TENANT`).

Migration safety: number 0066 = next in sequence; no later migration depends on the changed objects' internals (helpers are called by name; policies recreated by name); existing rows valid (seeds have no self-parents/cycles - proven by fresh apply); no backfill; constraints validated against current data during apply; applied ONLY through the supabase migration ledger (`supabase db reset`), never ad-hoc; no secrets/project ids embedded (secret scan clean). Rollback block documented in the migration header (restore 0032/0033 bodies + 0003 policies + drop new objects). Roll-forward risk: LOW - helper semantics widen scope for master/finance (children→descendants; currently no grandchildren exist in seeds, so behavior is IDENTICAL on current data) and supervisor (exact→tree; canonical ROLE-004).

## 4. SQL scope-helper API (all SECURITY DEFINER, `search_path` pinned, STABLE)

```sql
private.office_subtree_ids(p_root uuid) returns setof uuid   -- root + ALL descendants; tenant-bounded;
                                                             -- cycle-safe (path array); depth ≤ 64
private.auth_accessible_office_ids() returns setof uuid      -- admin → all tenant offices;
                                                             -- master/finance/supervisor → own subtree;
                                                             -- regular → exact office; else empty
private.auth_can_see_office(target uuid) returns boolean     -- admin | own office (known roles) |
                                                             -- tree (master/finance/supervisor)
private.auth_can_manage_office(target uuid) returns boolean  -- admin | own office (known roles) |
                                                             -- tree (master/supervisor — minus finance)
private.office_parent_guard() returns trigger                -- hierarchy integrity (see §3)
```

Security: `auth.uid()` is the only identity authority (role/office resolved from `profile` inside SECURITY DEFINER; never a caller argument); no dynamic SQL; new functions granted EXECUTE to `authenticated` only; helpers bypass RLS by definer design → no recursive policy loop; unknown role / null office → no access (no global fallback).

## 5. TypeScript capability API (pure; `src/lib/auth/officeScope.ts`)

```ts
officeScopeKind(role) → "global" | "office_tree" | "exact_office" | "none"   // single canonical mapping
officeSubtreeIds(offices, rootId) → readonly string[]   // root-first BFS; tenant-bounded; cycle-safe; ≤64
isOfficeInTree(offices, rootId, targetId) → boolean
accessibleOfficeIds(user, offices) → readonly string[]  // mirrors auth_accessible_office_ids()
canAccessOffice(user, offices, targetId) → boolean      // mirrors auth_can_see_office
canManageOffice(user, offices, targetId) → boolean      // mirrors auth_can_manage_office
```

No DB I/O, no React/Supabase imports, deterministic, никогда не мутирует вход (frozen-input test), malformed graphs terminate finite. Existing APIs (`capabilities.ts`, `visibility.ts`) preserved untouched - officeScope is additive.

## 6. Exact manifest (7 product/test files in `ea9b80b`)

1. `karven-app/supabase/migrations/0066_office_tree_scope.sql` (+168) - the ONE migration
2. `karven-app/supabase/tests/f1_office_tree_matrix.sql` (+367) - disposable-DB role-matrix suite
3. `karven-app/src/lib/auth/officeScope.ts` (+139) - pure capability layer
4. `karven-app/src/lib/auth/officeScopeFixtures.ts` (+91) - shared TS↔SQL fixtures
5. `karven-app/src/lib/auth/officeScope.test.ts` (+148, 86 tests) - matrix + edge cases + SQL parity pins
6. `karven-app/src/lib/db/policySpec.ts` (±35) - byte-exact new quals + helper semantics (deliberate)
7. `karven-app/src/lib/db/policySpec.test.ts` (±8) - office admin-only pin

RLS adoption boundary: `MIGRATE_IN_F1` = helper bodies + `office_write` + `profile_self` (2 policies ≤ 6; 1 migration ≤ 1). `DEFER_TO_CONSUMER_SLICE` = every pricing/finance/Costing/Constructor/ownership/Invoice/document policy (G2/G3 residuals stay owner-gated), Reports office filter (S10), user-management office assignment (S12/S13), reservation_note AMF branch, audit_log G3, catalogues G4, blackout G5.

## 7. Role-matrix evidence (local disposable DB, real `authenticated` role + auth.uid() fixtures)

Graph: T1: Root A ├ Child A1 ─ Grandchild A1a ├ Child A2; Root B ─ Child B1 · T2: Root C ─ C1.

| Layer | Assertions | Result |
|---|---|---|
| Helper matrix (`can_see`/`can_manage`) | 72 (9 users × 8 offices) | **PASS** |
| `auth_accessible_office_ids()` sets | 9 users | **PASS** |
| Row-level SELECT (reservation) | 9 users (6/4/2/2/2/1/0/0/2) | **PASS** |
| Row-level WRITE probes | 8 (master tree-write incl. grandchild; finance own-office only; supervisor tree; regular exact; cross-tenant 0) | **PASS** |
| Profile visibility | 7 users (admin 8; master@RA 5; master/finance@A1 4; supervisor/regular self-only; T2 self-only) | **PASS** |
| Office writes (INF-003) | master 0 rows; supervisor 0; admin 1 | **PASS** |
| Hierarchy integrity | self-parent / direct cycle / multi-level cycle / cross-tenant parent / cross-tenant child move / unknown role → all rejected (23514); parent delete RESTRICT (23503); child-first delete ok | **PASS** |
| Malformed legacy data | manufactured M1⇄M2 cycle: traversal terminates finite (2), unrelated trees unaffected | **PASS** |

Key canonical proofs: **Admin** works global with a NULL office and still gets ZERO cross-tenant rows; **Master@Child A1 cannot see the parent Root A or sibling A2**; **Regular does NOT inherit the A1a descendant**; **null-office non-admin gets nothing; unknown roles cannot exist (CHECK) and map to `none` in TS**; ownership metadata plays no role in scope.

## 8. TS↔SQL parity

The SAME 72-row matrix + accessible sets pass in `officeScope.test.ts` (TS layer) and in the SQL suite (DB layer). Mechanical sync: the TS test string-pins every matrix tuple `('user','OFFICE',see,manage)`, every user uid binding, every office fixture line (id/tenant/parent) and every expected accessible array into `f1_office_tree_matrix.sql` - the two sides cannot drift silently. It also pins that the SQL suite is single-transaction + ROLLBACK (disposable-only).

## 9. Local disposable DB evidence + no-staging proof

Owner installed Docker Desktop + WSL2 (path A). `npx supabase` scratch project at `C:\DMC SOFT\f1-localdb` (OUTSIDE the repo; the repo gains no config.toml). `supabase db reset` applied the FULL chain **0001→0066 to a fresh disposable DB, exit 0** - that single run proves fresh-DB apply AND over-current-chain apply, via the normal migration ledger only. Postgres image supabase/postgres:17.6.1.143, container `supabase_db_f1-localdb` on :54322. RLS enabled and ENFORCED (probes ran under `set local role authenticated`). The matrix suite runs in ONE transaction and ROLLS BACK - the DB is left unchanged. **No staging/production connection was ever made; the project was never linked; nothing was pushed or deployed.** Local-image quirk documented: this image grants client roles no CRUD on migration-created tables (hosted projects do via default privileges) - the suite grants CRUD inside the rolled-back transaction so probes exercise RLS, not missing table grants.

## 10. Existing-policy regression scan (§6)

Corrected in F1: one-level tree model (→ full descendants); supervisor exact-office (→ tree, ROLE-004); `office_write` admin+master (→ admin-only, INF-003); `profile_self` tenant-wide master/finance (→ tree). Deferred to NAMED slices: Reports one-level office filter (S10 consumer); user-management office-assignment breadth via service key (S12/S13; server actions out of F1 scope); `reservation_note` AMF tenant-wide branch (note-visibility consumer); `audit_log` G3 (D11); shared catalogues G4 (BY DESIGN, D11); blackout G5 (accepted). Not access decisions: `capabilities.ts` display matrix; pure calc modules. **No unexplained contradictory occurrence remains.**

## 11. Gates

- Vitest: **98 files / 1541 tests passed** (baseline 1455 not weakened; +86 new).
- ESLint: **23 problems (0 errors, 23 warnings)** - identical pre-existing set; 0 in new files.
- `next build`: **Compiled successfully; TypeScript 0 errors** (exit 0).
- `git diff --cached --check`: clean (exit 0). Secret scan on staged diff: **no matches**.
- Protected artifacts `.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`: untouched.

## 12. Six reviewer verdicts

| Lane | Focus | Verdict |
|---|---|---|
| A | Schema & migration safety (FK/index/cycles/tenant/deletion/order/non-destructive) | **PASS** |
| B | SQL security & RLS (definer+search_path, grants, auth.uid(), no recursion, no bypass, no fallback) | **PASS** |
| C | Canonical role matrix (ROLE-001…005 + null/unknown + no ownership expansion) | **PASS** |
| D | TS/SQL parity (equivalent results, mechanical pins) | **PASS** |
| E | Scope restraint & regression (7 files; 101 policies preserved, 2 rewritten; no business change) | **PASS** |
| F | Future-consumer suitability (S3/S1/S6b/c/F5/S10/S12/S13 без второй модели дерева) | **PASS** |

## 13. Runtime rationale + Decision-ID statuses + deferred work

No browser/visual runtime applies - F1 changes no UI; the required runtime evidence is DATABASE-level and was produced on the disposable DB (§7/§9). **ROLE-001→VERIFIED_DONE, ROLE-002→VERIFIED_DONE, ROLE-003→VERIFIED_DONE, ROLE-004→VERIFIED_DONE, ROLE-005→VERIFIED_DONE; ROLE-006→IMPLEMENTING; INF-003 remains ASSISTANT_INFERRED_WORKING.** Business-table RLS is NOT claimed complete. Deferred consumer work: staging apply + staging pg_policies re-audit (next audit slice folds verbatim quals + totals); S4/S7 document consumers; S10 Reports officeScope adoption; S12/S13 user-management scoping; ROLE-006 Booking item-level enforcement; G2/G3 residuals (owner-gated).

---

**Final verdict:** `F1_OFFICE_TREE_SCOPE_FOUNDATION_COMPLETE`
