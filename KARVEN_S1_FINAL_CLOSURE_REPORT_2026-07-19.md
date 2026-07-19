# KARVEN S1 — Final Closure Report (Partner Geography & Payment Model)

**Actual closure date:** 2026-07-19
**Verdict:** `S1_PARTNER_GEOGRAPHY_PAYMENT_VERIFIED_DONE`

> Кратко (RU): срез **S1 — Partner geography & payment model** закрыт. LEG-001/002/003/004 →
> **VERIFIED_DONE**, LEG-005 остаётся **DEFERRED_V2**. Основание: закоммиченный код до `18bdc82`,
> чистая локальная цепочка `0001→0071`, 4 SQL-матрицы, 1683/1683 теста, lint/build, применённые на
> staging миграции `0069/0070/0071`, аутентифицированный desktop-runtime на staging, реальный
> 375px-проход, owner-принятые advisor-решения и закрытие целевых находок `0071`, неизменные
> бизнес-fingerprint'ы. Это **документационное** закрытие: production НЕ развёрнут, push/PR/merge НЕТ.

---

## 1. Title and actual closure date
Karven slice **S1 — Partner geography & payment model**. Final documentation closure: **2026-07-19**.

## 2. Task authority
Executed under the LOCKED owner prompt *"Final S1 Documentation Closure and Canonical Ledger Commit."* Documentation-only: update the single canonical ledger (LEG-001…004 → VERIFIED_DONE, LEG-005 → DEFERRED_V2), create this report, one docs-only commit of exactly two files, external checksum manifest. No source/migration/SQL/staging/production/runtime/push/PR/merge/deploy.

## 3. Decision IDs
- **LEG-001** — controlled Partner geography (Country/City/Languages, missing-city request workflow, Source-market removed).
- **LEG-002** — controlled payment terms; timing vs method separated.
- **LEG-003** — payment-term behaviors (Full prepayment / Upon-arrival default Cash / 50-50 / Credit anchored to return-home date).
- **LEG-004** — separate nullable Return-home date; never derived from local `end_date`; audited.
- **LEG-005** — DEFERRED_V2 (release-deadline-based payment with real hotel release-date logic — not implemented; not faked).

## 4. Branch
`feat/s1-partner-geography-payment`.

## 5. Technical HEAD before this documentation commit
`18bdc82750f3d24652be748adeab6ee31390f650` (message `fix: harden S1 city request advisor findings`).

## 6. Complete implementation commit chain
```
99e4524  docs: verify pax tier hierarchy            (S3 base — parent of S1 chain)
5644476  feat: add controlled partner geography     (0069)
89a8bd1  feat: add payment terms and return-home schedules (0070)
0c1321e  test: gate matrices on deploy-target ACL baseline
9118690  fix: harden S1 geography and payment invariants
18bdc82  fix: harden S1 city request advisor findings (0071)   ← HEAD
```
No commit was created for the staging-apply task; this documentation closure adds exactly one further `docs:` commit (see the accompanying commit SHA in the checksum manifest).

## 7. Exact changed implementation domains
Partner geography (controlled Country/City catalogues, missing-city request RPC lifecycle with Admin-global / Master-tree approval, controlled Languages multi-select, Source-market removed); partner payment policy (controlled terms + separate method, canonical storage, deterministic legacy backfill with evidence table); reservation payment snapshot + separate nullable Return-home date with audit + mixed-update guard; S1 RLS/RPC/audit controls; and the `0071` advisor hardening (two covering FK indexes + initplan-safe `city_request_select`). No pricing engine, Costing, Constructor, ownership, or document-renderer change.

## 8. Migrations 0069, 0070, 0071
- `0069_partner_geography_reference.sql` — geography foundation (LEG-001).
- `0070_partner_payment_return_home.sql` — payment terms + return-home (LEG-002/003/004).
- `0071_s1_advisor_hardening.sql` — 2 indexes + initplan-safe policy; SHA-256 `C69A92411A39D05B55209352211F9798E80BAB6DBA3A20A4AA7C19B7B79C587F`, 1315 bytes, git blob OID `2400150c1a6f11128abf31ccd160c0ca33a1896e`.

## 9. Actual staging apply timestamps / ledger versions
- `0069` applied 2026-07-17, staging ledger version `20260717135133`.
- `0070` applied 2026-07-17, staging ledger version `20260717141530`.
- `0071` applied **2026-07-19 12:51:26 UTC**, staging ledger version **`20260719125126`** (note: the `0071` staging-apply report filename carries `2026-07-18`, but the apply itself occurred 2026-07-19 — both facts recorded truthfully; old evidence files were not renamed).

## 10. Local clean-reset evidence
`supabase db reset` on the disposable local harness applied migrations `0001 → 0071` in order with no error; ledger tail `…0068, 0069, 0070, 0071` with exactly one `0071`. No out-of-band SQL, no hotfix, no skipped/edited historical migration.

## 11. All four matrix results (post clean reset)
`f1_office_tree_matrix.sql` PASS · `s3_pax_tier_matrix.sql` PASS · `s1_geo_matrix.sql` (incl. the 0071 §9 index/policy/visibility-parity section) PASS · `s1_payment_matrix.sql` PASS. Each is one transaction with final rollback (database left unchanged).

## 12. Vitest / lint / build evidence
Vitest **1683/1683 across 107 files**; ESLint **0 errors** (23 pre-existing warnings, unchanged); `next build` **compiled successfully, TypeScript 0 errors**. (Not re-run in this documentation task — current repo state matches HEAD `18bdc82`, giving no reason to doubt the accepted evidence.)

## 13. Staging ledger final state
`karven-staging` (`gkdevhytpemrziqxzyeq`): ledger total 38; tail **`0068 → 0069 → 0070 → 0071`**; exactly one each of `0069`, `0070`, `0071`; no unknown migration after `0071`.

## 14. Staging counts and fingerprints
Counts: Partners **2**, Quotations **14**, Reservations **12**, City **0**, City_request **1 (rejected residual)**, audit_log **141**. Fingerprints (unchanged before/after `0071`): quotation_fp `b2fd93fe02bf50defbed89d064d4d043`; reservation_fp `56a3477393fa84912fa19f88b25b7468`; partner_surviving_fp `6a5c80106b85f6f65d9807a00c3e8fc3`. The single **rejected** City request (`S1-STG-SMOKE-20260717-CITY`, partner_id NULL, reason preserved) is **intentional durable staging evidence from the 0069/0070 write-smoke — not a product-data defect** and is not cleaned up.

## 15. Authenticated desktop runtime evidence
Production build from `18bdc82`, staging-only runtime, owner's authenticated session, no form submitted. Surfaces passed: Partners list/detail (WIN + ZZS3, Admin tenant-wide), controlled Geography & Languages card (WIN = Hong Kong / English; ZZS3 grandfathered NULL country, guarded), Payment Policy card, Reservation Return-home / payment-schedule card (AZ-001). PostgREST `reload schema` executed; no stale-schema/policy-cache errors. **Zero S1-attributable console errors; browser network localhost-only (zero production requests); zero browser writes; no final staging business-data mutation** (audit 141 and all fingerprints/counts identical before and after).

## 16. Real 375px evidence
Actual staging-connected viewport verified: `window.innerWidth = 375`, `window.innerHeight = 632`, `devicePixelRatio = 2`. All S1 surfaces passed at 375px (Partners, Geography & Languages, City-request form open/cancel, Return-home card). Local coverage on the same HEAD is preserved as the protected artifacts `m375-hero.png` / `qa-375-hero.jpeg`.

## 17. Known non-S1 responsive finding
The Reservation document-action-row horizontal overflow is **`NOT_S1_CAUSED`** — a pre-existing document-action button row + inner-scroll P&L table, independent of S1. It is a future non-S1 responsive-cleanup item, is **not** part of LEG-001…004, and does **not** block S1 closure.

## 18. Advisor decisions
- Four S1 `SECURITY DEFINER` RPC warnings (`approve_city_request`, `reject_city_request`, `request_city`, `set_partner_languages`) → **OWNER_WAIVER_ACCEPTED**.
- Two retained indexes (`city_request_office_idx`, `partner_country_idx`) → **KEEP**.
- Eleven deferred unindexed-FK findings → **DEFER_WITH_OWNER_RATIONALE**.
- `0071` removed exactly three targeted findings: `unindexed_foreign_keys` on `city_request_partner_id_fkey`; `unindexed_foreign_keys` on `city_request_requested_by_fkey`; `auth_rls_initplan` on `city_request_select`.
- Two new expected `unused_index` findings on the two new indexes → informational and accepted (pre-traffic).
- Zero new security findings; zero ERROR-level findings. Staging performance advisors 314 → 313; security 11 unchanged.

## 19. Security / RLS / ACL summary
`city_request` retains exactly one RLS policy (`city_request_select`, SELECT, roles `{public}`, permissive, no WITH CHECK) now in the initplan-safe form `requested_by = (select auth.uid())`; zero write policies (writes are RPC-only). The four RPCs remain `SECURITY DEFINER`, `search_path=public`, authenticated-EXECUTE only, anon-EXECUTE false, no PUBLIC grant (function-definition md5 identical before/after `0071`). Tenant isolation, F1 office-tree visibility, and anon-denial preserved (live policy + local full role-matrix proof). Security advisor set unchanged (11 findings, 0 ERROR).

## 20. Audit summary
`audit_log` = 141 before and after the `0071` apply and after the read-only runtime — index/policy DDL and read-only navigation created no audit business event. S1 audit allowlist (exact-key contract) proven locally and live on staging (S3 + geo/payment matrices).

## 21. Rollback / recovery evidence
- Latest confirmed physical backup before the `0071` apply: **18 Jul 2026 21:53:29 UTC** (daily PHYSICAL; 7-day retained range 12–18 Jul 2026 on the Pro plan).
- **PITR: not enabled** on `karven-staging` (available as an add-on; recovery granularity is the daily backup).
- **Restore available** (per-backup Restore + Restore-to-new-project). A documented forward-only rollback for `0071` (drop the two indexes + restore the direct-`auth.uid()` policy) exists in the `0071` staging review package for a future owner-approved step only.

## 22. Production untouched
Production project `urlwatjtibfloefdbizd` was never referenced or accessed in any S1 session. S1 is **not** deployed to production; production deployment is explicitly outside this closure.

## 23. No push / PR / merge / deploy
None performed across the S1 slice. The only commits are the implementation chain through `18bdc82` plus this single documentation-closure commit. The feature branch has **not** been pushed or merged.

## 24. Protected-artifact state
Untouched throughout: `.playwright-mcp/`, `m375-hero.png` (SHA-256 `CFF48BCEDF1D2F5373370565DAB56DC120C0518206D8FB01AABC8E7BB8E73781`), `qa-375-hero.jpeg` (SHA-256 `0E0129237D5B43F80C65ACEC6AB64599E7FE77C2B2BDF5D5C9AE6F72395475B8`).

## 25. LEG-001…004 final status
**LEG-001 — VERIFIED_DONE · LEG-002 — VERIFIED_DONE · LEG-003 — VERIFIED_DONE · LEG-004 — VERIFIED_DONE.** All satisfy source + tests + staging schema + runtime + real 375px visual evidence + advisor closure.

## 26. LEG-005 final status
**LEG-005 — DEFERRED_V2** (unchanged). No release-deadline / hotel-release logic was introduced; nothing faked via `option_release_date` or a hold `release_date`.

## 27. Remaining non-S1 follow-up items (explicitly outside S1)
- Reservation document-action-row 375px overflow — non-S1 responsive cleanup (§17).
- Optional: enable the PITR add-on on staging for minute-granular recovery on future applies.
- `private.audit_capture` (0036-era) staging-body vs local-chain byte drift — documented non-S1 item; staging bit-stable; awaits a separate owner-approved reconciliation.
- Open roadmap slices remain: S2 (LEG-006/007/018/019/026), S3 tier consumers, S4–S13, S-N1 — each under its own future conflict-reviewed LOCKED prompt. None started here.

## 28. Exact final verdict
```
S1_PARTNER_GEOGRAPHY_PAYMENT_VERIFIED_DONE
```
