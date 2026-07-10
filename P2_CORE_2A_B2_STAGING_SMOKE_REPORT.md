# P2-CORE-2A-B2 — Staging Migration 0062 Apply + Verify — Report

**Slice:** P2-CORE-2A (Constructor as reusable, date-free draft builder — nights/countries/halal)
**Date:** 2026-07-10 (Asia/Baku) · **Session model:** Opus (owner-approved until Fable resets 12 Jul)
**Implementation commit:** `8b82df5e6ee5cb2f26ee0e400c0379d6f3d264b4` · **Base:** `09ce104158ae4ccec593b7751ff049451ae140e3`
**Deep-audit verdict:** READY_FOR_P2_CORE_2A_B2_STAGING_APPLY · migration verdict SAFE_FOR_STAGING_APPLY

## Verdict

### ✅ STAGING_0062_APPLIED_AND_VERIFIED

## 1. Target
Applied only to staging **karven-staging** (ref `gkdevhytpemrziqxzyeq`). Production (ref `urlwatjtibfloefdbizd`) was **never targeted** in any call.

## 2. Migration file identity
`karven-app/supabase/migrations/0062_constructor_reusable_drafts.sql` — 40 lines, 2252 bytes,
SHA-256 `3a4a9627ac9da7867ef3f39a6cbe965fb7149af71e6a5c8ff5e3646ebad73686`, git blob `c7b937184476e63d002909bcefed161e0ab090a4`,
unmodified vs HEAD. Applied SQL was read from this committed file (not reconstructed). 0062 is the correct next number after 0061.

## 3. Pre-apply staging state (read-only)
- Ledger tail: `0059_itinerary_contribution → 0060_partner_invoice_numbering → 0061_core_reservation_truth`; **0062 absent**.
- `itinerary_plan` + `itinerary_plan_item` exist; `start_date`/`end_date` present and **nullable** (since 0048); `nights`/`countries`/`halal` **absent**.
- RLS enabled; 4 office-scoped policies present. No 0048 schema drift.
- Existing data: **1 plan** (date span 2026-11-08→11-11 = 3 nights, max day_no 2) + 6 items.

## 4. Apply result
`apply_migration` (name `0062_constructor_reusable_drafts`, staging) → success.

## 5. Post-apply ledger
Ledger now ends with **`0062_constructor_reusable_drafts`** (version `20260710055707`), appended after 0061.

## 6. Schema verification (`public.itinerary_plan`)

| Column | Type | Nullable | Default | Status |
|---|---|---|---|---|
| nights | integer | YES | null | added |
| countries | text[] | NO | `'{}'` | added |
| halal | boolean | NO | `false` | added |
| start_date | date | YES | null | preserved |
| end_date | date | YES | null | preserved |

`itinerary_plan_item` unchanged — 16 columns, exact 0048 structure (no destructive change).

## 7. Constraints / defaults
- `itinerary_plan_nights_chk` = CHECK (nights IS NULL OR (nights BETWEEN 1 AND 30))
- `itinerary_plan_countries_chk` = CHECK (countries is a subset of the allowed 4-code set)
- `countries` default empty array; `halal` default false.

## 8. RLS / policy verification
`itinerary_plan` RLS enabled; 2 policies (select/write); `itinerary_plan_item` 2 policies. Unchanged by 0062.

## 9. Backfill verification
The 1 existing plan (span 3 nights) → **nights = 3** (backfill step #1 from date span), countries `{}`, halal `false`;
both constraint checks satisfied. No row violates either constraint (bad_nights = 0, bad_countries = 0).

## 10. Controlled DB smoke (transactional, fully rolled back)
A single `DO` block attempted three inserts then aborted via `RAISE`, so **nothing persisted**:
- `nights = 40` → **rejected** by nights check;
- `countries = {XX}` → **rejected** by countries check;
- valid draft (`nights=3, countries={AZ,GE}, halal=true`) → **accepted**.
Post-check: total plans unchanged (1), leftover TEST rows = 0. No staging data created or deleted.

## 11. Advisor findings
- Security: 8 lints, all pre-existing and unrelated to the constructor (invoice counters, itinerary readview function, auth config). None reference `itinerary_plan` or the new columns.
- Performance: DB-wide pre-existing lints only (permissive policies, unindexed FKs, unused indexes). Zero references to `nights`/`countries`/`halal` or the new constraints.
- → 0062 introduced no new advisor finding.

## 12. Confirmations
No production touched (staging ref only) · No push/PR/Preview performed in B2 · No env/Vercel changes ·
No code edits/commits/amends in B2 · No real app data created/updated/deleted (smoke rolled back) ·
No secrets/tokens/DB-URLs/service-role keys printed.

## 13. Next step
B3 = push branch + open PR (base `p0-implementation`) + Vercel Preview + credentialed Preview UI smoke on staging.
B4 = protected merge. Production apply is a separate later step.
