# P2-CORE-1-B2 — Staging Migration Apply + Smoke Report

**Slice:** P2-CORE-1 (Batch 0 — reservation "truth" fields / group lifecycle)
**Date:** 2026-07-09, 17:44 Asia/Baku (migration applied 13:44:38 UTC)
**Session model:** Opus (owner-approved until Fable's limit resets 12 Jul)
**Repo:** `C:\DMC SOFT\DMC SOFTWARE`
**Branch:** `feat/p2-core-1-reservation-truth`
**HEAD:** `f611d836743f021827655c334d8e7b3bf3b9e33d` (local, not pushed)
**Migration:** `karven-app/supabase/migrations/0061_core_reservation_truth.sql` (3735 bytes, SHA-256 `4E0C5287A700761D7694846D93B08206C44BF46084096249BB988B08CF7F0A7B`)
**Staging Supabase:** `gkdevhytpemrziqxzyeq` (**karven-staging**)
**Production Supabase:** `urlwatjtibfloefdbizd` — **NOT touched**

---

## 1. Conflict check

No conflicts. Verified before starting work:

- **Model:** Owner explicitly approved Opus for this task until Fable's limit resets on 12 Jul; matches project memory `opus-until-2026-07-12`. Session runs on Opus. Proceeded and reported the model, per that approval.
- **Task scope:** "Apply 0061 to staging + smoke" matches the recorded next step in memory `p2-core-1-implemented` (`next = CORE-1-B2 staging apply + smoke`).
- **Git-ops-host-only** (memory): all git ran on the host via Desktop Commander; no git in the sandbox VM.
- **Boundaries honored:** staging only; production ref never used; no push / PR / deploy; no implementation/test/CI/RLS/.gitignore edits; only one report committed.

## 2. Host / repo hard preflight

All 9 hard-preflight checks passed **before** any Supabase write (host git via Desktop Commander):

| # | Check | Required | Observed | Result |
|---|-------|----------|----------|--------|
| 1 | Branch | `feat/p2-core-1-reservation-truth` | same | ✅ |
| 2 | HEAD | `f611d836743f021827655c334d8e7b3bf3b9e33d` | same | ✅ |
| 3 | Tracked tree clean | yes | `git status --porcelain -uno` empty | ✅ |
| 4 | No git locks | yes | no `*.lock` under `.git` | ✅ |
| 5 | Migration file readable / size | yes / 3735 B | readable, 3735 B | ✅ |
| 6 | Migration SHA-256 | `4E0C…F0A7B` | `4E0C…F0A7B` | ✅ |
| 7 | Staging target | `gkdevhytpemrziqxzyeq` | = `karven-staging` | ✅ |
| 8 | Production ref not used | `urlwatjtibfloefdbizd` unused | never referenced | ✅ |
| 9 | 0061 not already on staging | absent | ledger ended at `0060_partner_invoice_numbering` | ✅ |

Untracked artifacts present at repo root (`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`) were left untouched and were **not** staged for commit.

## 3. Staging target confirmation

`list_projects` confirmed the target ref `gkdevhytpemrziqxzyeq` is named **karven-staging** (region ap-southeast-1, Postgres 17, ACTIVE_HEALTHY). All migration and SQL calls in this run used this ref exclusively.

## 4. Production untouched

Production ref `urlwatjtibfloefdbizd` ("e.gafarov@gmail.com's Project") was **never** used in any migration, SQL, or advisor call. No connection, read, or write was made to production. It appeared only in read-only `list_projects` metadata for identity confirmation.

## 5. Migration apply result

- **Method:** exact SQL read from disk (Desktop Commander, verified SHA-256), applied with Supabase `apply_migration(project_id = gkdevhytpemrziqxzyeq, name = "0061_core_reservation_truth")`. SQL was **not** reconstructed from memory.
- **Result:** `{ "success": true }`.
- **Ledger entry:** `0061_core_reservation_truth`, version `20260709134438`. Ledger tail is now `0061 → 0060 → 0059`.
- Migration is additive and idempotent (`add column if not exists` + `if not exists` constraint guards); no data backfill, no RLS/status/enum changes.

## 6. Schema verification (staging, read-only)

| Verify item | Expected | Observed | Result |
|---|---|---|---|
| Ledger includes 0061 | present | version `20260709134438` | ✅ |
| New truth columns | 14 | all 14 present, correct types/nullability | ✅ |
| `end_date` reused, not duplicated | 1 column | count = 1 (`date`); `start_date` count = 1 | ✅ |
| `rooming_status` CHECK | not_received/partial/received/sent_to_hotel | exactly those 4 | ✅ |
| `sales_stage` CHECK | 6 stages | quote_sent/partner_interested/rooms_held_on_sale/adjusting/rooming_received/sales_closed | ✅ |
| Non-negative CHECK | 6 int cols ≥ 0 or null | `reservation_truth_nonneg_chk` covers all 6 | ✅ |
| `room_mix` default | object w/ SNGL,DBL,TWN,DBL_EXB,TRPL,Other = 0 | all 6 keys, `_object_chk` present | ✅ |
| `block_log` default | `[]` | `'[]'::jsonb`, `_array_chk` present | ✅ |
| Reservation status machine unchanged | option/confirmed/in_operation/completed/cancelled/archived | `reservation_status_check` intact | ✅ |
| Invoice numbering (0060) intact | counter table + RLS deny-all + 4 fns + 2 triggers | all present; counter RLS on, 0 policies | ✅ |

## 7. Smoke path used

**Path B — controlled DB-level smoke against staging.**

Rationale: the implementation branch is local and **not pushed / not deployed**, and deploying solely to run smoke is out of scope for B2. No pre-existing safe local app-against-staging environment was available. The conversion / fallback / duration behaviors live in app-layer code (`src/lib/reservation/truth.ts` — `buildTruthOnConvert`, `paxDisplay`, `durationNights` — plus the `convertToReservation` server action and TruthPanel) and are already covered by the local unit suite (800/800). Those code paths were therefore **not re-exercised** against staging; the DB-level smoke exercises the real staging Postgres schema, constraints, and defaults.

All active write-smoke was performed inside **session-local TEMP tables** (`LIKE public.reservation INCLUDING ALL`), so no real staging row was inserted, updated, or deleted, and no audit-log rows were produced.

## 8. Smoke test results

DB-level results (staging Postgres, TEMP-table probe):

| Test | What it checks | Result |
|---|---|---|
| A — valid truth edit + readback | selected_tier_*, expected_*, actual_*, sales_stage, rooming_status, held/released notes, room_mix counts saved & read back | ✅ pass |
| B — negative pax rejected | `actual_pax = -1` → `reservation_truth_nonneg_chk` | ✅ rejected |
| C — invalid rooming_status | `'foo'` → `reservation_rooming_status_chk` | ✅ rejected |
| D — invalid sales_stage | `'bar'` → `reservation_sales_stage_chk` | ✅ rejected |
| E — non-object room_mix | `'[]'::jsonb` → `reservation_room_mix_object_chk` | ✅ rejected |
| F — non-array block_log | `'{}'::jsonb` → `reservation_block_log_array_chk` | ✅ rejected |
| G — defaults on insert | omit truth cols → not_received / quote_sent / `[]` / zeroed room_mix | ✅ pass |
| H — duration = nights | 17 Jul → 20 Jul = **3 nights** (not days) | ✅ pass |
| I — without selected tier | selected_tier_* stay **NULL** | ✅ pass |

Mapping to the owner's 7 smoke requirements:

1. **Convert WITH selected tier** — DB: tier columns accept & read back (A). Conversion logic that copies the selected tier and never silently picks the first tier = unit-tested (`buildTruthOnConvert`, index validated vs own snapshot). Not re-run on staging (branch not deployed).
2. **Convert WITHOUT selected tier** — DB: selected_tier_* remain NULL (I). "not selected" placeholder display = unit-tested (`paxDisplay`). Not re-run on staging.
3. **Truth-panel edits** — ✅ directly verified on staging schema (A): expected pax/foc, sales_stage, held_rooms_summary, rooming_status, actual pax/foc, room_mix counts, released_rooms_note all round-trip.
4. **Duration = nights** — ✅ verified on staging (H) and in recon (17→20 Jul = 3).
5. **Pax fallback priority** (actual → expected → tier → "PAX not selected") — app-layer, unit-tested (`paxDisplay`); card/voucher/guide-sheet rendering not re-run on staging (branch not deployed).
6. **Constraint checks** — ✅ all rejected on staging (B–F).
7. **Regression** — ✅ status machine unchanged; invoice numbering (0060) intact; quotation/reservation numbering unaffected (0061 touches only reservation truth columns/constraints, no numbering objects); supplier checklist table absent; no Constructor/QB import; no Final Itinerary rebuild.

## 9. Test data created and cleanup status

- **Real staging data created: none.** Every write went to session-local TEMP tables (`_probe`, `_res`), which do not touch base tables and auto-drop with the session; they were also explicitly dropped.
- **Isolation proof:** after smoke, `public.reservation` still holds **10** rows (unchanged) and contains **0** rows with a `ZZTEST%` code — the probe's synthetic rows never reached the real table.
- No audit-log rows were generated (TEMP tables carry no triggers). Nothing to clean up on real tables; no real/fixture data was modified or deleted.

## 10. Issues found

**No blockers.** Migration applied cleanly; all schema and constraint checks passed; no regressions.

Security advisors (post-DDL, read-only) — **0061 introduced no new findings.** All returned lints pre-date this slice and are unrelated:

- `rls_enabled_no_policy` on `public.invoice_counter` (0038) and `public.partner_invoice_counter` (0060) — **INFO, by design**: these are deny-all counter tables (RLS on, zero policies on purpose; only SECURITY DEFINER numbering functions touch them).
- `function_search_path_mutable` WARN on `private.jsonb_has_money_key` and `private.itinerary_contribution_touch` — pre-existing (earlier migrations).
- `anon`/`authenticated` executable SECURITY DEFINER WARN on `public.get_itinerary_readview` — pre-existing (0059).
- `auth_leaked_password_protection` WARN — Auth config, unrelated to DB.

These pre-existing WARNs are outside B2 scope and are noted here for tracking only; no change was made to them.

## 11. No secrets printed

No passwords, hashes, tokens, cookies, service keys, DB connection strings, bank values, full IBANs, or other secrets were printed in this report or in the session output. The migration SQL body was applied from disk but is not reproduced here.

## 12. No push / PR / deploy

No `git push`, no pull request, no deploy, and no edge-function deployment were performed. The only git write is the single commit of **this report** on the local branch `feat/p2-core-1-reservation-truth`.

## 13. Final verdict

**READY_FOR_P2_CORE_1_B3_PUSH_PR**

Migration 0061 is applied and verified on staging; all DB-level constraints, defaults, and regression checks pass; the app-layer logic is covered by the 800/800 local unit suite. No code fix is required.

## 14. Next recommendation

Proceed to **P2-CORE-1-B3**: push `feat/p2-core-1-reservation-truth` and open the PR (owner-approved push step). After the branch is deployed to a staging app environment, run the remaining **app/UI-level** smoke that could not be exercised at DB level in B2 — specifically: (1) quote→reservation conversion with a non-first selected tier, (2) conversion with tier deferred showing the "PAX not selected" placeholder (never 40+1), and (5) the pax fallback chain as rendered on the reservation card, voucher, and guide-sheet. Production apply of 0061 should follow only after B3 sign-off, as a separate approved step.
