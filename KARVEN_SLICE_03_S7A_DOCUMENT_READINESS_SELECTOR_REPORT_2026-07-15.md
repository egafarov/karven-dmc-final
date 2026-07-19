# KARVEN SLICE-03 / S7a - Pure Document Readiness Selector Foundation

**Date:** 2026-07-15
**Risk tier:** GREEN - pure deterministic library foundation
**Verdict:** `SLICE_03_S7A_READINESS_SELECTOR_COMPLETE`

## 1. Exact base and preflight

- Repository: `C:\DMC SOFT\DMC SOFTWARE`
- Source branch cut from: `feat/slice-02-profit-display-cleanup` @ **`82d549a`** (required source HEAD - verified exact)
- Working branch: **`feat/slice-03-document-readiness-selector`**
- Implementation commit: **`2aeca10`** - `feat: add document readiness selector`
- Documentation commit: **(this documentation commit)** - `docs: verify document readiness selector foundation`

Preflight verified: repository path correct; branch + HEAD `82d549a` exact; recent chain intact
(`82d549a` <- `36b6588` <- `f1fed9d` <- `d67938b` <- `9dc5fa3`); nothing staged; tracked worktree clean
(only pre-existing untracked docs + protected QA artifacts present); protected artifacts preserved;
dev server on `:3000` stopped before the production build (Turbopack holds `.next`). No `git add -A` / `git add .`
was used. No push / PR / merge / deploy; no staging-data change.

## 2. Discovery inventory (read-only, before any edit)

| Concern | Current source | Existing function / type | Duplicate logic? | S7a action |
|---|---|---|---|---|
| Mandatory categories | `lib/reservation/supplierAssignment.ts` | `SUPPLIER_ASSIGNMENT_CATEGORIES` (deep-frozen `["hotel","transport","guide","restaurant"]`) | No | Reused as the canonical deterministic order |
| Category readiness rule | `supplierAssignment.ts` | `isSupplierCategoryReady(state, assignments)` | No | Reused directly (per-category `ready`) |
| Active-assignment filter | `supplierAssignment.ts` | `activeAssignmentsForCategory`, `isSupplierAssignmentActive` (cancelled excluded) | No | Reused directly (counts + readiness) |
| Reservation supplier readiness | `supplierAssignment.ts` | `isReservationSupplierReady(categoryStates, assignments)` | No | Reused directly for aggregate `supplierReady` |
| Rooming-received source | `app/reservations/[id]/supplierAssignmentPanelModel.ts` | `isRoomingReceived(status) => status==="received" \|\| status==="sent_to_hotel"` | Existing (panel-local) | Consumed as an explicit `roomingReceived` boolean input; NOT re-derived in the selector |
| Existing doc-readiness composition | `supplierAssignmentPanelModel.ts` | `buildSupplierPanelModel().doc = { supplierReady, roomingReceived, finalItineraryReady, invoiceReady }` | Existing (panel-local, not shared) | Formalized into the shared pure selector; panel left untouched (no wiring) |
| Final Itinerary renderer | `app/reservations/[id]/final-itinerary/page.tsx` | printable document | N/A | Not touched; future S7 consumer |
| Invoice renderer | `app/invoices/[id]/...` | printable document | N/A | Not touched; future S7 consumer |
| TBA / N/A / transport handling | Final renderer (future) | - | N/A | Encoded as `finalDisposition` (`confirmed`/`tba`/`na`/`internal_only`) for future consumption |

## 3. Existing readiness-helper reuse (not duplicated)

The selector imports exactly four runtime symbols (plus types) from the B1 authority and re-exports none of
its rules:

- `supplierReady = isReservationSupplierReady(input.categoryStates, input.assignments)` - the aggregate is
  the B1 helper on the RAW category states, so a missing OR duplicated category row makes it not-ready (B1
  semantics preserved, not re-implemented).
- per-category `ready = isSupplierCategoryReady(state, input.assignments)` - the B1 category rule.
- `active = activeAssignmentsForCategory(input.assignments, cat)` - the B1 cancelled-exclusion filter.

The only NEW computation is the document-layer projection: counting confirmed/unresolved among the already
filtered active set, mapping `finalDisposition`, and building the `issues` list. None of these re-derive
readiness. `supplierAssignment.ts` was not modified (`git show 2aeca10 --stat` = only the 2 new files).

## 4. Selector contract (final API)

```ts
computeDocumentReadiness(input: DocumentReadinessInput): DocumentReadinessResult

DocumentReadinessInput  = { categoryStates: readonly SupplierCategoryState[];
                            assignments:    readonly SupplierAssignmentState[];
                            roomingReceived: boolean }

DocumentReadinessResult = {
  categories: readonly DocumentReadinessCategory[];   // ordered hotel,transport,guide,restaurant
  supplierReady: boolean;
  roomingReceived: boolean;
  readyForFinalItinerary: boolean;                    // supplierReady && roomingReceived
  readyForInvoice: boolean;                           // supplierReady && roomingReceived
  finalItineraryHardBlocked: false;                   // literal type
  invoiceHardBlocked: false;                           // literal type
  canGenerateFinalItinerary: true;                    // literal type
  canIssueInvoice: true;                               // literal type
  issues: readonly DocumentReadinessIssue[];
}

DocumentReadinessCategory = { category; status; ready; isNA;
                              activeCount; confirmedActiveCount; unresolvedActiveCount;
                              finalDisposition: "confirmed"|"tba"|"na"|"internal_only" }

DocumentReadinessIssue = { code: "SUPPLIER_CATEGORY_UNRESOLVED"|"ROOMING_NOT_RECEIVED"; category? }
```

The selector accepts NO Supabase client / React state / role / route / document type and performs NO I/O
(per the required-inputs restraint).

## 5. Exact manifest and changed files

Within the 4-file cap (2 used): **exactly 2 product/test files**, both new, in commit `2aeca10`:

- `karven-app/src/lib/reservation/documentReadiness.ts` (+121)
- `karven-app/src/lib/reservation/documentReadiness.test.ts` (+242)

No third supplier-assignment export change was needed. Docs commit changes exactly 2 files:
`LEGACY_ALPHA_OWNER_DECISION_LEDGER_2026-07-14.md` + this report.

## 6. Per-category semantics

For each of the four mandatory categories (in canonical order): a missing row falls back to a synthetic
`not_started` state (never ready); `status`, `ready` (B1), `isNA` (`status === "na"`), and the three counts
(`activeCount`, `confirmedActiveCount`, `unresolvedActiveCount = activeCount - confirmedActiveCount`) are
exposed. Cancelled assignments are excluded from every count and from readiness (they are B1-inactive).

## 7. Document-readiness semantics

`readyForFinalItinerary === readyForInvoice === supplierReady && roomingReceived`. Both are readiness
STATUS only. `roomingReceived` is taken verbatim from the explicit input boolean - never inferred from guest
count, phase, or itinerary.

## 8. Non-blocking semantics

`finalItineraryHardBlocked` and `invoiceHardBlocked` are `false` **literal types**; `canGenerateFinalItinerary`
and `canIssueInvoice` are `true` **literal types**. Because they are literals in the result interface, a
consumer cannot flip readiness into a gate without a type error - readiness and issuance permission are
different concepts, enforced by the type system.

## 9. Invoice soft-warning issue model

`issues` is deterministic: for each not-ready category (canonical order) a
`{ code: "SUPPLIER_CATEGORY_UNRESOLVED", category }` entry, followed by a single `{ code: "ROOMING_NOT_RECEIVED" }`
when rooming is not received. Typed issue codes, not UI copy. Transport participates: an unresolved transport
category emits its `SUPPLIER_CATEGORY_UNRESOLVED` issue (with the category enum, never a supplier name) and
keeps `supplierReady` false - but never produces a hard Invoice block.

## 10. Final-disposition model + TBA/N/A proof + transport-suppression proof

`finalDisposition = cat === "transport" ? "internal_only" : isNA ? "na" : ready ? "confirmed" : "tba"`.

- **Hotel / guide / restaurant:** N/A category -> `na` (checked before `ready`, so N/A never collapses to
  `confirmed` and never becomes `tba`); ready-with-confirmed -> `confirmed`; anything else (not_started,
  in_progress, complete-but-unconfirmed) -> `tba`. **N/A != TBA is proven** by tests 3 / 14.
- **Transport:** `internal_only` in EVERY state (na, ready, unresolved) - test 16. The whole result carries
  no `name`/`company` field; test 18 asserts `JSON.stringify(result)` matches neither `/name/i` nor
  `/company/i`. **No transport supplier/company name is ever produced** - proven by tests 16 / 17 / 18.

## 11. Purity / no-mutation proof

Only import is the sibling pure module `./supplierAssignment` - no React / Next / Supabase / DB / server-action
/ env import, no I/O, no `Date.now` / `Math.random`, no hidden state. All work is `filter` / `map` over inputs
into fresh objects; the local `issues` array is built and returned. Test 20 freezes the inputs
(`Object.freeze`), runs the selector, and asserts a byte-identical `JSON.stringify` before/after plus deep
equality of the frozen arrays - no throw, no mutation. Output is deterministic (canonical category + issue
order).

## 12. Tests / lint / build totals (independently re-run)

- **Vitest:** `Test Files 97 passed (97)`, `Tests 1452 passed (1452)` (baseline 1430 + 22 new; nothing weakened).
- **ESLint:** `23 problems (0 errors, 23 warnings)` - all pre-existing (next/no-img-element + 2 unused-vars in
  `src/app/**`); **0** issues in the 2 new files.
- **Build:** `next build` -> `Compiled successfully`; `Finished TypeScript` with **0 errors**; static generation
  completed (exit 0).

All 20 required invariants are pinned by the 22 tests: 1 order; 2 missing-row default; 3 na ready; 4 complete-0-active
not ready; 5 complete-unconfirmed not ready; 6 complete-all-confirmed ready; 7 cancelled ignored; 8 multiple active;
9 all-four-required; 10 rooming-false gates; 11 rooming-true+ready; 12 non-hard-blocked all states; 13 unresolved->tba;
14 na->na (not tba); 15 confirmed->confirmed; 16 transport internal_only; 17 transport unresolved still warns;
18 no transport company name; 19 issue order; 20 no mutation (+ 2 integration cases).

## 13. Six reviewer verdicts (final 2-file diff + test evidence)

| Lane | Focus | Verdict |
|---|---|---|
| A | Domain-rule reuse (B1 reused, not duplicated/altered) | **PASS** |
| B | LEG-024/025 semantics (soft-warning, TBA/N-A, transport suppression) | **PASS** |
| C | Purity & type design (deterministic, no I/O, no mutation, consumer-safe) | **PASS** |
| D | Edge-case completeness (missing/na/cancelled/multiple/zero/rooming) | **PASS** |
| E | Scope & regression (no UI/doc/loader/schema/RLS/role/pricing/workflow change) | **PASS** |
| F | Future-consumer suitability (S4/S7 consume without reimplementing / name leak) | **PASS** |

## 14. Runtime rationale (no authenticated runtime)

Per the slice rule: no UI / document / route / runtime behavior changes (pure library, not wired into any
consumer), and all outputs are covered by deterministic unit + integration tests - so no authenticated browser
runtime or owner visual approval is required. The production build was still run and is green. No UI/document
runtime verification is claimed.

## 15. Evidence gates

- `git diff --cached --check`: clean (exit 0) - no whitespace errors, no conflict markers.
- Secret scan on the staged diff (`password|secret|api[_-]?key|apikey|access[_-]?token|bearer|BEGIN RSA|BEGIN
  OPENSSH|BEGIN PRIVATE|AKIA|xox[baprs]`): **no matches**.
- Protected QA artifacts `.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`: untouched (still untracked,
  never staged).

## 16. Decision-ID statuses

- **LEG-024 -> IMPLEMENTING** (soft-warning invoice model encoded + test/build-verified; no Invoice consumer wired).
- **LEG-025 -> IMPLEMENTING** (Final disposition + transport suppression + N/A!=TBA encoded + verified; no Final
  consumer wired).
- **S7 is NOT marked complete.** They can move to VERIFIED_DONE only in later S4/S7 consumer slices carrying
  UI/document/runtime evidence.

## 17. Explicit deferred consumer work (S4 / S7)

Not done in this slice (foundation only), each a later consumer slice: wire `computeDocumentReadiness` into the
Final Itinerary renderer (render `confirmed` suppliers, `tba` placeholders, omit `na`, suppress transport names
via `internal_only`); into the Invoice surface as soft warnings from `issues`; into programme composition; and
into reservation readiness badges. Those slices supply the authenticated runtime / owner visual evidence.

---

**Final verdict:** `SLICE_03_S7A_READINESS_SELECTOR_COMPLETE`


---

## 18. Correction R1 - Invariant 21 (duplicate category rows)

**Corrective commits (append-only; initial `2aeca10` + `72d4f41` preserved UNCHANGED):**

- `6d57bfd` - `fix: handle duplicate supplier category rows in readiness selector`
- (this documentation commit) - `docs: record slice 03 duplicate-row invariant verification`

History: initial impl `2aeca10` -> initial docs `72d4f41` -> corrective impl `6d57bfd` -> corrective docs. The original SLICE-03 history is preserved, not erased.

### Defect (found before any consumer wiring)

The initial selector derived each category's `ready`/`isNA` from `matching[0]`. With DUPLICATE rows for one mandatory category, category-level `ready` could be `true` (disposition `confirmed`) while the aggregate `supplierReady` was already `false` (B1 `isReservationSupplierReady` rejects `states.length !== 1`) - an internally inconsistent readiness result a later Final/Invoice consumer must never receive. No consumer was wired, so no runtime behaviour was affected.

### Fix

Per-category `ready` and `isNA` are gated on `hasExactlyOneState = matching.length === 1`:

```ts
const hasExactlyOneState = matching.length === 1;
const ready = hasExactlyOneState && isSupplierCategoryReady(state, input.assignments);
const isNA  = hasExactlyOneState && state.status === "na";
```

Missing (0) or duplicate (>1) rows are now UNRESOLVED at category level: `ready=false`, `isNA=false`, disposition `tba` (transport stays `internal_only`), `SUPPLIER_CATEGORY_UNRESOLVED` emitted, `supplierReady=false`, other categories unaffected, assignment counts unchanged. B1 is reused (the guard mirrors `isReservationSupplierReady`'s own `states.length !== 1` rule), not duplicated.

### Invariant 21 - new tests (all 10 proof points)

Three tests pin it: (1) duplicate hotel with a single-row **control** proving the first row alone would be ready, then the duplicate -> `ready:false` / `isNA:false` / `tba` / `SUPPLIER_CATEGORY_UNRESOLVED` / `supplierReady:false`, other categories still ready, deterministic category + issue order; (2) EVERY hotel/guide/restaurant duplicated -> `ready:false` + disposition `tba`; (3) duplicate transport -> `internal_only` + still emits `UNRESOLVED` + `supplierReady:false`, others ready. No existing invariant weakened.

### Gates + reviews (at corrective commit `6d57bfd`)

Vitest **97 files / 1455 tests passing** (was 1452; +3). ESLint **0 errors** (23 pre-existing warnings; 0 in the 2 files). `next build` **Compiled successfully; TypeScript 0 errors**. `git diff --cached --check` clean; secret scan = no matches. Six review lanes on the cumulative SLICE-03 state - A domain-rule reuse, B duplicate-row consistency, C LEG-024/025 semantics, D edge cases, E purity/scope, F future-consumer safety - **all PASS**. No authenticated runtime required (pure lib, no consumer wired); production build still run.

### Decision-ID statuses (unchanged by the correction)

`LEG-024` -> **IMPLEMENTING**; `LEG-025` -> **IMPLEMENTING**; **S7 remains incomplete**; no consumer wired.

---

**Correction verdict:** `SLICE_03_DUPLICATE_ROW_INVARIANT_CORRECTED`
