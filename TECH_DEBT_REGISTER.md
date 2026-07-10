# Karven DMC — Technical Debt Register

Project-wide tracker of known technical debt. Each item records: ID, priority, location, the issue, why it is not a blocker, and the fix. Debt listed here is **NOT** a release blocker unless a line explicitly says otherwise. Add items as they are discovered; when resolved, mark the item with the resolution date + commit rather than deleting it.

**Priority key:** HIGH = fix soon, real risk under partial failure · MEDIUM = latent, fix when convenient · LOW = minor / cosmetic / robustness.

---

## Opened by the CORE-2A (AQA-023) closeout — 2026-07-10

Every item in this section is **NOT blocking CORE-2A**. CORE-2A closed with verdict `CORE-2A_COMPLETE_WITH_TECH_DEBT`.

### HIGH

**TD-2A-01 — Non-atomic `savePlanItems()`**
- Location: `karven-app/src/app/constructor/actions.ts:53–72`
- Issue: replaces a plan's items via `delete().eq("plan_id", …)` (line 58, whose error is **not** captured) then a separate `insert` (line 67), with no transaction. On a transient partial failure between the two statements the plan's items are lost from the DB; a silently-failed delete followed by a successful insert yields duplicates.
- Why not blocking: no deterministic failure path (inserted rows are pre-validated); transient-only; user-recoverable (the client keeps the item list in memory with `dirty=true` for retry); affects draft-programme items only — no reservations, invoices, money or PII; the pattern pre-dates CORE-2A and is outside its acceptance criteria.
- Fix: move delete + insert into one Postgres RPC / transaction and check the delete error.

### MEDIUM

**TD-2A-02 — Stale `Builder` state without `key={plan.id}`**
- Location: `karven-app/src/app/constructor/ConstructorClient.tsx:85` (Builder state seeded at lines 89–94)
- Issue: `<Builder>` seeds all editable state from props via `useState` with no `useEffect` resync and no `key`. A direct `?plan=A → ?plan=B` navigation keeps plan A's name/nights/countries/halal/items and could overwrite plan B on Save.
- Why not blocking: not reachable through any in-app path — the drafts list (`plan=null`) always interposes an unmount boundary; only a manual URL edit, bookmark, or deep link between two plan URLs triggers it.
- Fix: add `key={plan.id}` to `<Builder>` (one line).

### LOW (remaining review observations)

- **TD-2A-03** — `deletePlan` performs no affected-row check (`actions.ts:43–44`); an RLS-denied or nonexistent id returns silent success. Fails closed (not a breach). Fix: check `.select()` rows like `updatePlan` does.
- **TD-2A-04** — `normalizeNights` uses `Math.round` (accepts 2.5→3) while `daysFromNights` rejects non-integers (`drafts.ts:24`) — inconsistent; add a test and align the behaviour.
- **TD-2A-05** — items can persist on a `day_no` beyond `nights+1` (`actions.ts:60`); no server-side clamp to the plan's range.
- **TD-2A-06** — `overlaps()` containment false-negative (`conflicts.ts:10–12`): a long event fully containing a later short event can be missed. **Pre-existing, UNCHANGED by CORE-2A**, advisory-only. Fix: running-max-end sweep.
- **TD-2A-07** — country codes `{AZ,GE,AM,TR}` and nights range `1..30` are triplicated across `drafts.ts`, `drafts.test.ts`, and `0062_*.sql`; the first unit test is self-referential — no single source of truth.
- **TD-2A-08** — `page.tsx` single-plan loader uses `select("*")` (`page.tsx:36`) — RLS-bounded over-fetch, inconsistent with the column-scoped list query.
- **TD-2A-09** — migration `0062` has no down/rollback script, adds CHECK constraints without `NOT VALID`, and its idempotency guards match on `conname` only — robustness / large-table nits.
- **TD-2A-10** — no automated integration/E2E test of the server-action write path or RLS isolation (pure-unit coverage only).
- **TD-2A-11** — intermittent production RSC 503 responses of unconfirmed cause observed during B5; non-blocking in the tested flows; origin and relationship, if any, to the release not established. Watch via read-only logs.

---
*Register opened 2026-07-10 at the CORE-2A closeout. Update this file when debt is added or resolved (note the date + commit).*
