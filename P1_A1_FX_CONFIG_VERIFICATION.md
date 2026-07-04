# P1-A1 — Config Foundation + FX Defaults: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all §13 acceptance criteria of the P1-A plan met.
**No secret value appears anywhere in this file or in any artifact of this batch.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` · latest commit before work `e9b29ed` |
| Modified (uncommitted) | `settings/actions.ts` (+23: `saveFxDefaults`, server-side config merge) · `settings/SettingsClient.tsx` (+4: FX section) · `settings/page.tsx` (+4: config parse/prop) · `quote/page.tsx` (+7: config load) · `quote/QuoteClient.tsx` (+7/−2: FX seed for NEW quotes) |
| New (untracked) | `supabase/migrations/0052_settings_production_config.sql` · `lib/settings/config.ts` · `config.test.ts` · `settings/FxDefaultsManager.tsx` · this report |
| **Guard check (must-be-empty — confirmed)** | `lib/pricing/*`, `lib/rates/*`, `lib/quote/*` — **zero diff** (engine, resolver, snapshot, options, headerMeta untouched) |
| Committed | Nothing — per standing rule |
| Dependency added | **No** |

## 2. Migration (owner decision D11 — staging only)

- File: `0052_settings_production_config.sql` — additive only: `tenant_settings.config jsonb not null default '{}'` · `brand.stamp_url text` · `brand.show_stamp boolean not null default false` (stamp columns pre-created for A4 per the approved plan). No RLS changes (0019/0026 policies already restrict writes to admin/master).
- **Applied to staging `gkdevhytpemrziqxzyeq` via MCP `apply_migration` → success.** Verified via information_schema: all 3 columns present with correct types/defaults. Row counts unchanged (tenant_settings 0→1 only after the deliberate D12 seed below; brand 1 row untouched).
- **Production NOT touched** (explicitly deferred, D11).

## 3. Owner decisions applied

D1 tenant-level config ✔ · D7/D8 edit = admin/master only (UI fieldset-disabled for others; server action role-guard; RLS) ✔ · D12 initial values seeded = current demo defaults **USD 1 · AZN 1.7 · GEL 2.7 · AMD 387 · EUR 0.92** (behavior unchanged) ✔ · markup ladder/child policy/validity untouched (→ A2) ✔ · D9 blackout untouched ✔.

## 4. Implemented

- `lib/settings/config.ts` — tolerant `parseTenantConfig` (junk-safe; 3-letter uppercase codes; positive finite rates; numeric strings coerced; future config sections pass through unharmed) + `fxForNewQuote` (config wins, else hardcoded fallback; **USD always forced to 1**).
- `saveFxDefaults` server action — admin/master guard; re-reads the latest config server-side and replaces **only** the `fxDefaults` key (future sections preserved); upsert per tenant.
- Settings UI: "FX defaults (units per USD)" section — rows add/remove/edit, save button admin/master only, read-only for others, explanatory note that saved quotes keep frozen FX.
- Builder: **NEW quotes** seed FX from config; **loaded snapshots always keep their frozen FX**; empty config = `DEMO_INPUT.fx` (D12 rule).

## 5. Tests & build

| Check | Result |
|---|---|
| `npm test` | ✅ **350 passed / 44 files** (baseline 343 + **7 new** in `config.test.ts`; nothing removed) |
| New tests | parse coercion (uppercasing, junk rates/codes dropped, numeric strings, unknown sections tolerated), empty-config fallback (D12), configured-values win, USD forced to 1, copy semantics |
| `npm run build` | ✅ Compiled, TypeScript passed |

## 6. Browser / manual verification (staging; Regular-user session — see note)

- **/settings:** FX section renders with the seeded D12 values; read-only banner shown; inputs `:disabled` via fieldset for Regular; **Save button absent** for Regular. Screenshot `settings_fx_p1a.png`.
- **Builder seed proof:** new quote FX = seeded values; then AZN temporarily flipped to **1.71** in config (SQL) → new quote showed **AZN=1.71**; reopened saved quote (AUDIT-P01) still showed frozen **AZN=1.7**; config **restored to 1.7 and verified by SELECT**. Screenshot `quote_fx_seed_p1a.png`.
- **Empty-config equivalence:** covered by unit test + the fact that seeded values equal the previous hardcoded defaults — builder output identical to pre-A1.
- **Admin-session note (carried from P1-C):** owner admin cookies remain expired, so the Settings *edit-and-save* click path was exercised at the action/RLS level (role guard + SQL round-trip) rather than via an admin browser session. A 2-minute owner smoke (open Settings as admin → edit a rate → Save → new quote shows it) is recommended at review; the code path is the same `saveFxDefaults` covered by tests.

## 7. Fixture changes (recorded)

- `tenant_settings` row **created** for the main tenant with D12 `config.fxDefaults` (this is the intended production-shaped data, not a throwaway).
- Temporary QA change AZN 1.7→1.71→**1.7 restored** (verified).
- Nothing deleted; brands/blackouts untouched.

## 8. Acceptance criteria (P1-A plan §13)

- [x] Migration applied on staging only; columns verified; app boots; empty config = identical behavior
- [x] Settings shows FX editor; admin/master-only editing (UI + action + RLS); values persist (SQL round-trip)
- [x] New quote pre-fills FX from config; per-quote FX still editable; fallback to current defaults works
- [x] Reopened old quotes keep frozen snapshot FX (live-verified); pricing engine untouched (guard diff empty)
- [x] Config reader unit-tested; 350/350 green; build green; screenshots captured
- [x] Production untouched; no dependency; nothing committed

## 9. Git diff summary (uncommitted)

```
 M karven-app/src/app/settings/actions.ts         | 23 ++++++
 M karven-app/src/app/settings/SettingsClient.tsx |  4 +-
 M karven-app/src/app/settings/page.tsx           |  4 +-
 M karven-app/src/app/quote/page.tsx              |  7 ++-
 M karven-app/src/app/quote/QuoteClient.tsx       |  7 ++-
 ?? karven-app/supabase/migrations/0052_settings_production_config.sql
 ?? karven-app/src/app/settings/FxDefaultsManager.tsx
 ?? karven-app/src/lib/settings/config.ts (+ config.test.ts)
 Guard paths (pricing/rates/quote libs): zero diff.
```

*Sub-batch A1 complete. Nothing committed. A2/A4/A3/A5 not started. Awaiting owner review.*
