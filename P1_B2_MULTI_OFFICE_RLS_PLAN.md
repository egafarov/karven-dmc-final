# P1-B2 — Multi-Office Data Visibility + RLS Hardening: PLAN (plan only — nothing implemented)

**Date:** 2 July 2026 · Branch `p0-implementation` @ `8856e82` · Staging `gkdevhytpemrziqxzyeq` (read-only inspection only; production untouched)
**Sources:** live `pg_policies` / `pg_proc` dump from staging (ground truth), migrations 0001–0052, app-layer sweep (sub-agent, full report in `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` — see §14 note), B1 capability matrix + tests.

---

## 1. Executive summary

**Goal:** make DB-layer (RLS) visibility rules *consistent* with the intended role/office model, close the app-vs-DB gaps found below, and prove the boundaries with a role×office test matrix.

**Key discovery — B2 is smaller than feared:** RLS is already **ON for all 48 public tables** with policies on each (`invoice_counter` deliberately deny-all). The core tables (reservation, quotation, invoice, payment, costs, commission, guide_cash, traveler, holds, itinerary) already use the correct office helper (`private.auth_can_see_office` / `auth_can_manage_office`, migrations 0032/0033). B2 is therefore a **harmonization + hardening** exercise, not an RLS introduction.

**Why high-care:** policy changes act at the database level — a wrong predicate silently hides data (looks like data loss) or leaks finance across offices; a dropped-but-not-recreated policy can lock every non-admin out of a module. All changes must be staged, one table-family at a time, with flip/restore proof and full role-matrix QA.

**Migration likely needed?** **Yes — but small and staged**: one drop/recreate-policy migration for the pre-0032 table families (B2.2), plus optional ones per owner decisions (audit_log scoping, money-write role gates). No schema changes required for B2.2; B2.3/B2.5 would need columns only if the owner chooses office isolation there.

## 2. Current state

- **Office model:** `office(kind real|virtual, parent_office_id)`. Live rows: **AZ** (real), **GE** (real), **AM = "Armenia (virtual)", parent GE** ✔ (confirmed in staging), plus `HQB` (tenant-B isolation fixture). **TR does not exist — removed by migration 0005.**
- **Roles:** admin, master, supervisor, regular, finance (B1 matrix, test-pinned to live helpers).
- **Session context:** every server action uses `actionContext()` (tenant/office/role read from `profile` server-side); inserts stamp `office_id` from context; list pages generally do **not** filter by office in app code — they trust RLS.
- **RLS helpers (private schema, SECURITY DEFINER, search_path pinned):** `auth_tenant_id`, `auth_role`, `auth_office_id`, `auth_can_see_office(target)` = own office ∨ admin ∨ (master|finance ∧ target is a *child* of my office), `auth_can_manage_office` = same minus finance. So at DB layer **master/finance are NOT tenant-wide** — they see own office + its virtual children only; **only admin is cross-office**.
- **Privilege escalation closed:** authenticated may UPDATE only `profile.full_name` (column grant, 0011); helpers are SECURITY DEFINER reading `profile`, immune to spoofing.
- **service_role paths:** only `lib/supabase/admin.ts`, used exclusively by the /users module behind `requireAdmin()` (`server-only` import). Service role always bypasses RLS — by design; B2 must not assume RLS constrains it.
- **App-layer-only rules (no DB equivalent):** `canSeeProfit` (field-level P&L hiding, incl. P0-3 server-side export stripping), `canEditMoney` post-start rule (time-based — not expressible in a simple policy), reports office picker.

**Known gaps (ground truth from `pg_policies`):**

| # | Gap | Evidence | Severity |
|---|---|---|---|
| G1 | **Pre-0032 rule on partner / supplier (hotels, extra) / hotel_rate / program_template** (+ likely allotment/stop_sale/landmark family — verify in B2.1): `office = mine OR role IN (admin,master,finance)` → master/finance see **all offices tenant-wide**, contradicting 0032 subtree semantics | `partner_select`, `supplier_select`, `hotel_rate_select`, `program_template_select` quals | **High (consistency, cross-office visibility)** |
| G2 | **Money-table WRITE policies have no role gate at DB:** payment/invoice/cost/commission/guide_cash write = `can_see_office` only → a *regular* user with a raw API client could insert/edit money rows in own office; app blocks this via `canEditMoney`, DB does not (mitigations that do exist: archived-lock trigger 0037, audit triggers 0036, deny-all invoice_counter) | `payment_write`, `invoice_write`, etc. quals | **High (defense-in-depth)** |
| G3 | **audit_log is tenant-wide for admin/master/finance** — master GE can read audit entries (incl. before/after JSON of money rows) of AZ; no `office_id` column on audit_log | `audit_log_select` qual | Medium |
| G4 | **Catalogues (guide, restaurant, transport_company, vehicle_type, landmark combos, menus…) are tenant-wide by design?** — no office column; every office sees/edits shared directory | `guide_select`, `restaurant_select`, `transport_company_select` | Owner decision (may be intended) |
| G5 | **blackout SELECT tenant-wide** (write admin/master/supervisor) — every regular sees all offices' blackouts | `blackout_select` qual | Low (likely acceptable) |
| G6 | **No E2E tests proving office boundaries** (AZ user can't see/edit GE rows); only unit tests of role helpers + structural RLS checks exist | test sweep | Medium |
| G7 | Reports page with no office selected shows "all RLS-accessible" (master GE silently includes AM) — UX clarity, not leakage | reports/page.tsx | Low |

## 3. Data domains matrix

Scope legend: **T** = tenant-wide, **O** = own office, **O+** = own office + virtual children (0032 rule), **A** = admin all. "App guard" = server-side role gate in code.

| Domain | Table(s) | Should see (proposed) | Should edit (proposed) | Current RLS SELECT | Current RLS WRITE | App guard | Risk |
|---|---|---|---|---|---|---|---|
| Users/profiles | profile | self; admin/master/finance: T | self full_name only; admin/master via service role | self ∨ adm/mst/fin T | col-grant full_name only | requireAdmin | Low ✅ |
| Quotations | quotation | O+ / A | O+ (manage, no finance) | ✅ can_see | ✅ can_manage | canSeeProfit display | Low ✅ |
| Reservations | reservation, traveler, itinerary_day, hold, segment | O+ / A | can_manage | ✅ can_see | ✅ can_manage | canSeeFinance display | Low ✅ |
| Res. documents | (render from reservation/invoice) | inherit | inherit | ✅ inherited | ✅ inherited | — | Low ✅ |
| Finance P&L/AR/AP | payment, invoice, reservation_cost, commission | O+ / A | admin/master/finance (**+ regular pre-start via app rule**) | ✅ can_see | ⚠️ can_see only — **no role gate (G2)** | canEditMoney + P0-3 stripping | **High** |
| Supplier costs | reservation_cost, guide_cash | O+ | as above | ✅ can_see | ⚠️ G2 | canEditMoney | High |
| Partners/CRM | partner, partner_contact | O+ / A (proposal) | own office + admin/master | ⚠️ pre-0032 T for mst/fin (G1) | ⚠️ pre-0032 | office match check in quote save | **High (G1)** |
| Hotels/rates | supplier, hotel_rate, allotment, stop_sale | O+ / A (proposal) | own + admin/master | ⚠️ G1 | ⚠️ G1 | — | High (G1) |
| Restaurants | restaurant(+contact,menu) | T (shared catalogue?) — owner Q | admin/master/supervisor | T | role-gated T | — | Owner Q (G4) |
| Guides | guide, guide_rate | T? — owner Q | admin/master/supervisor | T | role-gated T | — | Owner Q (G4) |
| Transport | transport_company(+contact,route), vehicle_type | T? — owner Q | admin/master/supervisor | T | role-gated T | — | Owner Q (G4) |
| Settings/brands/numbering/FX | tenant_settings, brand | T (all read; needed for doc rendering) | admin/master | T | ✅ role-gated | admin/master actions | Low ✅ |
| Reports/exports | (reads above tables) | per underlying RLS | n/a | inherits | n/a | canSeeProfit server-side | Low ✅ (UX G7) |
| Activity log | audit_log | admin/master/finance; office scope? — owner Q | nobody (trigger-only) | ⚠️ T for adm/mst/fin (G3) | no write policy ✅ | UI admin-gated | Medium |
| Blackout | blackout | T (visibility helps ops?) — confirm | admin/master/supervisor | T (G5) | ✅ role-gated | supervisor+ edit (B1 matrix) | Low |
| Notes | reservation_note | per-note visibility (private/office/shared) riding reservation RLS | author + admin/master delete | ✅ visibility-aware | ✅ | — | Low ✅ |
| Tour library | program_template(+version), landmark family, itinerary_plan | plan: ✅ can_see; templates: ⚠️ G1 | can_manage / role | mixed | mixed | — | Medium (include in G1 fix) |

## 4. Desired access model (from B1 code-truth matrix)

**Principle: role decides capability; office membership decides record scope.**

- **admin** — all offices, all capabilities (incl. consolidated cross-office finance: `canSeeAllOfficeFinance`).
- **master** — full capabilities within **own office + its virtual children** (GE master ⇒ GE+AM). **Not** tenant-wide at DB layer today — owner must confirm this is intended (D3).
- **finance** — sees money (P&L, costs, margins) and may edit money post-start, scope = own office + children; **cannot** create/edit operational records (`can_manage` excludes finance) ✔ already enforced.
- **supervisor** — operational capabilities own office; sees no profit; edits blackout; no money edits post-start.
- **regular** — own office only; no profit; money edits only pre-start (app rule).
- **AM under GE:** confirmed live (`AM.parent_office_id = GE`, kind=virtual). GE master/finance see AM automatically; AM regular (`subreg@a.test`) sees AM only.
- **TR:** does not exist (removed 0005). Any TR revival is a data task (insert office row), not a B2 code task.

## 5. RLS strategy options

| | A. App-layer only + tests | B. **Gradual harmonization by table family** | C. Full RLS rewrite |
|---|---|---|---|
| What | leave policies as-is, add tests documenting today's behavior | fix G1 families to 0032 helpers; optionally G2/G3 as separate gated slices | regenerate all policies from a single spec migration |
| Risk | leaves G1/G2 leaks/gaps in place | low-medium; blast radius = one family per slice | high — one bad predicate breaks whole app; huge QA surface |
| Migration complexity | none | 1 small migration per slice (drop+create policies in one transaction) | 1 large migration |
| Rollback | n/a | trivial — each migration's header stores previous policy DDL verbatim; rollback = re-run old DDL | painful |
| Test burden | matrix only | matrix + per-family flip checks | full regression of every module |
| Verdict | ❌ not recommended (gaps stay) | ✅ **recommended** | ❌ not recommended |

**Recommended: Option B**, in the slice order of §6 (audit first, then lowest-risk family).

## 6. Proposed implementation slices (each = plan→approve→implement→QA→commit→stop, as usual)

- **B2.1 — Read-only audit + structural tests + docs (no migration, zero risk).** Dump every policy qual into a checked-in `lib/db/policySpec.ts` snapshot + vitest structural assertions (every table has RLS + expected qual class); verify remaining unfetched tables (allotment, stop_sale, landmark, optional_catalog, itinerary_plan_item…); document AM-under-GE rule in code comments and CURRENT_STATE doc. Rollback: n/a. QA: npm test. **Safest first slice.**
- **B2.2 — G1 harmonization migration (staging-only 0053):** partner, partner_contact, supplier, supplier_contact, hotel_rate, allotment(+movement), stop_sale, program_template(+version), landmark family, optional_catalog(+cost), extra_service → SELECT `can_see_office`, WRITE `can_see`/`can_manage`+role per current write-role intent. Effect to verify explicitly: master/finance **lose** tenant-wide sight of other root offices' suppliers/partners (AZ⊘GE). Rollback: old DDL embedded in migration comment. QA: role matrix on lists + quotation builder partner/hotel pickers per office.
- **B2.3 — money-write role gates (G2), owner-gated design:** minimum viable: DB write policy for payment/invoice/cost/commission/guide_cash = `can_see_office AND role IN (admin,master,finance,regular?,supervisor?)` — **cannot** express the time-based pre/post-start rule in RLS without embedding dates; propose keeping INSERT open to operational roles but restricting UPDATE/DELETE to admin/master/finance at DB. Needs careful design + owner sign-off; could break legit pre-start cost edits by regular if done bluntly.
- **B2.4 — audit_log scoping (G3), owner decision:** either accept tenant-wide-for-managers (status quo, documented) or add `office_id` column (backfill from row data where possible) + `can_see_office` policy. Schema change ⇒ separate migration.
- **B2.5 — catalogue isolation (G4/G5), owner decision:** likely "shared by design" → document and close; office-scoping guides/restaurants/transport would need columns + backfill + UI — recommend deferring to P2 unless business requires it.
- **B2.6 — full role×office browser QA (closes B2):** matrix of §8 on staging, screenshots, verification report.

Each slice: staging-only, guard-diff on pricing/quote/reservation/invoice libs must stay empty, sub-agent safety review, HARD STOP before commit.

## 7. Migration plan (plan only — nothing created now)

- **New SQL helpers needed?** No — `auth_can_see_office`/`auth_can_manage_office` already exist and are correct; B2.2 only re-points policies at them.
- **Additive or replace?** Policies must be **replaced** (`drop policy … ; create policy …` same transaction). PostgREST picks up changes immediately; no table locks beyond brief catalog locks.
- **Lockout safety:** admin bypass lives *inside* the helper (`auth_role()='admin'`), so admin can never be locked out by B2.2; service_role (used by /users) bypasses RLS entirely; staging owner cookie session is admin ⇒ recovery path always exists. Additionally: apply on staging only, test with `execute_sql` role-impersonation (`set local role authenticated; set local request.jwt.claims…`) before touching the app.
- **Service-role paths unaffected:** by definition of RLS; verify /users flows anyway in QA.
- **Multi-user testing:** existing staging fixtures already cover the matrix (see §8) — no new users strictly needed; optionally one `regular AZ` throwaway if isolation from `azreg@a.test` fixtures is wanted.
- **Rollback strategy:** every migration header carries the exact previous `CREATE POLICY` DDL (taken from the B2.1 snapshot); rollback = run that DDL via `execute_sql`. B2.1's checked-in policy snapshot doubles as drift detection.

## 8. Test matrix (role × office)

Users: admin@a.test (admin/AZ), master@a.test (master/GE), finance@a.test (finance/GE), superv@a.test (supervisor/GE), regular@a.test (regular/GE), azreg@a.test (regular/AZ), subreg@a.test (regular/AM), + disposable test-b1-ban@karven.local (regular/AM) if a mutable subject is needed.

| Check ↓ / User → | admin AZ | master GE | finance GE | superv GE | regular AZ | regular GE | regular AM |
|---|---|---|---|---|---|---|---|
| Own-office reservations/quotes | ✅ all | GE+AM | GE+AM | GE only | AZ only | GE only | AM only |
| Other-root-office records (AZ⇄GE) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| AM records | ✅ | ✅ (child) | ✅ (child) | ❌ | ❌ | ❌ | ✅ |
| Profit/P&L fields | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Money edit post-start | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Settings/users pages | ✅ | ✅ | ❌ (banner) | ❌ | ❌ | ❌ | ❌ |
| Reports + CSV export | full + by-office | GE+AM, finance cols | GE+AM, finance cols | ops cols only | AZ ops only | GE ops only | AM ops only |
| Partners/hotels lists (post-B2.2) | all | GE+AM | GE+AM | GE | AZ | GE | AM |
| Blackout view/edit | ✅/✅ | ✅/✅ | ✅/❌ | ✅/✅ | ✅/❌ | ✅/❌ | ✅/❌ |

## 9. Browser QA plan (staging only, after each migration slice + full sweep in B2.6)

Login as each matrix user (fixture passwords are staging seeds; disposable user's temp password already conveyed). Per user: dashboard cards → reservations list (count + absence of foreign-office codes) → quotations list → reports (columns + export CSV content) → finance/P&L block on a reservation → /users (banner vs table) → /settings → one voucher + one invoice render → partners/hotels lists (before/after B2.2 diff). Evidence: screenshots per role into `prototype_audit/screenshots/app/` (gitignored). No production. Fixture data only read; any mutation restored (P0-4 pattern).

## 10. Risks

| Risk | Class | Mitigation |
|---|---|---|
| Admin/master lockout | lockout | admin branch inside helper; service_role recovery; staging-first; SQL impersonation tests pre-app-QA |
| "My partners disappeared" (B2.2 tightens master/finance scope) | data invisibility | explicitly stated in §6/B2.2; owner pre-approves the visibility change (D3/D6); QA before/after lists |
| Cross-office leakage stays (if B2.2 deferred) | leakage | G1 documented; decide now |
| Finance leakage via audit_log JSON | finance leakage | B2.4 decision; short-term: audit page already admin-gated in UI |
| Belief that RLS limits service_role | misunderstanding | documented here; admin client stays confined to /users + requireAdmin |
| Migration rollback gaps | rollback | previous DDL embedded verbatim; B2.1 snapshot = source of truth |
| Fixture pollution during matrix QA | test hygiene | read-only QA where possible; P0-4-style restore + SQL sweep equality check |

## 11. Owner decisions required (D1–D10)

- **D1.** Подтверждаете подход: B2.1 (аудит+тесты, без миграций) → B2.2 (гармонизация G1 одной staging-миграцией) → далее по слайсам? 
- **D2.** Подтверждаете модель «роль = возможности, офис = охват записей» как в §4?
- **D3.** **Ключевой:** master/finance должны видеть только **свой офис + виртуальные под-офисы** (GE⇒GE+AM, но НЕ AZ)? Сейчас так для резерваций/денег, но partner/supplier/hotel_rate видны им по всему тенанту (G1). Гармонизируем в сторону «только поддерево»? (Альтернатива: master tenant-wide — тогда меняем helper, а не таблицы.)
- **D4.** AM как виртуальный офис под GE — подтверждаете (live-факт)? TR: подтверждаете, что TR удалён (0005) и в B2 не участвует (возможное будущее = отдельное решение)?
- **D5.** Finance: видит деньги в своём поддереве, не редактирует операционку — подтверждаете без изменений?
- **D6.** Admin — единственная tenant-wide роль (cross-office finance = admin only) — подтверждаете?
- **D7.** Staging-пользователи для матрицы: хватает существующих (§8) или создать свежих одноразовых на офис?
- **D8.** Миграции: несколько маленьких (по слайсу, рекомендую) или одна крупная на весь B2?
- **D9.** Production остаётся отложенным до конца P1 — подтверждаете?
- **D10.** Rollback-ожидания: достаточно «старый DDL в шапке миграции + snapshot-тесты», или нужен отдельный подготовленный rollback-скрипт на каждый слайс?
- *(D11, необязательный)* Каталоги (гиды/рестораны/транспорт) остаются общими на тенант (G4) — подтвердить, чтобы закрыть вопрос документально; и audit_log (G3): оставить tenant-wide для admin/master/finance или офис-скоупить в B2.4?

## 12. Acceptance checklist (gate before ANY B2 implementation)

- [ ] D1–D10 answered; contradictions with ChatGPT-supplied assumptions re-confirmed per standing rule
- [ ] B2.1 policy snapshot committed + structural tests green (baseline 390 grows)
- [ ] Per-slice: plan doc approved → staging-only migration with embedded rollback DDL → SQL impersonation checks → app QA per §8 rows affected → guard-diff empty (pricing/quote/reservation/invoice libs, prior migrations) → sub-agent safety review PASS → verification report → HARD STOP → approved commit
- [ ] No production access at any point; no user/record deletion; fixtures restored (SQL sweep equality)
- [ ] B2.6 full matrix QA PASS closes B2

## 13. Final recommendation

B2 is **ready to start after D1–D10**. Safest first slice: **B2.1** (read-only audit + policy snapshot + structural tests + AM-rule documentation — no migration, no behavior change). Migration **is** required for the real fixes, first one at **B2.2** (G1 family), staging-only, with embedded rollback. Before any implementation we must (a) complete the policy dump for the ~25 tables not yet fetched, (b) get D3 answered — it determines the entire B2.2 predicate, and (c) confirm the catalogue-sharing intent (G4) so we don't "fix" designed behavior.

## 14. Housekeeping note

The app-layer inspection sub-agent unexpectedly saved its raw report as `karven-app/P1_B2_MULTI_OFFICE_RLS_PLAN.md` (untracked). It is useful reference material but duplicates this file's name. Per the no-deletion rule it was left untouched — owner may approve deleting or renaming it (e.g. to `prototype_audit/B2_APP_LAYER_SWEEP.md`, gitignored). It must NOT be committed.

*Plan complete. Nothing implemented, no migrations created/applied, no policies changed, no staging data modified, nothing committed. Awaiting owner decisions D1–D10.*
