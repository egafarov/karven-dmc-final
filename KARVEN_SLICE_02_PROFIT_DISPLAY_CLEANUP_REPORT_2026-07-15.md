# SLICE-02 — Profit Display Cleanup & Provisional State Wording — Implementation Report (2026-07-15)

## 1. Exact base & preflight
- Repository `C:\DMC SOFT\DMC SOFTWARE`. Source branch `feat/slice-01b2c-builder-shell-alignment`; required base HEAD `d67938b` (verified). Recent commits intact: `d67938b`, `9dc5fa3`, `7179d5b`, `f9c84ed`, `ed8671f`.
- Fresh working branch cut from `d67938b`: `feat/slice-02-profit-display-cleanup`. Preflight: correct path/branch/HEAD; nothing staged; tracked worktree clean; pre-existing untracked docs + protected QA artifacts preserved. Implementation commit `f1fed9d`.

## 2. Complete percentage inventory (authoritative filesystem search of `karven-app/src`)
The only profit/margin **percentage** field in the app is `marginPct`.

| File / surface | Field/label | Category | Visible? | Role | Action |
|---|---|---|---|---|---|
| reservations/[id]/ReservationDetailClient.tsx | P&L `Margin` stat `${pl.marginPct}%` | REMOVE_PROFIT_PERCENTAGE | yes | canP | removed; Profit re-worded |
| reports/page.tsx | `Margin` col ×4 tables + Total `{tvMargin}%` | REMOVE_PROFIT_PERCENTAGE | yes | canP | removed |
| lib/reports/exportCsv.ts | `Margin %` CSV col (5 exports) | REMOVE_PROFIT_PERCENTAGE | yes (export) | canP | removed |
| lib/reports/grouping.ts | `margin` in ReportRow/GroupSummary + sort key | REMOVE (view-model) | no | — | removed |
| lib/reservation/pl.ts | `marginPct` in PL + reservationPL() | REMOVE (view-model) | no | — | removed |
| pricing/page.tsx | tier `Margin` col `{num(m,1)}%` | REMOVE_PROFIT_PERCENTAGE | yes | canP | removed |
| quote/QuoteClient.tsx | tier `Margin` col `{num(m,1)}%` | REMOVE_PROFIT_PERCENTAGE | yes | canP | removed (display only) |
| lib/pricing/engine.ts | `marginPct()` pure function | INTERNAL_ONLY_REVIEW | no | — | KEPT (engine; feeds quote persistence) |
| quote/QuoteClient.tsx:240 | `results[].margin` (persisted snapshot) | KEEP (persistence) | no | — | KEPT (no persistence change) |
| pricing/quote/settings/multi | `Markup %` (`t.pct`) inputs | KEEP_MARKUP_INPUT | yes | authorized | KEPT |
| partners / restaurants | `commission_pct` | KEEP_UNRELATED_PERCENTAGE | yes | — | KEPT |
| optionals / reservations | `guide_pct` / `tl_pct`, child discounts | KEEP_UNRELATED_PERCENTAGE | yes | — | KEPT |
| quotations/QuotationsClient.tsx | Win-rate `${wr}%` | KEEP_UNRELATED_PERCENTAGE | yes | — | KEPT |
| optionals/OptionalsClient.tsx | `Margin pp` = `usd(pl.net)` (monetary) | KEEP (monetary, not %) | yes | canP | KEPT |

## 3. Markup vs margin classification
- **Markup %** (`t.pct`): pricing INPUT (cost→sell). Preserved everywhere; labels still say "Markup %"; never relabelled; no formula change.
- **Margin %** (`marginPct` = (sell−net)/sell·100): profit OUTPUT presentation. Removed from all user-facing surfaces + exports + view-models (LEG-020). Engine function kept (internal; feeds the persisted quote snapshot only).

## 4. Exact manifest & files changed
Product/test (implementation commit `f1fed9d`), 11 files, +123/−100:
1. `app/reports/page.tsx` — remove Margin display (4 tables + footer) + margin from 5 CSV payloads + `tMargin`/`tvMargin` + row field; colSpan 13→12; `!canP` notice.
2. `app/reservations/[id]/ReservationDetailClient.tsx` — remove Margin stat; Profit stat → `activeLines`-based wording; grid 5→4.
3. `app/pricing/page.tsx` — remove Margin column + `marginPct` import + orphaned `num()` helper.
4. `app/quote/QuoteClient.tsx` — remove tier Margin display (kept `results[].margin` + import).
5. `lib/reports/exportCsv.ts` — remove `margin` from 4 types + 2 HEAD consts + 3 serializers.
6. `lib/reports/grouping.ts` — remove `margin` from ReportRow/GroupSummary + sort key + `displayMargin`.
7. `lib/reservation/pl.ts` — remove `marginPct` from PL + `reservationPL()`.
8–10. `lib/reservation/pl.test.ts`, `lib/reports/exportCsv.test.ts`, `lib/reports/grouping.test.ts` — updated (drop margin pins → no-Margin layout).
11. `lib/reports/profitDisplayCleanupS02.test.ts` — NEW source-pin test (+60).

Docs commit (`docs: finalize profit display cleanup verification`): `LEGACY_ALPHA_OWNER_DECISION_LEDGER_2026-07-14.md` + `KARVEN_SLICE_02_PROFIT_DISPLAY_CLEANUP_REPORT_2026-07-15.md`.

## 5. UI changes
- Reservation P&L card: 5 stats → 4 (Revenue, Supplier cost, Commission, Profit-state). No Margin. Profit stat: 0 active cost lines → `Profit not calculated`; else `Provisional profit` + USD amount. No `Final profit`.
- Reports: Margin column gone from P&L-by-office, by-month, by-partner, management + Total; monetary columns unchanged; `!canP` notice now "Profit and cost are visible…".
- Pricing Engine & Quote: tier "Margin" column gone; Markup % + monetary columns stay.

## 6. Export changes
Removed the `Margin %` column from all P&L CSVs (all-rows, filtered, by-office, by-month, by-partner) via the 4 exportCsv types + `HEAD_FINANCE`/`HEAD_FINANCE_GROUP` + 3 serializers. Preserved: monetary columns, filenames, RFC-4180 format, `CSV_BOM`, formula-injection defence, role stripping (canP), row scope, totals. Client-facing invoice/itinerary documents untouched.

## 7. Selector/view-model decision
`marginPct` (PL) + `margin` (ReportRow/GroupSummary/ByOffice/ExportRow) were presentation-only with NO non-display consumer after a full usage check → removed from the view-model/return types (per prompt §3D). The engine `marginPct()` function IS used by internal logic (the quote's persisted snapshot `results[].margin`) → kept unchanged. No monetary field consumes `marginPct`.

## 8. Calculation no-change proof
`git diff --stat` on `lib/pricing/engine.ts`, `lib/finance`, `lib/auth`, `lib/quote`, `lib/reservation/optionals.ts` = **EMPTY**. `reservationPL` profit formula (`revenue − cost + commission`, `round2`) unchanged; `money()`/rounding/currency unchanged; no pricing/tier/snapshot/duration logic touched. Reviewer B PASS.

## 9. Role/confidentiality no-change proof
All removed margin surfaces were already inside the existing `canP` (Admin/Master/Finance) gate — unchanged. No RLS/role/capability/visibility file touched (`lib/finance/visibility.ts`, `lib/auth/capabilities.ts` absent from the diff). Security-sweep tests (which assert "margin" never leaks to low-priv views) untouched and green. Regular markup access remains distinct from P&L access. Reviewer D PASS.

## 10. Tests / lint / build
vitest **96 files / 1430 tests passing** (baseline 1425 +6 −1); eslint **0 errors** (23 pre-existing warnings); next build **Compiled successfully, TypeScript 0 errors**. All self-run on the committed tree.

## 11. Authenticated runtime evidence (production build)
`next build` + `next start` on `:3000`, owner login `admin@a.test`, production mode:
- Reports: P&L-by-office (Office/Reservations/Revenue/Cost/Profit) + by-month (…/Op.income/Profit/AR/AP) show NO Margin column; monetary figures intact (AZ Revenue USD 112,243 / Cost 7,019 / Profit 105,575). No console errors.
- Pricing Engine: Markup % (11/12/17/16) present; NO Margin column; Net/Sell/Triple-net intact.
- Quote Builder: renders correctly (persisted snapshot intact); Markup % present; no tier Margin column.

## 12. No-cost & cost-present evidence
- **No-cost:** reservation `R-260709-8FD8` — Revenue USD 18,441.20, **0 supplier cost lines** ("No cost lines", "No supplier costs yet"). P&L card Profit stat = **`Profit not calculated`** (hint "no supplier costs entered yet"); NO false monetary profit; NO Margin stat. Confirms the `activeLines.length === 0` truthful path (revenue ≠ 0 yet no fabricated profit).
- **Cost-present (authenticated runtime — 2026-07-15 follow-up, gap closed):** reservation `AUDIT-VISUAL-001` (`aa000000-0000-4000-8000-000000000001`, Confirmed, WINGON) — **6 active supplier cost lines** (amounts 1,412 / 706 / 1,059 / 471 / 529 / 176 AZN; statuses pending/confirmed, none cancelled; card hint "6 lines"; `TOTAL COST (USD) USD 4,352.93`). P&L card label = **`Provisional profit`**, value **USD 7,597.66** (= Revenue USD 11,600.00 − Supplier cost USD 4,352.93 + Commission USD 350.59 — monetarily consistent). NO `Margin`/`Margin %` stat; NO `Final profit`; **no console errors** (production build, reloaded to capture load-time). Confirms the `activeLines.length > 0` path against a real cost-present reservation. No-cost path re-confirmed same session on `R-260709-8FD8` (0 lines → `Profit not calculated`, no false value, no Margin stat).

## 13. Markup-preservation evidence
Runtime: Pricing "Markup %" (11/12/17/16) and Quote "Markup %" columns render and are editable. Source-pin test asserts `pricing/page.tsx` still contains "Markup" and quote keeps `t.pct`. No markup formula, label, or role behavior changed.

## 14. 375px owner evidence
Live 375px owner check **waived** — the owner could not perform it this session and authorized finalization on the runtime + review evidence ("предположим, что в порядке"). Recorded accurately as a waived live check, not a passed owner 375px verification. Mobile-layout **risk is reduced** — the change removes table columns and swaps a numeric stat value for a short status string, and the existing responsive grid (`grid-cols-2` + `overflow-x-auto`) is unchanged — but this is **not** a claim of mathematical impossibility; a live 375px look remains available whenever the owner chooses to provide one.

## 15. Six reviewer verdicts (on the final 11-file diff)
- A — decision coverage/omission: **PASS** (every margin-% surface + export inventoried & handled; only engine fn + persisted snapshot + tests retain `marginPct`; win-rate % unrelated).
- B — calculation immutability: **PASS** (forbidden-area diff empty; profit/money formulas unchanged).
- C — markup preservation: **PASS** (all Markup % inputs + roles intact, distinct from P&L).
- D — role/confidentiality: **PASS** (canP gating unchanged; no visibility widened; sweep tests green).
- E — reports/export completeness: **PASS** (no margin % in any UI table/summary or CSV).
- F — wording/runtime truthfulness: **PASS** (Profit not calculated / Provisional profit via `activeLines`; no Final profit; no misleading zero; runtime-confirmed no-cost path).

## 16. git diff --check / secret scan / protected artifacts
- `git diff --cached --check`: clean before each commit.
- Secret scan on staged diff: **SECRET_SCAN_CLEAN**.
- Protected artifacts `.playwright-mcp/`, `m375-hero.png`, `qa-375-hero.jpeg`: untouched (untracked, never staged; `git add` explicit paths only, never `-A`/`.`).
- Not pushed; no PR/merge/deploy; prior commits not amended.

## 17. Decision-ID statuses
- **LEG-020 → VERIFIED_DONE** (all profit/margin % presentation + exports removed; markup intact; P&L money-only).
- **LEG-021 → IMPLEMENTING** (S6a wording done; `Final profit` requires a real Costing-complete state).

## 18. Explicit S6b/c deferred scope
Deferred to S6b/c (NOT in this slice): the Costing lock (`Costing complete`/reopen workflow), the real `Final profit` state and its gating (≥1 active cost line, all required fields, no pending lines, all confirmed, no amount/currency validation errors), INF-001/002 refinements, and any 0055 realignment. **S6 is NOT complete.**
