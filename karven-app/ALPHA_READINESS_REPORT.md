# Karven — Alpha Readiness Report
_Date: 2026-06-30 · Scope: safety, correctness, auditability, deployment readiness (no new product features)._

This report covers the controlled hardening phase requested before any production deployment.
**Production deployment was NOT started.** Six priorities were addressed; status and residual risk below.

---

## 1. What was implemented

### P2 — Append-only audit log (migration 0036) — DONE
- New `audit_log` table: `actor`, `created_at`, `table_name`, `row_id`, `action`, `before_json`,
  `after_json`, `reason`.
- Captured by a `SECURITY DEFINER` trigger on all sensitive tables: `reservation` (status),
  `reservation_cost` (supplier costs + penalties), `reservation_commission` (commissions + partner
  penalties), `payment`, `invoice` (lines), `reservation_segment` (segment prices), `optional_tour`,
  `guide_cash`, `profile` (role/office changes).
- **Trigger-based, so application code cannot bypass it.** Append-only: read access is limited to
  Admin/Master/Finance of the same tenant; there is **no** INSERT/UPDATE/DELETE policy, so no client
  can alter or erase history.
- `reason` is captured from a transaction-local `audit.reason` setting (ready for correction flows);
  the big frozen `snapshot` blob is stripped to keep the log lean.

### P3 — Financial locking — DONE
- **Post-start:** Regular/Supervisor cannot edit financial values once the tour starts (enforced
  server-side in `costActions.ts` via `assertCanEditMoney`). Per your spec, **Finance** is now allowed
  alongside Master/Admin to make post-start corrections (previously Master/Admin only).
- **Archived = immutable (migration 0037):** a DB trigger blocks `UPDATE`/`DELETE` on
  `reservation_cost`, `reservation_commission`, `reservation_segment` and `invoice` whenever the parent
  reservation is `archived` — for **every** role and code path. `INSERT` stays allowed, so corrections
  are made as **adjustment/correction entries**, never silent edits.
- Adjustment entries added to an archived reservation **require a reason** (server-side check), and the
  before/after + reason are recorded in `audit_log`.

### P1 — RLS verification (`RLS_TEST_PLAN.md`) — DONE (Part A run; Part B ready)
- Created `RLS_TEST_PLAN.md` with structural checks (runnable now) and runtime per-role/per-tenant
  behaviour cases (impersonation in a rolled-back transaction).

### P5 — Backup & rollback (`DEPLOY.md` §5) — DONE (documentation)
### P6 — Cron monitoring (`DEPLOY.md` §6) — DONE (documentation + job verified)

### P4 — Invoice correction policy — RECOMMENDATION ONLY (not coded, as instructed)
See §5 below.

---

## 2. What was verified (against the live database, 2026-06-30)

- **RLS on every table:** 0 tables with RLS disabled. ✅
- **Policies present:** all financial/business tables have read+write policies; `audit_log` is
  SELECT-only (append-only). ✅
- **No self-escalation:** `authenticated` holds `UPDATE` on `profile(full_name)` **only** — `role`,
  `office_id`, `tenant_id` cannot be changed by the user (column-level privilege, migration 0011). ✅
- **Identity cannot be spoofed:** `auth_role/auth_tenant_id/auth_office_id` are `SECURITY DEFINER` and
  read the caller's own `profile` row by `auth.uid()`, not from client input. ✅
- **Service-role isolation:** `SUPABASE_SERVICE_ROLE_KEY` is read only in `lib/supabase/admin.ts`
  (`import "server-only"`), used only by the admin Users module. ✅
- **Audit trigger works:** verified live in a rolled-back transaction — an UPDATE produced an
  `audit_log` row with correct before/after and the supplied reason. ✅
- **Archived lock works:** verified live in a rolled-back transaction —
  `update_blocked = true`, `insert_allowed = true`. ✅
- **Auto-archive cron exists & active:** `archive-completed-reservations`, `0 2 * * *`, active. ✅
- **Test suite:** 168/168 unit tests pass (incl. updated phase rule with Finance privileged). ✅

---

## 3. What remains risky / not yet proven

- **RLS Part B not executed.** The structural guarantees are strong and verified, but the *behavioural*
  per-role/per-tenant assertions (B1–B8 in the test plan) have **not been run against seeded users**,
  because that needs a multi-tenant fixture in a staging project. This is the single most important
  pre-staging manual step.
- **`reason` wiring is partial.** The `audit_log.reason` mechanism exists and is enforced for archived
  adjustment entries, but normal post-start corrections record their reason in the row's note/variance
  fields (still captured in `before/after`), not yet in `audit_log.reason`. Full reason-on-every-edit
  would route those edits through an RPC (small follow-up, not required for alpha).
- **Payments are intentionally outside the archived hard-lock.** Payment corrections use the existing
  **void** mechanism (auditable, reversible) rather than the archived UPDATE block, so a payment can
  still be voided after archive. This is by design (void = the safe correction path) but worth a
  conscious sign-off.
- **No automated alerting** if the cron job fails — detection is currently a manual query (documented).
- **Money math uses JS floats with explicit rounding.** No drift found in audits and all DB money
  columns are `numeric(_,2)`, but the stricter integer-cents module remains unused. Acceptable for
  alpha; revisit only if any rounding discrepancy is observed with real data.
- **Deferred (known, non-blocking):** `postcss` moderate advisory inside Next; UI component
  consolidation; FOC received-vs-granted; museum open-day catalogue.

---

## 4. Manual tests required before staging

1. **Run RLS_TEST_PLAN Part B** in a staging project with the seeded fixture (two tenants, offices,
   one user per role). All cases must report **Pass**. _(highest priority)_
2. **Full operational click-through** under a real login: quotation → Sales Itinerary → convert →
   cost lines / payments / P&L → Invoice → Voucher / Rooming / Guide sheet → Reports.
3. **Role smoke test:** sign in as Regular and confirm no P&L/profit figures are visible and other
   offices' data is not returned.
4. **Archived correction flow:** archive a test reservation, confirm direct edits are blocked and an
   adjustment entry (with reason) is accepted and audited.
5. **Audit log review:** make a few sensitive edits, then confirm `audit_log` shows correct
   actor/before/after.
6. **Cron:** confirm `cron.job_run_details` shows a successful run after the first scheduled 02:00.

---

## 5. P4 — Invoice correction recommendation (decision needed before coding)

**Current behaviour:** an invoice locks on send (`updateInvoice` rejects anything but `draft`).
Statuses: `draft → {sent, cancelled}`, `sent → {paid, cancelled}`. One invoice per reservation
(creation is idempotent on `reservation_id`).

**Recommendation for MVP: Option A — cancel + reissue.**
- Why: Finance in this version is **operational, not tax accounting** (no VAT/ƏDV). A formal **credit
  note** (Option B) is an accounting instrument whose value is tax/audit traceability you have
  explicitly deferred. Option A gives the same operational result (a correct invoice the partner pays)
  with far less surface area, and the new `audit_log` already preserves the full who/what/why trail
  that a credit note would otherwise provide.
- Flow: mark the wrong invoice `cancelled` (require a reason → audit), then issue a **new** invoice for
  the reservation with corrected lines. The cancelled invoice is never deleted (history preserved).

**Implementation effort (small, ~½ day) — not yet done:**
1. Allow `createInvoice` to create a **new** invoice when the existing one is `cancelled` (today it is
   idempotent and would return the cancelled one).
2. Add a simple invoice **number/sequence** so the reissue is clearly a separate document.
3. Require a **reason** when cancelling a sent invoice (write it via the `audit.reason` setting so it
   lands in `audit_log.reason`).
4. UI: a "Cancel & reissue" action on a sent invoice.

**When to choose Option B (credit note) instead:** only once real tax/VAT accounting is introduced
(a future milestone). At that point credit notes become necessary for compliance; building them now
would be premature.

> Decision required from you: confirm **Option A** for alpha (recommended), or request Option B.

---

## 6. Staging safety verdict

**Safe to deploy to _staging_ — yes, with one gate.** The data-safety foundations (tenant isolation,
no self-escalation, service-role isolation, append-only audit, archived immutability) are implemented
and verified at the database level, and the full test suite is green. The **one blocking gate before
staging is running RLS_TEST_PLAN Part B** against seeded users to confirm the policies behave as
designed for each role across two tenants.

**Not yet safe for _production_** until: (a) Part B passes, (b) the manual click-through (§4) is done
with real data, (c) the Supabase dashboard hardening in `DEPLOY.md §3` (disable public signup, enable
leaked-password protection) is applied, and (d) `SUPABASE_SERVICE_ROLE_KEY` is set in the host so the
Users module works. None of these are code changes — they are operational steps.
