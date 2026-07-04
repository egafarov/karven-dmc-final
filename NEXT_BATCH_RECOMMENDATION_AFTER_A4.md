# Next Batch Recommendation (after A4.1–A4.3)

**Date:** 2 July 2026 · **Recommendation only — nothing implemented.** Branch `p0-implementation`, tracked clean, latest `eef03ec`.
**Sources:** git log/status (verified), `P1_MASTER_PLAN.md`, `P1_A_SETTINGS_PRODUCTION_GAPS_PLAN.md` (§15 owner decisions), `P1_BACKLOG_FROM_P0.md`, `P0_FINAL_WRAPUP_REPORT.md`, `PHASE_4_FIX_BACKLOG_DRAFT.md`, per-batch verification reports.

## 1. Completed status

✅ **P0** (all four items) · ✅ **P1-C** quotation header fields (`e9b29ed`) · ✅ **P1-A1** FX defaults + the one staging migration 0052 (`f0ea38d`) · ✅ **P1-A2 S1+S2** validity/doc texts + commercial defaults (`b7902c1`, `a3c6ff8`) · ✅ **P1-A4.1/4.2/4.3** stamp settings + voucher + invoice rendering (`da57de4`, `2ccbd36`, `eef03ec`) · ⏸ **A4.4 deferred** until real https stamp URLs (show_stamp=false everywhere; mechanism inert). Production untouched throughout; no dependencies; 367/367 tests green.

## 2. What remains in P1

Within the approved **A-sequence (A1→A2→A4→A3→A5)**: **A3 — numbering rules** and **A5 — document integration/verification pass**. After A closes: **B1** users permission-matrix display + deactivation → **B2** multi-office (high-care RLS migration) → **D1/D2** report catalogue → **E** P0-derived polish → **F** exports/dependency items → **G** operational depth. Plus deferred riders: A4.4 (real stamps), sequential numbering (if ever wanted), production migration of 0052 (after full alpha approval).

## 3. Recommended next batch: **P1-A3 — Document numbering rules**

Configurable number patterns for **invoice / reservation / quotation** in `tenant_settings.config.numbering` (tokens `{YY}{MM}{DD}{RAND4}`), defaults = today's formats (`INV-YYMMDD-XXXX`, `R-YYMMDD-XXXX`), plus the one genuinely new piece: **quotations get a number at save** (they have none today — only title+version). Pattern + random tail only, **no sequential counters** (your D6 — no counter table).

## 4. Why A3 next

It finishes the approved A-order while the Settings/config context is warm (fourth reuse of the same parser/action/UI pattern — cheapest implementation cost it will ever have); it's the last A-feature before the small A5 sweep closes P1-A completely; quotation numbers are real daily value for the pipeline and documents; and per D6 it needs **no migration and no approvals** beyond pattern formats. B1 stays next-in-line after A closes — nothing about A3 blocks or delays it.

## 5. Risks

**Low.** Pattern renderer is a pure function with default-equality regression (empty config ⇒ numbers formatted exactly as today — same guard style as A1/S2); existing stored numbers are never renumbered; random-tail uniqueness semantics unchanged (the existing collision guard on reservations stays). Main design point: quotation-number storage — recommend `quotation.snapshot`/existing `title` untouched and a `number` value stored in the snapshot (no schema change) **or** displayed-only derivation; resolved in the A3 plan (one owner decision).

## 6. Migration needed

**No** (D6: pattern + random tail). A sequential `{SEQ}` variant would need a counter table — explicitly deferred.

## 7. Production

**Remains untouched** — as throughout; 0052 production migration still deferred until full alpha approval.

## 8. Owner decisions needed before implementation

1. **Patterns:** confirm formats — proposal: keep `INV-{YY}{MM}{DD}-{RAND4}` and `R-{YY}{MM}{DD}-{RAND4}` as defaults; quotation default `Q-{YY}{MM}{DD}-{RAND4}`. Provide your preferred shapes if different (e.g. brand prefix?).
2. **Quotation number storage:** in the snapshot (no schema change, shown on pipeline + Sales Itinerary) — approve, or defer quotation numbers entirely and configure only invoice/reservation patterns?
3. **Retroactivity:** confirm existing numbers are never changed (strongly recommended).
4. **Where shown:** quotation number on the Sales Itinerary header and `/quotations` list — confirm.

## 9. Proposed implementation slices

**A3.1** pure `lib/settings/numbering.ts` (token renderer + config section + default-equality regression tests) → **A3.2** Settings UI card + save action (same pattern as FX/defaults) → **A3.3** wire `makeInvoiceNumber`/`makeReservationCode` to patterns + quotation number at save + doc/list display → **A3.4** QA (staging flip/restore of a pattern, old numbers untouched) + verification report. One commit after your review.

## 10. Acceptance checklist (batch gate)

- [ ] Empty config ⇒ invoice/reservation numbers byte-identical to today's formats (unit regression)
- [ ] Configured pattern applies to NEW numbers only; all stored numbers unchanged (live check)
- [ ] Quotation number (if approved) assigned at save, shown on pipeline + Sales Itinerary; old quotes show "—"/nothing gracefully
- [ ] Random-tail uniqueness + existing collision guard preserved
- [ ] Settings card admin/master-only (3 layers); merge preserves all other config sections
- [ ] 367-baseline + new tests green; build+lint green; guard paths zero diff; no migration; production untouched; no dependency; nothing committed without approval

---

**HARD STOP.** Recommendation only. Awaiting owner/auditor approval to plan/implement A3 (or a different pick — B1 is the ready alternative if you prefer to jump ahead; A3/A5 would then queue behind it).
