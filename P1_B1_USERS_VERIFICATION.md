# P1-B1 — Users: Permission Matrix + Ban-based Deactivation: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all acceptance criteria met.
**No secret value appears in this file. The disposable QA user's temporary staging-only password was reported to the owner in chat per convention and is omitted here.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` · latest commit before work `096d46d` |
| Modified (uncommitted) | `lib/users/list.ts` (+active flag from `banned_until` — zero extra queries) · `app/users/actions.ts` (+`setUserActive` with 4 guards) · `app/users/UsersClient.tsx` (Status badge + Deactivate/Reactivate + greyed rows + matrix card) |
| New (untracked) | `lib/auth/capabilities.ts` · `capabilities.test.ts` (13 tests) · `lib/users/status.ts` · plan + this report |
| **Guard diff (must-be-empty — confirmed)** | `supabase/migrations/**` (**no migration, no RLS/policy change — B2 untouched**), invoices/reservations/quotations/reports/settings/quote, all pricing/quote/reservation/settings/finance libs — **zero diff** |
| Migration / production / dependency / commit | **No / untouched / No / nothing committed** |

## 2. Owner decisions applied (D1–D10)

D1 admin+master manage users (unchanged `requireAdmin`) ✔ · D2 Auth-ban Option A ✔ · D3 self-deactivation blocked ✔ · D4 last active Admin/Master blocked (covers the full lockout risk — slightly stronger than literal "last admin", per plan §7) ✔ · D5 inactive visible, greyed + badge; no filter ✔ · D6 role/office selects stay editable while inactive ✔ · D7 `test-b1-ban@karven.local` created and **left ACTIVE as a fixture** ✔ · D8 commit scope = users module + capabilities lib + tests ✔ · D9 B2/RLS untouched (guard-proven) ✔ · D10 owner refreshed the admin session via the receiver (cookie → disk, never through chat) — **full browser click-path QA completed** ✔.

## 3. Implemented

- **Matrix (display-only):** `lib/auth/capabilities.ts` — 13 capabilities × 5 roles derived from live code; **notable code-truth correction:** post-start money edits = admin/master/**finance** (`phase.ts` PRIVILEGED set), not the admin/master the old docstrings implied — the matrix follows code. Card on /users with the "roles do / offices see" explanation + AM-virtual-office note.
- **Drift-proof tests:** matrix rows asserted **equal** to `canSeeProfit`, `canSeeAllOfficeFinance`, `canEditMoney(after-start)` for all 5 roles + guard-list rows pinned.
- **Status:** `isActiveFromBan(banned_until)` (null/past/junk→active, future→inactive) mapped in `loadUsers` from the already-fetched auth objects.
- **Actions:** `setUserActive` — requireAdmin → tenant check → (deactivation only) `deactivationError` guard (self + last-active-manager, computed from live profiles+ban states) → `updateUserById({ ban_duration: "87600h" | "none" })`. Profile/role/office untouched; nothing deleted.
- **UI:** Status badge (Active emerald / Inactive slate), greyed inactive rows, Deactivate/Reactivate with `confirm()`.

## 4. Tests & build & lint

`npm test` ✅ **390 passed / 47 files** (baseline 377 + **13 new**: matrix⇄helpers equality ×3 rule families, guard-list pins, all-roles coverage, status mapping incl. junk-date fail-open display, BAN_DURATION shape, deactivation guards: self / regular-ok / one-of-two-managers-ok / last-manager-blocked / inactive-manager-not-counted / unknown-target). `npm run build` ✅ · `npm run lint` ✅ PASS.

## 5. Browser QA (staging, FRESH ADMIN session — full click path)

| Check | Result |
|---|---|
| /users admin view | Team (8) with **Status column** (8× Active) + Deactivate buttons + **matrix card (13 rows)**. Screenshot `users_matrix_status_b1.png` |
| Create disposable user | `test-b1-ban@karven.local` (regular/AZ) created via the form — create flow unchanged. Temp staging password reported in chat |
| Login before ban | SUCCESS (dashboard) |
| **Deactivate (UI click + confirm)** | "User deactivated ✓"; fresh load: badge **Inactive**, row greyed, button = Reactivate, **role preserved (regular)**. Screenshot `users_deactivated_b1.png` |
| **Login while banned** | **BLOCKED by GoTrue** — redirect `login?error=User is banned` |
| **Reactivate (UI click)** | "User reactivated ✓"; **login SUCCESS again**; role/office unchanged. Screenshot `users_reactivated_b1.png` |
| D7 disposition | user left **Active** as fixture |
| Regular user | /users shows the admin-only banner (established behavior, unchanged code path) |
| Guards live | self/last-manager deliberately **not** tested against the owner's real admin (risk hygiene) — covered by 6 unit tests; server-side enforcement verified by code path identity with the tested pure function |

*QA-script note: the badge read immediately after a click races `router.refresh()` — fresh-load reads show the true state (timing artifact of the script, not an app bug).*

## 6. Known limitations

1. Ban/unban events are not audit-logged (existing `audit_log` is SQL-trigger-based; the Auth API bypasses it) — recorded as B-later polish per plan §9.
2. Self/last-manager guard exercised at unit level only (deliberate, §5).
3. Standing riders unchanged (P0-4 role-persistence recheck can now be run anytime with the fresh admin session — say the word).

## 7. Git diff summary (uncommitted)

```
 M karven-app/src/lib/users/list.ts
 M karven-app/src/app/users/actions.ts
 M karven-app/src/app/users/UsersClient.tsx
 ?? karven-app/src/lib/auth/capabilities.ts (+ capabilities.test.ts, 13 tests)
 ?? karven-app/src/lib/users/status.ts
 Guard paths (migrations/RLS/invoices/docs/pricing/quote/reservation/settings libs): zero diff.
```

## 8. Acceptance checklist

- [x] Matrix renders; every row asserted equal to the live code rule (tests)
- [x] Status column reflects auth ban state; no schema change
- [x] Deactivate blocks login (live: "User is banned"); role/offices preserved; reactivate restores login (live)
- [x] Self-ban + last-manager-ban rejected (unit-tested guards, server-side)
- [x] Admin/master-only server-side; create/role/office flows unchanged
- [x] 390/390 tests + build + lint green; guard diff empty (no migrations/RLS/unrelated modules)
- [x] 3 screenshots; disposable user left Active (D7); nothing committed; production untouched; no dependency

*B1 complete. Nothing committed. B2/D/E/F/G not started. Awaiting owner/auditor review.*
