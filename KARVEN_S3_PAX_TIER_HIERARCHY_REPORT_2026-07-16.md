# KARVEN — S3 Pax-Tier Hierarchy Report (2026-07-16)

Slice S3 (LEG-008/009/010) — global pax-tier ladder, Partner full setups, Quotation overrides,
role enforcement on the F1 office-tree foundation. Final verdict at the end.

## 1. Branch / base / commit chain

Branch `feat/s3-pax-tier-hierarchy` from `ca7463b` (F1 docs). Chain (all preserved, no rewrite):
`2aeca10 -> 72d4f41 -> 6d57bfd -> 12e3614 -> ea9b80b -> ca7463b -> 221e745 (S3 impl, 15 files)
-> df7e805 (0068 DB enforcement follow-up) -> 4e6ac8e (security hardening) -> [this docs commit]`.

## 2. Discovery summary / old state

Tier domain existed as `Tier {pax, veh sedan|sprinter|midi|bus, pct, pp, note?}` (identity =
array position; duplicates supported; "Coach"=bus; sell overrides keyed `t<index>`; FOC =
quotation-level `leaders`, default 1). Global default was a 4-row `DEFAULT_TIERS` + an editable
tenant default in Settings (`tenant_settings.config.quoteDefaults.tiers`); the staging tenant
had saved the historical 4-row set `40/11, 30/12, 10 Sprinter/17, 10 Midi/16` (recorded before
mutation). No partner-level storage, no origin marker, no reorder/duplicate controls, partner
audit absent, and RLS technically allowed Finance own-office quotation writes (old Q1 posture).

## 3. Canonical eight-row ladder (LEG-008)

```text
40 + 1 FOC — Coach    → 11%
35 + 1 FOC — Coach    → 11.5%
30 + 1 FOC — Coach    → 12%
25 + 1 FOC — Coach    → 13%
20 + 1 FOC — Midi     → 14%
15 + 1 FOC — Midi     → 15%
10 + 1 FOC — Midi     → 16%
10 + 1 FOC — Sprinter → 17%
```

Both `10+1` rows are distinct. Storage uses the existing enum `bus` for Coach. FOC remains
quotation-level `leaders=1` — not redesigned as a row field. Owner markup choice: variant A
(monotone interpolation; the four historical anchors preserved).

## 4. Partner JSONB full-setup model

`partner.default_pax_tiers jsonb` (0067): `NULL` = inherits the global ladder; a non-empty
array = the partner's COMPLETE ordered replacement (1..10 rows, CHECK envelope; row shape
validated in the app write path). Full replacement in one UPDATE = atomic; order and duplicate
rows stored verbatim (never re-sorted in SQL).

## 5. Quotation origin/snapshot model

`snapshot.tiersOrigin ∈ {global, partner, quotation}` — an EXPLICIT persisted marker, never
inferred from equality. Legacy snapshots without the field parse as authored overrides and are
never rewritten. Tolerant parse preserved; every save remains an append-only version row.

## 6. Pure resolver and precedence

`resolvePaxTiers({globalDefault, partnerSetup, quotationOverride}) -> {tiers, origin}` in pure
`lib/pricing/paxTiers.ts`: `Quotation override -> Partner full setup -> Global default`, each
level a COMPLETE replacement; deep-copied results; order+duplicates preserved; deterministic.

## 7. Partner and Quotation workflows

Partner card `PAX TIERS (PARTNER DEFAULT)`: inherit state shows the live global ladder;
`Create custom setup (start from global)` opens the row editor; confirmed `Replace setup`;
confirmed `Remove & inherit` returns to NULL. Quotation Builder: new quote resolves
Global -> Partner on partner pick (never clobbers an existing override); origin badge
(GLOBAL DEFAULT / PARTNER DEFAULT / QUOTATION OVERRIDE); first inherited-row edit creates the
override; confirmed `Reset to inherited tiers`; confirmed `Save current tiers as partner
default` (Admin/Master + partner required) which REPLACES the partner setup and PRESERVES the
current quotation override. Finance sees read-only tiers and disabled saves.

## 8. Reorder / duplicate evidence

Shared pure row ops (`addTierRow/removeTierRow/duplicateTierRow/moveTierRow`, with `t<i>`
sell-override remap) power /pricing, /quote and the Partner editor. Proven: unit pins; local +
staging SQL (order verbatim, duplicates preserved); live runtime (ZZS3 setup saved with a
moved 35-row first and a duplicated Sprinter row; quotation override saved with 9 rows incl.
a duplicated row; both persisted byte-verbatim and re-rendered).

## 9. Confirmations / no silent write-back

All destructive tier actions use INLINE confirmations (no `window.confirm` — pinned):
`Replace setup`, `Remove & inherit`, `Reset`, `Replace partner default`. Quotation edits never
write to Partner implicitly; `Save current tiers as partner default` is the ONLY write-back
path, explicit + confirmed; partner-default changes never mutate saved snapshots (md5-proof).

## 10. Role matrix and F1 integration

Partner defaults: Admin global; Master assigned office TREE (0067 guard calls F1
`auth_can_see_office`); Finance read-only; Supervisor/Regular no management (42501).
Current-Quotation tiers: Admin global; Master tree; Supervisor tree; Regular exact office —
all incl. markup inputs (never P&L/profit presentation); Finance read-only (UI + both server
actions + DB guard). Server-side page gate `canManagePaxTiers` uses the F1 TS capability layer;
DB guards use the F1 SQL helpers — one office-tree model everywhere.

## 11. Migrations 0066-0068

`0066_office_tree_scope` (F1 foundation: tree traversal, helper-body rewrite, office_write
admin-only, profile_self tree, hierarchy hardening, EXECUTE revokes);
`0067_partner_pax_tiers` (column + CHECK + Admin/Master column guard + guard revoke; NO audit
attach — hardened); `0068_finance_tier_guard_audit_redaction` (Finance quotation-tier guard,
ALLOWLIST partner audit, 3 revokes). Applied to staging `gkdevhytpemrziqxzyeq` (karven-staging,
ap-southeast-1) one by one with hard gates, 2026-07-16, after owner backup confirmation.
Production `urlwatjtibfloefdbizd` never referenced by any command.

## 12. Safe intermediate state after 0067

Hardening removed the original 0067 generic full-row audit attach. Proven twice: local State A
(fresh chain 0001..0067: `audit_partner` absent; no partner trigger to `audit_capture`; zero
partner audit rows; guard + envelope behavior working; F1 matrix green) and the staging 0067
hard gate (same three absence proofs live). The safe allowlist audit first appears in 0068.

## 13. Audit allowlist

Payload built ONLY with `jsonb_build_object`: INSERT after / UPDATE before / DELETE before =
exactly `office_id, pax_tiers_origin, pax_tiers_rows, tenant_id`; UPDATE after adds
`pax_tiers_changed`. Excluded by construction and by exact-key + regex tests (local + staging,
incl. a live future-column probe with a secret marker): partner name/contacts, market fields,
`default_pax_tiers`, `pct`/`pp`, credit/payment/commission fields, notes, full rows, future
columns. custom->custom with equal row count still audits (full-row change test + flag).
Runtime produced exactly 5 persistent audit rows (all ZZS3, all allowlist, actor = owner).

## 14. Finance DB guard

`quotation_tiers_guard` (BEFORE INSERT OR UPDATE OF snapshot): Finance INSERT ->
`FINANCE_QUOTATION_AUTHORING_FORBIDDEN`; Finance UPDATE changing `snapshot.tiers` or
`snapshot.tiersOrigin` -> `FINANCE_QUOTATION_TIERS_FORBIDDEN` (both 42501). NARROW: non-tier
Finance behavior stays under the existing 0009 policy (title and non-tier snapshot writes pass
— proven); trusted server context (uid NULL) unaffected; other roles author normally (live
staging probes: admin/master-in-tree/supervisor-in-tree/regular-exact all author; out-of-scope
blocked). This closes the known Q1 bypass for tier storage only — not a Finance-policy rewrite.

## 15. Function privilege hardening

All seven new functions across 0066-0068 (`office_subtree_ids(uuid)`,
`auth_accessible_office_ids()`, `office_parent_guard()`, `partner_pax_tiers_guard()`,
`quotation_tiers_guard()`, `partner_audit_redact(jsonb)`, `partner_audit_capture()`):
`revoke all ... from public, anon, authenticated`; no blanket schema revoke; no RPC exposure.
`auth_accessible_office_ids` has zero application call sites (verified) — internal-only until
a consumer slice grants minimally. Pre-existing helpers keep their ACLs (RLS evaluates as the
calling role). Live staging denial probes: subtree with own / same-tenant-other / cross-tenant
roots, accessible-set fn, redact fn — all 42501 BEFORE execution; triggers and policies keep
working (the row matrices are the proof).

## 16. Local State A / State B verification

Two fresh disposable resets (`supabase db reset --local`, docker `supabase_db_f1-localdb`):
State A (0001..0067 only): object/absence/privilege assertions + compact storage/authorization
behavior + FULL F1 matrix — all green. State B (0001..0068): full F1 + S3 matrices green incl.
exact-key audit contract, finance guard 7 probes, privilege sections; every suite one
transaction ending ROLLBACK. Code gates @ 4e6ac8e: vitest 1580/1580, eslint 0 errors,
next build TS 0 errors, diff-check + secret scan clean.

## 17. Staging apply gates

Sequence per migration: read repo file @ 4e6ac8e -> apply (minus outer begin/commit) -> ledger
check -> object/privilege checks -> transactional impersonation matrix on REAL staging users
(BEGIN..ROLLBACK; nothing persisted) -> fingerprint re-verification. 0066: full role/hierarchy
coverage (admin global + row-level tenant isolation; GE->AM tree; regular exact; NULL-office
none; unknown role 23514; profile visibility 9/6/6/1/1; office_write admin-only; integrity
probes incl. multi-level cycle + RESTRICT). 0067: schema + HARD no-audit gate + partner matrix.
0068: allowlist contract + finance guard + authoring matrix + privilege denial. Two probe
expectations were corrected during the 0066 gate (admin helper is global BY DESIGN — tenant
boundary lives in the policies; NULL-office helper yields NOT-TRUE) — probe-side fixes only,
verified against design docs; no migration deviation. No gate failed.

## 18. Fingerprints and advisors (before/after)

quotation 13 / `8acd60fd3c6fde362ea81954bc55e5ba`; partner 1 / `7564f0fdf82f1d31f7e6ead9a5fde41c`
(post-0067 compared in pre-0067 shape `to_jsonb - 'default_pax_tiers'` — new NULL column
changes JSON shape, not data); reservation 12 / `6490faa36160fae08f05ce25cfeb0cff` — identical
at pre-apply, after each gate, and (excluding the approved fixtures) after runtime. Security
advisors before = after = the same 7 pre-existing items (2 INFO rls-no-policy counters, 2 WARN
search_path on 0059-era functions, 2 WARN get_itinerary_readview, 1 WARN leaked-password) by
object+severity+type; ZERO new items; none about 0066-0068 objects.

## 19. Authenticated app smoke (read-only, production build)

`npm run start` on :3000, owner session: /pricing renders the canonical 8 rows with the pinned
sums and reorder/duplicate controls, no margin output; /quote loads (GLOBAL DEFAULT badge);
/partners/[id] shows `Inherits global defaults`; no 500; console EMPTY on all three pages;
no production URL/ref in any request.

## 20. Commercial default runtime evidence

Prior state recorded (4 rows: 40/11, 30/12, 10 Sprinter/17, 10 Midi/16; leaders 1, validity
30). Via Settings UI (`Reset to built-in defaults` -> `Save commercial defaults`): saved
EXACTLY the canonical 8 rows in order, `11.5` unrounded, both 10+1 rows, leaders=1 and
validityDays=30 preserved; quotation/reservation fingerprints unchanged by the save.

## 21. ZZS3 evidence

Partner `ZZS3 — S3 Test` (id 391f3125-5802-4855-85c3-56ced5ac43d4, code ZZS, tier `test`,
office AZ; WINGON deliberately not used). Card inherited the new 8-row global ladder; custom
setup created from global with duplicate + remove + reorder (confirmed Replace) and persisted
verbatim; setup changed twice more (7 -> 8 rows, incl. the builder save-as-default path);
finally returned to `Inherits global defaults` via confirmed `Remove & inherit`. Partner kept
(not deleted/archived). All five audit rows allowlist-shaped with the owner as actor.

## 22. S3 TEST Quotation / version evidence

`S3 TEST — Pax Tier Runtime` (id b0ee5f02-c410-4fce-ab7c-abbc4fe8cdf1, `Q-260716-25EB`, v1,
partner ZZS3): inherited Global (8 canonical) -> partner pick -> PARTNER DEFAULT (live
setup) -> first edit (11.5 -> 11.6 fractional) flipped to QUOTATION OVERRIDE -> reorder +
duplicate -> saved with `tiersOrigin='quotation'` and 9 verbatim rows. Override SURVIVED a
subsequent partner-default change (snapshot md5 `a3802cec08141616e6b39f5ddf70e264` constant);
confirmed Reset returned the live builder to the current inherited setup; confirmed
save-as-partner-default preserved the override; status set to **Lost** via the existing inline
pipeline workflow (status-only; snapshot/version/audit intact). The 13 pre-existing quotations
kept fingerprint `8acd60fd...` at every step.

## 23. AQA-019 evidence

Tier pax = pricing scenario, never actual group size. No Reservation created during S3 runtime
(12 rows / fingerprint constant); the S3 TEST snapshot contains no S3-added actual/expected
pax fields; tier surfaces never write reservation pax fields (source pins).

## 24. Pricing no-change proof

Engine formulas untouched (forbidden area; inline engine fixtures unchanged with identical
monetary outputs). Canonical-ladder money pinned in tests and reproduced live on /pricing:
nets 592.28 / 608.55 / 630.25 / 660.62 / 668.68 / 732.11 / 858.97 / 813.97; sells 657.44 /
678.54 / 705.88 / 746.50 / 762.30 / 841.93 / 996.41 / 952.35. Markup % stays an input;
no profit/margin % anywhere (LEG-020); rounding/currency behavior unchanged.

## 25. Legacy / snapshot immutability

Legacy snapshots (no `tiersOrigin`) parse as authored overrides — never rewritten, never
re-resolved. Saved versions immutable: partner-default changes, save-as-default, Commercial
default re-save and the Lost marking all left every existing snapshot byte-identical.

## 26. Tests / lint / build totals

Vitest **1580/1580** (100 files; baseline 1579 +1 privilege pin). ESLint **0 errors**
(23 pre-existing warnings). Next build: **TypeScript 0 errors**. `git diff --check` clean;
secret scan clean. (Docs-only finalization: no product file changed, prior gates current.)

## 27. Six reviewer verdicts

A Tier hierarchy & persistence **PASS** · B Pricing & snapshot safety **PASS** · C Roles/RLS/
privileges/audit **PASS** · D UI & owner visual result **PASS** · E AQA & scope restraint
**PASS** · F Migration & operational safety **PASS**. No blocking finding; the only
corrections during the whole slice were two staging probe EXPECTATIONS (§17), fixed and re-run.

## 28. Owner 375px approval

**"375px visual approval: OK."** (2026-07-16) — /pricing, /quote, Partner ZZS3; tier tables,
origin badges, add/remove/up/down/duplicate controls, confirmation dialogs, inherited/custom
states; no page-level horizontal overflow; no clipped critical action; no blocking visual
defect; 11.5% renders correctly; all eight canonical rows readable; confirmations accessible.

## 29. Persistent-change reconciliation

Staging persistent changes are limited to: migrations 0066/0067/0068; the canonical 8-row
Commercial default; Partner `ZZS3 — S3 Test` (final state: inherits, kept); Quotation
`S3 TEST — Pax Tier Runtime` (v1, Lost) + its 5 allowlist audit rows. Proven unchanged:
WINGON (byte-identical), 13 pre-existing quotations, 12 reservations, 4 offices, 10 profiles,
all other tenant_settings keys. Full evidence trail: `C:\DMC SOFT\s3-staging-baseline.txt`.

## 30. Protected artifacts / no production

`.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg` untouched (still untracked, never
staged). Production `urlwatjtibfloefdbizd`: zero operations; every remote command carried the
staging ref only, with a pre-apply `get_project` identity gate. No push/PR/merge/deploy;
no `supabase link`/`db push`; no SQL-editor use.

## 31. Decision-ID updates

**LEG-008 -> VERIFIED_DONE · LEG-009 -> VERIFIED_DONE · LEG-010 -> VERIFIED_DONE.**
Preserved: LEG-020 VERIFIED_DONE; ROLE-001..005 VERIFIED_DONE; ROLE-006 IMPLEMENTING;
INF-003 ASSISTANT_INFERRED_WORKING; LEG-024/025 IMPLEMENTING. No unrelated ID changed.

## 32. Omission-scan result (ledger §22 protocol)

PASS — recorded in the ledger's S3 section: no forbidden operation/path; no test deleted or
weakened; exactly the approved staging writes; docs-only finalization commit; protected
artifacts intact; statuses limited to LEG-008/009/010; later slices not marked complete.

## 33. Explicitly deferred work

S5; S-N1 (combo consumer); hotel options LEG-015/016; child-policy consumer; document-
readiness consumption (S4/S7 — LEG-024/025 stay IMPLEMENTING); Finance workflow (S13);
Constructor workflow; ROLE-006 item-level Booking behavior; G2/G3 RLS residuals;
`auth_accessible_office_ids` client grant (internal-only until a consumer slice needs it);
production application of 0066-0068 (separate owner-gated step).

## 34. Final verdict

```text
S3_PAX_TIER_HIERARCHY_COMPLETE
```
