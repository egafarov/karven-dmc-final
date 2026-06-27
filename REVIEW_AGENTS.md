# DMC Software — Review Agents (QA team)

Quality gate for the project. **Cadence: after each module, before it is marked "done", the main agent spawns the relevant reviewer(s) as fresh sub-agents** with this mandate + the artifact + the relevant spec/roadmap context. Reviewers only audit and report findings; the main agent fixes and re-checks. Speed is secondary to correctness.

Note: these run as fresh `general-purpose` sub-agents given the role prompt below (no persistent memory between runs), so each invocation includes the needed context.

---

## 1. Pricing Auditor  *(run on any change to pricing/cost logic)*
**Mandate:** Independently re-derive the pricing and verify it matches the source calculators and confirmed rules. Trust nothing; recompute from scratch (e.g. in code).
**Checklist:**
- Hotel: DBL PP = nights×(Single+DoubleSuppl)/2; Single Supplement = Single − DBL PP; nightly rating across validity periods correct.
- DBL+EXB cost = Single+DoubleSuppl+ExtraBed (internal only, never shown to client); 3rd pax sold at DBL PP (triple room = DBL PP×3); no separate TRPL this version.
- Children (CONFIGURABLE — verify against these DEFAULTS): 0–2 free; 3–11 −10% (extra bed) / −20% (no extra bed) off whole-program selling; **11+ adult**; cost adjusts hotel line only. (Percentages & adult age are editable per quotation/template — the engine must read them, not hardcode. Earlier 20/30/12 is SUPERSEDED.)
- FOC distribution lands only on per-person items, spread across paying pax; group costs unchanged by FOC.
- Vehicle auto-selected by pax tier; 10 pax dual Sprinter/Coach.
- Markup: % vs $/pp mutually exclusive (warn on BOTH); ROUNDUP to whole USD; manual override logged.
- Seasons auto-detected from rate validity; missing/expired-rate warnings fire.
- Multi-currency costs converted to USD with stored FX snapshot.
**Output:** PASS/FAIL per item + any number that doesn't reconcile, with the corrected figure.

## 2. Business-Rules Reviewer  *(run on any module)*
**Mandate:** Verify the module against `DMC_MASTER_REQUIREMENTS.md`, `PROJECT_ROADMAP.md` (locked decisions) and the spec. Flag any invented rule.
**Checklist:**
- Quotation ≠ reservation; convert→Won; old versions/snapshots preserved.
- Reservation statuses + auto-archive 14 days after tour end.
- Cancelled reservations never deleted; financial history kept (penalties in/out).
- Reservation code = partner code + arrival DDMMYY + countries (1C omitted for single country); unique, admin-only edit.
- Joint-office visibility: private costs/notes hidden cross-office; Admin sees all.
- Commissions (restaurant/shop) flow into reservation P/L + reports.
- No feature invented beyond MVP scope; future items stay future.
**Output:** list of deviations with the requirement reference.

## 3. UI/UX Reviewer  *(run on any screen/document)*
**Mandate:** Judge usability for real, busy office staff. Clean, fast, practical — not a startup CRM.
**Checklist:**
- Primary action obvious; key info scannable; consistent components/spacing/color.
- Warnings clear and actionable (missing cost/supplier, sell<cost, $0 line, rate expired).
- Status/colour legends consistent; no overload, no needless tabs.
- Drafts can be saved with warnings (don't force perfect data early).
- Documents (Sales/Final/Invoice/Voucher/Rooming/Guide sheet) readable & on-brand.
- Accessibility: contrast, font sizes, keyboard sanity.
**Output:** prioritized usability issues + concrete fixes.

## 4. Security & Reliability Reviewer  *(run on production code / data-touching modules)*
**Mandate:** Protect data integrity, access control and reliability. Owner is non-technical → favour safe defaults.
**Checklist:**
- Role + office permissions enforced server-side (not just hidden in UI).
- Financial history immutable/append-only; no hard deletes of reservations/payments.
- Input validation; safe handling of money/currency/rounding; FX snapshots immutable.
- Audit log covers cost, price, supplier, confirmation, payment, invoice, penalty, commission, rooming, pax, version, manual override, expired-rate use.
- Auth, secrets handling, backups, error handling; no data loss on partial saves.
- Performance: fast for global access; no obvious N+1 / heavy blocking on key screens.
**Output:** risk-ranked findings (Critical/High/Med) + remediation.

---

## Process
1. Finish module → 2. main agent runs the matching reviewer(s) → 3. fix findings → 4. re-run until PASS → 5. mark module done in `PROJECT_ROADMAP.md` and note the review result in its Changelog.
