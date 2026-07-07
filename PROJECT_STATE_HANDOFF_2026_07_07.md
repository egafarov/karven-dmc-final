# PROJECT STATE HANDOFF — 7 July 2026

**Purpose:** canonical status snapshot for future Claude / Fable / ChatGPT sessions. Single source of truth for "where the Karven DMC Software project stands" as of this date. Risk tier of the producing order: GREEN (docs only).

---

## 1. Executive summary

- **Stage:** Alpha complete, production hardening (X-series) nearly closed, go-live preparation (P2) in progress. App is MVP-complete and deployed workflow is PR-gated.
- **X9.2B restore-drill: PASS** — production backup restored to a temp project and fully verified read-only (schema, policies, ledger byte-parity).
- **Temp project deleted** after separate explicit owner approval (X9.2B closeout).
- **Production and staging are intact** — verified after deletion: both ACTIVE_HEALTHY, untouched by the drill.
- **Git state:** branch `p0-implementation`, tracked tree clean, HEAD `090da37` "docs: add X9 restore drill report" (ahead 1 of origin at handoff-writing time; this handoff commit makes it ahead 2). Stale git lock debris from the interrupted X9.2B shell session was fully cleaned on 7 July (owner-approved RED-lite cleanup).
- **Next main action:** **PR #4** = X9.2B restore-drill report + this handoff report, via PR-flow with CI green.

## 2. Safety rules (permanent, all future sessions)

- NO production/staging writes without an explicit RED owner order.
- NO SQL / NO migrations without an explicit RED owner order.
- NO RLS / policySpec / moneyWriteSpec changes without an explicit owner order.
- NO direct push to `p0-implementation` — **PR-flow only** (branch protection enforces this).
- NO secrets, DB passwords, connection strings, service role keys, JWTs, tokens, cookies, full bank details, or full IBANs printed anywhere.
- NEVER restore a backup over production or staging. Restore-to-NEW-project only, with triple ref assertion.

## 3. Project refs

| Role | Ref | Notes |
|---|---|---|
| Production Supabase | `urlwatjtibfloefdbizd` | "e.gafarov@gmail.com's Project", ap-southeast-1 |
| Staging Supabase | `gkdevhytpemrziqxzyeq` | `karven-staging` |
| X9.2B temp (DELETED) | `oekakjucmdaorcglgctk` | `karven-restore-drill-tmp`; deleted 7 Jul 2026 with explicit owner approval |

## 4. Git / PR state

- **PR #2 merged:** `ce17710` (docs: X9/P2 reports pack).
- **PR #3 merged:** `8503537` (docs: X9 local hygiene, PR #3).
- **X9.2B report commit:** `090da37` "docs: add X9 restore drill report" (local, not yet pushed).
- **Ahead/behind:** ahead of `origin/p0-implementation` by 2 after this handoff commit (`090da37` + handoff); behind 0. Both go into PR #4.
- **Branch protection on `p0-implementation`:** PR required · `ci` status check required · direct push forbidden · no bypass for anyone.

## 5. X9 status

| Slice | Status |
|---|---|
| X9.1B branch protection / PR-flow | done |
| X9.2A backup readiness preflight | done |
| X9.2B restore-drill | **PASS** |
| X9.2B temp project deletion | done (explicit owner approval) |
| X9.3 untracked file verdicts | done |
| X9.4 local hygiene preflight | done |
| X9.5 hygiene cleanup | done |

- **Remaining owner-side items:** Vercel plan/payment · custom domain.
- **Next technical step:** **PR #4** with the X9.2B report + this handoff report.

## 6. X9.2B restore-drill facts

- Source backup: **06 Jul 2026 18:54:52 UTC** (production daily PHYSICAL backup).
- Temp project: `karven-restore-drill-tmp`, ref `oekakjucmdaorcglgctk` (owner created it manually via dashboard "Restore to new project").
- **Result: PASS.**
- Migration ledger: **60/60**; latest migration: **`0059_itinerary_contribution`**.
- Public RLS policies: **105** (101 old + 4 contribution); old-101 byte-parity proven by reproducing the documented X4.1 fingerprint (`e1e98613…`) and the sentinel qual-md5 (`408a934…`).
- Contribution objects (table + 4 policies + 3 triggers + 5 private functions + read-view RPC): **OK**.
- `tenant_settings.config` jsonb: **OK** (exists, expected structure).
- Writes during drill: **0** (SELECT-only). Row dumps: **0** (counts/metadata only).
- Production/staging: **untouched** (zero queries to those refs during the drill).
- Temp project **deleted after explicit owner approval**; deletion verified via project list; production + staging confirmed alive after deletion.

## 7. P2 status (go-live preparation)

- P2.0 planning closed; P2.0 REV1 owner decisions captured.
- P2.1A settings/brand/numbering preflight: **PASS**.
- P2.1 needs **no new migration** — `tenant_settings.config` jsonb already exists via migration 0052 (`settings_production_config`).
- **P2.1B production config entry is BLOCKED until X9 gates close.**
- **P2.1C partner invoice numbering app-code slice is MANDATORY before the first live invoice.**

## 8. Owner decisions (canonical)

- **AZ:** legal entity INTER SG LLC / brand MICE&Travel.
- **GE:** MICE&Travel / MTI LLC **and** TEMPEL TRAVEL CAUCASUS / TEMPEL TRAVEL CAUCASUS. GE has **no default** brand/legal entity — manual selection per booking.
- **AM:** TEMPEL only; **no MICE&Travel in AM**.
- **Offices:** AZ active · GE sleeping · AM virtual/sleeping · no TR office.
- **Currencies:** USD management reporting; AZN/GEL/AMD local costs; USD/EUR sales.
- **FX:** manual initially; FX snapshot required on documents/calculations.
- **Quotation code style:** `WG-2026AZGEAM-5NH-01`.
- **Invoice style:** `WGN-2706-03`.
- **Invoice sequence:** per-partner only; no annual reset; NOT partner × legal entity.
- Generic `INV-NNNNN` is **not allowed** for live invoices.
- Historical booking = reference only.
- Dry-run should use a future date (e.g. September 2026).
- Default markup = **10%**.
- **Child policy:** 3–11 with bed −10%; 3–11 no bed −20%; 11+ = adult.

## 9. Known gaps / risks

- GE/AM brand validation is not forced yet (manual selection can be forgotten).
- Invoice WGN numbering requires the P2.1C app-code slice **before the first live invoice**.
- Vercel plan/payment/custom domain are still owner-side open items.
- No P2 production writes before X9 close.
- No real users/invites yet — only owner/admin during Alpha.

## 10. Recommended next steps (in order)

1. **PR #4**: include `X9_2B_RESTORE_DRILL_REPORT.md` (commit `090da37`) + `PROJECT_STATE_HANDOFF_2026_07_07.md`; PR-flow only; `ci` PASS required before merge.
2. Final X9 closeout after owner-side Vercel plan/domain decisions.
3. P2.1B production config entry (only after X9 close, by explicit order).
4. P2.1C partner invoice numbering app-code slice — before the first live invoice.

## 11. Safety confirmation (for the order that produced this file)

- No Supabase / Vercel / GitHub remote calls.
- No production/staging access.
- No SQL, no migrations.
- No code / test / CI / RLS / package / .gitignore changes.
- No secrets printed (this file contains only refs, commit hashes, md5 fingerprints of policy definitions, and document numbering styles — none of which are credentials).
- Git was verified healthy before this report was created (locks cleaned by owner-approved RED-lite order, status clean, fsck clean).

---
*Handoff complete. Next session: start from §10.*
