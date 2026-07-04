# P0-3 — Reports CSV / Excel Export: Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented.** No app code, schema, migration, dependency, or commit was made while producing this plan. Awaiting explicit owner approval before any code is written.
**Inputs:** live inspection of `karven-app/package.json`, `package-lock.json`, `src/app/reports/page.tsx`, `src/lib/finance/visibility.ts(+.test.ts)`, `src/components/WordExportButton.tsx`; guardrails from `HANDOFF_TO_FABLE5.md` §7, `P0_ACCEPTANCE_CRITERIA.md` (P0-3), `IMPLEMENTATION_SAFETY_CHECKLIST.md`.

---

## 1. Current Reports module status (verified by inspection)

- **Pages:** exactly **one** reports page — `src/app/reports/page.tsx` (`/reports`, server component, `force-dynamic`). No other report routes exist. The report catalogue (AR/AP ageing, commissions, market stats, etc.) is P1 backlog — out of scope here.
- **Data sources (staging Supabase, all reads):** `reservation` (filtered by `start_date` in `[from, to]`, optional `office_id in (…)`), then per-reservation batches from `reservation_cost`, `invoice`, `payment`, `reservation_commission`, `optional_tour`. FX comes from each reservation's frozen `snapshot.fx`. Revenue = invoice total if issued, else quoted revenue; cancelled ⇒ revenue 0. All math via existing tested libs (`pl.ts`, `lines.ts`, `balance.ts`, `optionals.ts`).
- **Computed on the server in `page.tsx`:** `rows` (per reservation: `code, office_id, partner_name, start_date, status, revenue, cost, commission, profit, margin, ar, ap`), totals `T` (+ `tMargin`), and `byOffice` (office, count, revenue, cost, profit) — shown only when `canP && byOffice.length > 1`.
- **Visible columns:**
  - **All roles:** Code · Office · Partner · Start · Status · Revenue · AR.
  - **Only `canP` (admin/master/finance):** + Cost · Op.income (commission) · Profit · Margin · AP, plus the "P&L by office / entity" table.
- **Role/office visibility rules:** `canP = canSeeProfit(profile.role)` — `PROFIT_ROLES = {admin, master, finance}` (`src/lib/finance/visibility.ts`, pure, unit-tested). Regular/Supervisor see a notice and only operational columns. Row scope: RLS (tenant + office) gates which reservations reach the page; the Office/Entity filter (combined / parent-only / sub-offices-only) narrows further. **The export will not add any new scoping logic — it serializes exactly what the screen computed.**
- **Existing export functionality:** **none** on `/reports` — only Print (`PrintButton`) + browser print-to-PDF. Elsewhere the app has a **dependency-free download pattern**: `WordExportButton.tsx` builds an HTML Blob and triggers `<a download>`. The CSV button will mirror this pattern.

## 2. Export scope for P0-3

- **Report getting export:** the `/reports` P&L / AR / AP page (Management report table; By-office table — see §5).
- **CSV:** fully implementable with **zero dependencies** (string building + Blob download, same pattern as `WordExportButton`). **Confirmed: no library needed.**
- **Excel (.xlsx):** **no Excel/XLSX/CSV library exists** in `package.json` dependencies or devDependencies, and none in `package-lock.json` (verified by search: no `xlsx`, `exceljs`, `sheetjs`, `papaparse`). Therefore a true `.xlsx` **requires a new dependency**, which is **forbidden without owner approval** (hard rule + HANDOFF §7).
- **Recommendation:** implement **CSV first (this batch)**; Excel is deferred pending the owner's decision in §12. (A dependency-free "Excel-openable" fallback exists — see §5, option B — but it is not a true .xlsx.)

## 3. Role / security rules

| Role | Rows exported | Columns exported |
|---|---|---|
| **Admin** | whatever the screen shows for the chosen filters (all offices available) | ALL: Code, Office, Partner, Start, Status, Revenue, Cost, Op.income, Profit, Margin, AR, AP (+ by-office breakdown when present on screen) |
| **Master** | same as their screen (RLS + office filter) | ALL (canP = true) |
| **Finance** | same as their screen (RLS + office filter) | ALL (canP = true) |
| **Supervisor / Regular** | same as their screen (RLS + office filter) | ONLY: Code, Office, Partner, Start, Status, Revenue, AR — **no** Cost / Op.income / Profit / Margin / AP, **no** by-office breakdown |

- **Exact hiding rule:** the export branches on **the same `canP` variable already computed in `page.tsx`** (`canSeeProfit(prof?.role)`), never a re-derived or client-supplied flag. When `canP === false`, the gated columns are absent from the **header row, every data row, and the Total row** — not blank, **absent**.
- **Server-side stripping (critical):** the export payload passed to the client component is built **on the server** from `rows`/`byOffice`/`T` **after** applying the `canP` gate. When `canP` is false, profit/cost/margin/commission/AP values are **never serialized into the RSC/props payload at all** — so hidden data cannot be recovered from the page source or network, matching rule 9.
- **Confirmed:** the export can never contain a column the same role cannot see in the UI, because both are driven by one flag in one file.

## 4. CSV design (dependency-free)

- **File name:** `karven-report_{from}_{to}.csv` (e.g. `karven-report_2026-01-01_2026-12-31.csv`), exactly per HANDOFF §7. If an office filter is active, append its code: `karven-report_2026-01-01_2026-12-31_AZ.csv`.
- **Delimiter:** comma (`,`), RFC 4180.
- **Line endings:** CRLF (`\r\n`) per RFC 4180 (best Excel compatibility).
- **Encoding:** UTF-8 **with BOM** (`﻿` prefix) — required for Excel to auto-detect UTF-8 (partner names may contain Azerbaijani/Georgian/Turkish characters). Same BOM trick `WordExportButton` already uses.
- **Number formatting:** plain integers, no thousands separators, no currency prefix (e.g. `11600`), rounded with the **same `Math.round` the screen uses** — so every figure equals its on-screen value. A header note row is not added; the column header carries the unit (`Revenue (USD)` etc.).
- **Currency formatting:** all monetary columns are USD by construction (screen logic); header suffix `(USD)`; no symbols inside cells (keeps CSV numeric).
- **Date formatting:** ISO `YYYY-MM-DD` exactly as stored/shown (`start_date` is already ISO on screen).
- **Margin:** number without `%` sign, same value as screen (e.g. `65.5`); header `Margin %`.
- **Status:** human label via the same `RESERVATION_LABEL` map the screen uses.
- **Escaping:** any field containing a comma, double-quote, CR or LF is wrapped in double quotes; embedded `"` doubled to `""`. Pure function, unit-tested (partner names like `Kärvən "Tours", Ltd.` are the test case).
- **Formula-injection hardening:** text cells beginning with `=`, `+`, `-`, `@` are prefixed with `'` (standard CSV-injection defence; partner names are partner-supplied text).
- **Totals row:** last row, label `Total`, serialized **from the already-computed `T` / `tMargin`** (and nothing else) — identical to the on-screen footer by construction. No value is recomputed in the export path.
- **Filters:** the export uses the same `from/to/office/mode`-filtered `rows` the page rendered — filters are reflected automatically. (Optional nicety: a first comment-style row `# Period 2026-01-01 → 2026-12-31 · Office: AZ · Entity: combined` — **default OFF**; plain header row first keeps the file machine-readable. Owner may opt in.)
- **Empty state:** if `rows.length === 0`, the Export button is **disabled** (tooltip "No data in this period"), matching the on-screen empty message; no zero-filled file is produced. (Alternative — header-only file — available if the owner prefers.)
- **By-office data in CSV:** CSV has no sheets; the by-office breakdown is the Excel second sheet (§5). If CSV-only is chosen, an optional second button "Export by office (CSV)" can produce `karven-report-by-office_{from}_{to}.csv` — **proposed as included**, owner may strike it.

## 5. Excel design

- **No existing library ⇒ true `.xlsx` requires owner approval for a dependency.** Marked exactly so.
- **Option A (recommended if Excel is wanted): add `exceljs` (MIT).** Why exceljs and not SheetJS `xlsx`: the npm `xlsx` package is stale on the registry (SheetJS moved distribution to its own CDN; old npm versions carry known CVEs), while `exceljs` is maintained on npm and supports styled multi-sheet workbooks with number formats. Needed for: real `.xlsx`, currency number formats (`#,##0`), and the second **"By office/entity"** sheet mirroring the on-screen breakdown (finance-gated identically — the sheet is simply absent when `canP` is false). **Risk: Low–Medium** (new dependency surface, build-size; mitigated by dynamic import in a client component or a route handler). Requires explicit owner approval → §12.
- **Option B (dependency-free fallback, no approval needed):** an "Excel ↓" button that downloads the report table as an HTML file with an Excel MIME type (`.xls`) — the exact trick `WordExportButton` already uses for Word. Excel opens it (with a one-time "format doesn't match extension" prompt). Not a true `.xlsx`, no number formats guarantee. Acceptable interim, honest limitation.
- **Option C: CSV only for P0-3** — CSV opens in Excel natively; defer real `.xlsx` to P1 alongside Rooming/Invoice Excel export (already a P2 backlog line P27/P12, could be unified).
- Whatever the choice, Excel output rules mirror §4 (same columns, same `canP` gating, same totals-from-`T` rule, same filename stem with `.xlsx`).

## 6. Files likely affected (when implementation is approved)

**UI (edit):**
- `karven-app/src/app/reports/page.tsx` — build the export-safe payload (post-`canP` server-side stripping) from the already-computed `rows`/`byOffice`/`T`; render the export button(s) in the `no-print` header row. No change to queries, math, or table rendering.

**New helper/export files:**
- `karven-app/src/lib/reports/exportCsv.ts` — **pure** serializer: `(rows, totals, canP, meta) → csvString`; field-escaping + injection-prefix helpers. No I/O, no DB, fully unit-testable.
- `karven-app/src/app/reports/ReportExportButton.tsx` — small `"use client"` component (Blob + `<a download>`, modeled on `WordExportButton.tsx`); receives the pre-stripped payload as props.
- *(Only if Excel Option A approved:)* `karven-app/src/lib/reports/exportXlsx.ts` + `exceljs` in `package.json`.

**Tests (new):**
- `karven-app/src/lib/reports/exportCsv.test.ts` — see §8.

**Nothing else.** No schema files, no migrations folder, no other routes, no shared components modified.

## 7. No-database-change confirmation

- **No schema change.** ✅ The export serializes values already computed in memory by `page.tsx`.
- **No migration.** ✅ None needed, none will be written.
- **No new queries.** ✅ Same five reads the page already performs; zero writes.
- **Production (`urlwatjtibfloefdbizd`) untouched.** ✅ All dev/manual testing on staging (`gkdevhytpemrziqxzyeq`) only.
- **No RLS change.** ✅ Row scope continues to come from existing RLS + the existing office/entity filter.

## 8. Test plan

**Unit tests (vitest, `exportCsv.test.ts`) — baseline 270 tests must stay green, no test removed:**
1. **Columns/canP=true:** header + row contain all 12 columns in screen order.
2. **canP=false gating (security):** header, rows and Total contain **no** Cost / Op.income / Profit / Margin / AP substrings or values; column count = 7.
3. **Escaping:** partner `A "B", C\nD` round-trips correctly (quoted, doubled quotes, preserved newline); injection prefix applied to a `=SUM(...)`-like partner name.
4. **Totals row equals passed-in `T`** (values injected, not recomputed): assert the Total line serializes the exact `T`/`tMargin` fixture values with screen rounding.
5. **Formatting:** BOM present; CRLF endings; ISO dates; integers without separators; margin without `%`.
6. **Empty rows:** serializer returns header(+Total or nothing per chosen empty-state rule); button-disable logic covered by a props test if trivial, else manual.

**Build:** `npm run build` green (types + all routes).

**Manual browser smoke test (staging):** per §9.

## 9. Visual / manual verification plan (staging, fixture `AUDIT-VISUAL-001` period)

1. **Admin:** set date range + office AZ → Export CSV → open in Excel → every figure and the Total row **match the screen exactly**; filename and filters correct. Screenshot `reports_export_admin_p0.png` (paired vs `DMC_Reports.png` toolbar area).
2. **Master / Finance:** repeat export → all 12 columns present; figures match their screen.
3. **Regular / Supervisor** (use/create a staging test user, e.g. `test-regular-audit@karven.local`, Regular/AZ — creation itself needs owner OK since it adds staging data): export → file has **only** the 7 operational columns; open the page source/network payload → **no profit/cost/margin/AP values present anywhere**. Screenshot `reports_export_regular_p0.png`.
4. **Totals cross-check:** on-screen Total row vs file Total row, cell by cell (Revenue, AR always; Cost/Op.income/Profit/Margin/AP for canP roles).
5. **Hidden-columns check:** grep the Regular-role CSV for the gated header names → zero matches.
6. **Filter check:** change Entity mode (parent-only vs combined) → re-export → row set changes accordingly.
7. *(If Excel implemented:)* same passes for `.xlsx` + "By office/entity" sheet matches the on-screen table and is absent for Regular.

## 10. Acceptance criteria (PASS/FAIL — mirrors `P0_ACCEPTANCE_CRITERIA.md`)

- [ ] `/reports` shows an **Export CSV** control (and **Export Excel** only if the owner approved a path in §12).
- [ ] Exported rows/columns match the on-screen management report for the same filters.
- [ ] File **Total row equals the on-screen totals** (all columns for finance roles; Revenue/AR for others).
- [ ] As Regular/Supervisor: **no** Cost/Op.income/Profit/Margin/AP columns anywhere in the file, and no such values in the page/network payload.
- [ ] Office + Entity + date filters are reflected in the export.
- [ ] CSV opens cleanly in Excel (UTF-8 BOM, escaping correct; Azerbaijani/Georgian characters intact).
- [ ] `npm test` green **including** new serializer + `canP=false` gating tests; no existing test removed; `npm run build` green.
- [ ] Paired screenshot recheck saved under `prototype_audit/screenshots/app/` with `_p0` suffix.
- [ ] No schema change, no migration, no production access, no new dependency (unless explicitly approved), no secrets anywhere.
- [ ] Owner smoke test signed off (steps in §9 / acceptance file).

## 11. Rollback plan

- The whole item lands as **one commit** on `p0-implementation` → rollback = `git revert <commit>` (or `git reset` to baseline `1488af5` if pre-merge).
- **Files to check after revert:** `src/app/reports/page.tsx` back to current version; `src/lib/reports/` and `src/app/reports/ReportExportButton.tsx` gone; `package.json`/`package-lock.json` unchanged (guaranteed if CSV-only).
- **No migration rollback needed** — there is no migration. No data was written; exports are client-side downloads only.
- Report page behavior without the export control is byte-identical to today.

## 12. Final recommendation & owner decision needed

**Recommendation: implement CSV only in this batch (Option C→A path).**
- CSV needs **zero dependencies**, reuses a proven in-app download pattern, satisfies the alpha need ("operators export to spreadsheets") since Excel opens CSV natively, and keeps the batch small, testable and trivially revertible.
- **Dependency situation:** there is **no** Excel library in the project today; a true `.xlsx` requires adding one (recommended: `exceljs`, MIT, npm-maintained) — **that is your call, not mine.** The dependency-free `.xls`-HTML fallback (Option B) exists but shows a format warning in Excel.

**Owner, please decide before I write any code:**
1. **Scope:** CSV only ✔ / CSV + Excel-fallback (Option B, no dependency) / CSV + true `.xlsx` (Option A — approve adding `exceljs`)?
2. **By-office breakdown:** include the second "by office" CSV button for canP roles — yes/no?
3. **Empty state:** disabled button (recommended) or header-only file?
4. **Regular-role manual test:** may I (on approval, during implementation) create one staging-only test user `test-regular-audit@karven.local` (Regular/AZ) to verify the gated export?

---

**HARD STOP.** Nothing has been implemented. No app code, schema, migration, dependency, commit, or production access. Awaiting explicit owner approval of this plan (and the four decisions above) before leaving plan mode.
