# P1-B2.2 — G1 RLS Harmonization: MIGRATION PLAN (plan only — nothing implemented)

**Date:** 2 July 2026 · Branch `p0-implementation` @ `f2d1c27` (tracked clean) · Staging `gkdevhytpemrziqxzyeq` read-only inspected; production untouched.
**Drift check:** live `pg_policies` for the 10 G1 tables re-dumped and compared to the committed `policySpec.ts` — **zero drift** (all 10 SELECT policies share one md5 = `qPre0032(admin,master,finance)`, all 10 write policies share one md5 = `qPre0032(admin,master)`).

## 1. Executive summary

B2.2 re-points the **10 pinned G1 tables** from the pre-0032 rule («own office OR admin/master(/finance) tenant-wide») to the approved subtree model: SELECT via `private.auth_can_see_office(office_id)`, WRITE via `private.auth_can_manage_office(office_id)`. Effect: **admin unchanged (all offices); master/finance stop seeing other ROOT offices' partners/suppliers/rates/templates/allotments (GE ⇒ GE+AM, never AZ); master's writes shrink from tenant-wide to subtree; everyone's own-office rights unchanged.** This must be a migration slice because RLS policies live only in the database; it is staging-only first (D9 — production deferred until full P1 sign-off) with rollback DDL embedded per D10.

## 2. Current G1 policy inventory (live = snapshot, verified today)

All 10 tables carry a **direct `office_id` column** (policies reference it unqualified; inserts in app code stamp it from `actionContext()` — verified in `hotelActions.ts`, `partners/actions.ts`, `quote/actions.ts` for templates). No parent-inheritance, no tenant-only rows among them.

Every table has exactly 2 policies with identical shapes:

| Table | SELECT policy | WRITE policy (FOR ALL, WITH CHECK = USING) |
|---|---|---|
| allotment | `allotment_select` | `allotment_write` |
| allotment_movement | `allotment_movement_select` | `allotment_movement_write` |
| hotel_rate | `hotel_rate_select` | `hotel_rate_write` |
| partner | `partner_select` | `partner_write` |
| partner_contact | `partner_contact_select` | `partner_contact_write` |
| program_template | `program_template_select` | `program_template_write` |
| program_template_version | `ptv_select` | `ptv_write` |
| stop_sale | `stop_sale_select` | `stop_sale_write` |
| supplier | `supplier_select` | `supplier_write` |
| supplier_contact | `supplier_contact_select` | `supplier_contact_write` |

Current DDL (uniform; only the policy/table names differ):

```sql
-- SELECT (issue: master/finance are TENANT-WIDE — contradicts 0032 subtree model)
using (tenant_id = private.auth_tenant_id()
       and (office_id = private.auth_office_id()
            or private.auth_role() = any (array['admin','master','finance'])));
-- WRITE (issue: master tenant-wide; note: own-office clause is ROLE-INDEPENDENT —
--        today regular/supervisor/finance CAN write these tables in their own office)
using / with check (tenant_id = private.auth_tenant_id()
       and (office_id = private.auth_office_id()
            or private.auth_role() = any (array['admin','master'])));
```

Origins: 0006 (supplier family, rates, stop_sale, allotment), 0010 (partners), 0023 (templates), touched again by 0045/0049 — but the **live dump above is the authoritative rollback source**, not the historical files.

## 3. Desired policy design (uniform for all 10 tables)

| Aspect | Design |
|---|---|
| SELECT | `tenant_id = private.auth_tenant_id() AND private.auth_can_see_office(office_id)` — own office ∨ admin ∨ (master\|finance over virtual children) |
| INSERT/UPDATE/DELETE | one `FOR ALL` policy (keeps current 2-policy shape): `tenant_id = private.auth_tenant_id() AND private.auth_can_manage_office(office_id)`, WITH CHECK identical |
| Helper choice | `can_see` for reads, `can_manage` for writes (finance excluded from the *subtree extension* of writes, matching 0033 conventions) |
| Finance writes | **Unchanged de-facto:** finance never had cross-office writes here; own-office writes remain (the own-office clause inside `can_manage` is role-independent, exactly like today). See Q1 if the owner wants finance stripped to read-only — that would be a behavior change beyond harmonization. |
| Supervisor/regular writes | **Unchanged:** own office only, before and after (no silent expansion) |
| Admin bypass | inside both helpers (`auth_role() = 'admin'`) — admin keeps全 offices; no lockout possible |
| WITH CHECK | same predicate as USING (prevents writing rows into offices you cannot manage) |

**Behavior delta (the entire, intended change):** master SELECT+WRITE and finance SELECT go from tenant-wide → own subtree. Nothing else moves.

## 4. Exact migration sketch (NOT created yet — proposed `0053_g1_subtree_visibility.sql`)

```sql
-- 0053: G1 harmonization — pre-0032 families → subtree helpers (owner D3, plan P1_B2_2).
-- ROLLBACK BLOCK (exact pre-migration DDL, verified against live pg_policies 2026-07-02):
--   for each T in {allotment, allotment_movement, hotel_rate, partner, partner_contact,
--                  program_template, program_template_version, stop_sale, supplier, supplier_contact}
--   (policy names: T_select / T_write, except program_template_version → ptv_select / ptv_write):
--     drop policy if exists T_select on public.T;
--     create policy T_select on public.T for select
--       using (tenant_id = private.auth_tenant_id()
--              and (office_id = private.auth_office_id()
--                   or private.auth_role() = any (array['admin','master','finance'])));
--     drop policy if exists T_write on public.T;
--     create policy T_write on public.T for all
--       using (tenant_id = private.auth_tenant_id()
--              and (office_id = private.auth_office_id()
--                   or private.auth_role() = any (array['admin','master'])))
--       with check (tenant_id = private.auth_tenant_id()
--              and (office_id = private.auth_office_id()
--                   or private.auth_role() = any (array['admin','master'])));

begin;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('allotment','allotment_select','allotment_write'),
      ('allotment_movement','allotment_movement_select','allotment_movement_write'),
      ('hotel_rate','hotel_rate_select','hotel_rate_write'),
      ('partner','partner_select','partner_write'),
      ('partner_contact','partner_contact_select','partner_contact_write'),
      ('program_template','program_template_select','program_template_write'),
      ('program_template_version','ptv_select','ptv_write'),
      ('stop_sale','stop_sale_select','stop_sale_write'),
      ('supplier','supplier_select','supplier_write'),
      ('supplier_contact','supplier_contact_select','supplier_contact_write')
    ) as v(tbl, sel_pol, wr_pol)
  loop
    execute format('drop policy if exists %I on public.%I', t.sel_pol, t.tbl);
    execute format(
      'create policy %I on public.%I for select using (tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id))',
      t.sel_pol, t.tbl);
    execute format('drop policy if exists %I on public.%I', t.wr_pol, t.tbl);
    execute format(
      'create policy %I on public.%I for all using (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id)) with check (tenant_id = private.auth_tenant_id() and private.auth_can_manage_office(office_id))',
      t.wr_pol, t.tbl);
  end loop;
end $$;

commit;
```

Rollback = re-run the ROLLBACK BLOCK DDL (same drop-if-exists + create loop with the old predicates) via `execute_sql`. Single transaction; policy swaps take only brief catalog locks; PostgREST picks changes up immediately. **No schema change, no data change, additive-in-count (20 policies before and after).**

## 5. SQL impersonation test plan (staging, read-only; run before AND after the future migration)

Personas (existing users per D7): admin@a.test (admin/AZ), master@a.test (master/GE), finance@a.test (finance/GE), superv@a.test (supervisor/GE), regular@a.test (regular/GE), azreg@a.test (regular/AZ), subreg@a.test (regular/AM).

Per persona, inside a transaction:

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<persona profile uuid>","role":"authenticated"}';
select 'partner' t, o.code, count(*) from partner p join office o on o.id = p.office_id group by 1,2
union all select 'supplier', o.code, count(*) from supplier s join office o on o.id = s.office_id group by 1,2
union all select 'hotel_rate', o.code, count(*) from hotel_rate r join office o on o.id = r.office_id group by 1,2
union all select 'program_template', o.code, count(*) from program_template g join office o on o.id = g.office_id group by 1,2
union all select 'stop_sale', o.code, count(*) from stop_sale g join office o on o.id = g.office_id group by 1,2
union all select 'allotment', o.code, count(*) from allotment g join office o on o.id = g.office_id group by 1,2;
rollback;
```

Expected AFTER matrix (baseline BEFORE run must show master/finance seeing AZ+GE+AM):

| Persona | AZ rows | GE rows | AM rows |
|---|---|---|---|
| admin AZ | ✅ | ✅ | ✅ |
| master GE | ❌ | ✅ | ✅ |
| finance GE | ❌ | ✅ | ✅ |
| supervisor GE | ❌ | ✅ | ❌ |
| regular GE | ❌ | ✅ | ❌ |
| regular AZ | ✅ | ❌ | ❌ |
| regular AM | ❌ | ❌ | ✅ |

Write policies: verified with **BEGIN … INSERT/UPDATE … ROLLBACK dry-runs** (never committed): master GE insert into AZ-office partner must FAIL after (passes before — that's the gap), master GE → AM partner must PASS, regular GE → GE partner must PASS (unchanged), finance GE → GE supplier must PASS (unchanged), finance GE → AM supplier must FAIL (can_manage excludes finance subtree — same as today's absence of finance in the write role list). WITH CHECK: attempt to INSERT a row stamped with a foreign office_id must FAIL for non-admin. No writes during planning; dry-runs only at implementation, all rolled back and re-verified with count sweeps.

## 6. Browser QA plan (after future implementation; staging only)

Per persona (admin, master GE, finance GE, regular AZ; cookies via receiver, passwords never through chat): partners list (row count + no foreign-root-office partners for master/finance), partner detail contacts, hotels list + rate rows + stop-sale/allotment blocks (hotels page UI), extra-services list (supplier category), library/templates list (master GE must not see AZ templates), quotation builder: partner dropdown + hotel picking per office, save a THROWAWAY draft quote in own office only (recorded, not deleted), reports/reservations/quotations lists unchanged (0032 tables untouched — count check), /users and /settings unaffected. Evidence: screenshots per persona (gitignored). Fixture mutations: none beyond the recorded throwaway quote (if any).

## 7. Test updates (same commit as the migration)

`policySpec.ts`: move the 10 tables' predicates to `Q_SEE`/`Q_MANAGE`; empty `G1_PRE_0032_TABLES` (keep the export with a comment "harmonized in 0053"); add the 10 tables to `CORE_SUBTREE_EXPECTATIONS` (select `can_see`, write `can_manage`). `policySpec.test.ts`: derived-pre_0032-set test now expects `[]`; new test pins the 10 tables to subtree classes; **unchanged assertions re-verified: G4 catalogues stay tenant-wide, G5 blackout, invoice_counter deny-all, core 0032/0033 tables, 93-policy total.** Baseline grows only by intent — no weakening.

## 8. Risk assessment

| Risk | Level | Notes / mitigation |
|---|---|---|
| Data "disappearance" for master/finance (partners/suppliers/rates from other root offices vanish) | **Medium — INTENDED** | This is the approved D3 change; §5 matrix quantifies it before/after; owner sign-off = Q6 |
| Quotation builder breakage | Low | builder already restricts partner to own office (`p.office_id !== officeId` check) and rate resolver runs in-office; master/finance simply see fewer dropdown options |
| Supplier/rate lookup breakage in pricing | Low | pricing engine reads rates via user-scoped client in the quote's office context; own-office visibility unchanged |
| Regular/supervisor regression | Very low | their predicates are mathematically identical before/after (own office only) |
| Lockout | Very low | admin branch inside helpers; service_role unaffected; staging-only |
| Rollback failure | Low | old DDL embedded verbatim; swap is symmetric; policySpec baseline detects partial states |
| Production | None | not touched in B2.2 (D9) |

## 9. Rollback plan

Trigger: any §5 persona row deviating from the matrix, any browser QA breakage, or owner request. Procedure: run the ROLLBACK BLOCK DDL from the migration header via `execute_sql` (staging), then re-run the §5 sweep expecting the BEFORE matrix, then revert the policySpec/test edits (git checkout of the 2 files if not yet committed). Verification of restored behavior = md5s of the 20 quals match the B2.1 snapshot values again. The migration file itself stays in the repo history only if the slice is re-attempted; otherwise it is not committed (nothing is committed without approval anyway).

## 10. Owner decisions / blockers before implementation (Q1–Q7)

- **Q1 (finance writes):** сегодня finance (как и regular/supervisor) может редактировать эти справочники **в своём офисе** (клауза «свой офис» не зависит от роли), и app-код это не запрещает. План сохраняет это. Подтверждаете сохранить (рекомендую — нулевое изменение поведения)? Или урезать finance до read-only на G1-таблицах (это уже расширение слайса)?
- **Q2 (supervisor/regular writes):** подтвердить сохранение текущего поведения — запись только в своём офисе, без расширений.
- **Q3 (program_template):** остаётся офис-скоупным по subtree-модели (рекомендую — статус-кво минус tenant-wide менеджеры)? Альтернатива «общая библиотека на тенант» расширила бы видимость regular-ролей — не рекомендую в B2.2.
- **Q4 (allotment/stop_sale):** остаются на собственном `office_id` (как сейчас, ставится из контекста при создании), subtree-модель — подтвердить.
- **Q5 (один файл или сплит):** рекомендую **одну миграцию 0053 на все 10 таблиц** — предикаты побайтово одинаковы, откат симметричен; сплит не снижает риск. Подтвердить.
- **Q6 (видимое «исчезновение» данных):** подтвердить, что master/finance ПЕРЕСТАНУТ видеть партнёров/отели/тарифы/шаблоны чужих корневых офисов — это цель слайса, но пользователи это заметят.
- **Q7 (процедура):** staging-only, отдельное одобрение перед `apply_migration`, production отложен — подтвердить, что процесс остаётся как в D8–D10.

## 11. Recommended implementation order (future, after Q1–Q7)

1) create `0053_g1_subtree_visibility.sql` (header = rollback block) → 2) `apply_migration` **staging only** → 3) SQL sweep §5 (before-values already captured at implementation start) + write dry-runs (all ROLLBACK) → 4) update policySpec + tests, `npm test/build/lint` → 5) browser QA §6 → 6) verification report **with explicit rollback block** (D10) → 7) HARD STOP → 8) commit only after owner/auditor approval (expected scope: 1 migration + 2 spec/test files + report separately-approved-or-untracked).

## 12. Acceptance checklist (gate for B2.2 implementation PASS)

- [ ] Q1–Q7 answered; scope = exactly 10 tables / 20 policies
- [ ] Migration applied on staging only; 20 policies exist after; quals md5-match the new canonical pair
- [ ] §5 impersonation matrix exact (7 personas × 6 tables, before/after); write dry-runs per §5 all correct and rolled back
- [ ] policySpec updated; **419+ tests green with no weakened assertion**; build+lint green
- [ ] Browser QA §6 per persona PASS; reports/reservations/quotations counts unchanged
- [ ] G4/G5/deny-all/core-0032 untouched (structural tests prove it)
- [ ] Verification report includes rollback block; guard-diff clean outside approved files; no secrets; production untouched
- [ ] HARD STOP honored; commit only after approval

## 13. Final recommendation

B2.2 is **ready for implementation as soon as Q1–Q7 are answered** — the technical design is fully determined by the live snapshot (zero drift), the change is uniform across the 10 tables, rollback is symmetric and embedded, and behavior deltas are limited to master/finance cross-root-office visibility exactly as approved in D3. Recommended answers: Q1 keep, Q3 subtree, Q4 confirm, Q5 one migration. Safest sequencing is §11 with the SQL sweep gating browser QA.

*Plan complete. No migration created/run, no policy changed, no staging write, no app code touched, nothing committed. B2.3+ not started. Awaiting owner answers Q1–Q7.*
