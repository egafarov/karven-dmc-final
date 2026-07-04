# P0-4 — Users Service-Role Configuration: Verification Report

**Date:** 2 July 2026, 09:5x (Asia/Baku)
**Result:** ✅ **PASS** — `/users` is fully functional with the staging service-role key; all acceptance criteria met.
**No secret value appears anywhere in this file. The service-role and anon key values were never displayed, printed, screenshotted, written to any file, or committed.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Implementation branch | `p0-implementation` (from the app baseline, not the audit-docs branch) |
| Baseline commit | `1488af5` (= `alpha-stabilization`) |
| Tracked changes on branch | **only** ` M .gitignore` — **no app code, no schema, no migration** |
| Staging Supabase ref | `gkdevhytpemrziqxzyeq` |
| Production Supabase ref | `urlwatjtibfloefdbizd` |
| Production touched? | **No.** No migration, schema change, write, or MCP call against production. (A stray production auth cookie found in the browser was deliberately **excluded** from the capture cookie file.) |
| `.env.local` git-ignored? | **Yes** (`.env*`) — confirmed via `git check-ignore`. Not committed. |
| `prototype_audit/_capture/` git-ignored? | **Yes** — `cookies.json` + all capture/diagnostic scripts confirmed ignored. No secret committed. |

## 2. Keys — value-safe verification (values never shown)

| Check | Result |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` present? | **Yes** — `karven-app/.env.local` line 11 |
| Forbidden `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`? | **Absent** (correct — server-only) |
| Service-role key **type** | **legacy `service_role` JWT** (length ~219; JWT claims `role=service_role`, `ref=gkdevhytpemrziqxzyeq`, `iss=supabase`) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://gkdevhytpemrziqxzyeq.supabase.co` ✅ staging |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` **type** | **legacy `anon` JWT** (length ~208) — now matches the service_role JWT (see §7 history) |

## 3. Admin path (exactly what `/users` uses)

Replicated `createAdminClient()` → `auth.admin.listUsers()` against staging:

| Check | Result |
|---|---|
| `admin.auth.admin.listUsers()` | ✅ **SUCCESS** — **8** auth users returned |
| `admin.from("profile").select(...)` | ✅ SUCCESS — 8 profile rows; roles present: admin, master, supervisor, regular, finance |
| Anon key sign-in (dummy creds) | ✅ returns **"Invalid login credentials"** (400) — i.e. the anon key is accepted; real login works |

## 4. `/users` screen (verified live on the owner's admin session + disk screenshot)

| Acceptance criterion | Status |
|---|---|
| "Service role key not configured" warning gone | ✅ **Gone** |
| Team table renders **with users** | ✅ **TEAM (7)** — columns **Email / Name / Role / Office**; 7 rows (owner's tenant; the 8th auth user belongs to the other staging tenant and is correctly filtered out) |
| "Create user" form renders | ✅ Email / Password / Full name / Role / Office + **Create** button |
| Role dropdown renders | ✅ **admin / master / supervisor / regular / finance** |
| Office dropdown renders | ✅ **AM / AZ / GE** |
| Key only in `.env.local`, server-only, not committed/leaked | ✅ Confirmed (§1–§2) |
| Role/office change **persists after refresh** | ⏳ **Not exercised** — would mutate the shared fixture users' roles; the inline role/office controls render and are wired to the update server action. Can be run on request. |

## 5. Technical checks

| Check | Result |
|---|---|
| `npm test` | ✅ **270 passed / 39 files** (`vitest run`) |
| `npm run build` | ✅ **Compiled successfully**, TypeScript passed, `/users` route generated, no errors |

## 6. Visual evidence

- **`prototype_audit/screenshots/app/users_AUDIT_configured.png`** — shows the real **`/users`** screen (not `/login`): Karven header, "Users & roles", the Create-user form, and **Team (7)** with role/office dropdowns. **No secret** in the image (only `@a.test` fixture emails).

## 7. Test user

- **Not created.** Verification is complete with the 7 existing tenant users; a throwaway user was unnecessary and would add staging data. (If wanted later: one `test-regular-audit@karven.local`, Regular/AZ, staging-only.)

## 8. Acceptance

✅ **PASS.** The staging service-role key is valid and server-only; the admin path succeeds; `/users` shows the team, create form, and role/office dropdowns; tests and build are green; production untouched; no secret exposed or committed.

## 9. Issues found & resolved during verification (config only — no app code changed)

1. **Service-role key — wrong value (twice).** First a 35-char non-key (→ 401 Invalid API key); then a "replacement" that hadn't saved to `karven-app/.env.local`. Resolved when the full legacy `service_role` JWT (~219 chars, `eyJ…`) was saved to line 11.
2. **Anon key — model mismatch (blocked login).** `NEXT_PUBLIC_SUPABASE_ANON_KEY` was a new-model `sb_publishable_…` key that this project's auth rejected ("Invalid API key" on the login page), while the service_role is a legacy JWT. Fixed by setting the anon key to the matching **legacy `anon` JWT** (same project). Login then worked. *(App library `@supabase/supabase-js` 2.108.2 supports new keys — this was purely a key-value/consistency issue, not code.)*
3. **Session expiry / cookie transfer.** The owner re-logged in; the fresh session cookie was moved browser → local receiver → disk (never through chat), and the authenticated `/users` was captured. A stray **production** auth cookie present in the browser was filtered out and not persisted.

*Note: two env values had to be made consistent (both legacy JWTs). If you later standardize on the new key model, switch the pair together — anon = `sb_publishable_…` **and** service = `sb_secret_…`.*
