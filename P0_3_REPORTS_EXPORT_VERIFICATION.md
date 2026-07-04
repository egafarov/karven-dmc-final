# P0-3 — Reports CSV Export: Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all acceptance criteria met (detail below).
**No secret value appears anywhere in this file or in any artifact of this batch.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` |
| Baseline commit | `1488af5` (= `alpha-stabilization`) |
| Tracked changes | ` M .gitignore` (pre-existing, from P0-4 session) + ` M karven-app/src/app/reports/page.tsx` (**+48 lines, 0 deletions** — this batch) |
| New untracked files (this batch) | `karven-app/src/lib/reports/exportCsv.ts`, `karven-app/src/lib/reports/exportCsv.test.ts`, `karven-app/src/app/reports/ReportExportButton.tsx`, `P0_3_REPORTS_EXPORT_PLAN.md`, this report |
| Committed | **Nothing** — per owner instruction, awaiting review |
| Schema change | **No** |
| Migration | **No** |
| Production (`urlwatjtibfloefdbizd`) touched | **No** — all work on staging `gkdevhytpemrziqxzyeq` via the local dev server |
| Dependency added | **No** — `package.json` / `package-lock.json` untouched |
| `.env.local` ignored / secrets safe | **Yes** — unchanged, never read for values; `prototype_audit/_capture/` remains git-ignored |

## 2. Scope delivered (per approved plan + owner decisions)

- **CSV only.** No .xlsx, no exceljs/SheetJS/papaparse, no .xls-HTML fallback.
- **Export CSV** button on `/reports` (all roles; disabled when 0 rows, tooltip "No reservations in this period").
- **By office CSV** button — rendered **only** when `canP === true` **and** the on-screen by-office table is shown (`byOffice.length > 1`). For Regular/Supervisor the by-office payload is `null` — never serialized.
- Format: UTF-8 BOM · CRLF · comma · RFC 4180 quoting · formula-injection prefix (`= + - @`) · ISO dates · integers with screen rounding · `(USD)` money headers · `Margin %` header · Total row from the already-computed `T`/`tMargin` (nothing recomputed).
- Filename: `karven-report_{from}_{to}[_OFFICE].csv` / `karven-report-by-office_…`.

## 3. Role-gating summary

- `canP = canSeeProfit(profile.role)` — same server-side flag the screen uses; derived from the DB profile, not from client input.
- **canP=true (Admin/Master/Finance):** 12 columns — Code, Office, Partner, Start, Status, Revenue (USD), Cost (USD), Op.income (USD), Profit (USD), Margin %, AR (USD), AP (USD).
- **canP=false (Regular/Supervisor):** 7 columns — Code, Office, Partner, Start, Status, Revenue (USD), AR (USD). Gated columns are **absent, not blank**.
- **Server-side stripping:** the export payload is built in the server component after `canP`; when false, gated fields and the whole by-office payload are never serialized into the client/RSC payload.
- **Independent security review (sub-agent): PASS on all checks** — payload exclusion, client-props safety, serializer paths, server-derived `canP`, no other leak vectors, no changes to calculations/visibility/queries.

## 4. Tests & build

| Check | Result |
|---|---|
| `npm test` | ✅ **287 passed / 40 files** (baseline 270/39 + **17 new** in `exportCsv.test.ts`; nothing removed or weakened) |
| New tests cover | canP=true columns; canP=false exclusion (header/rows/Total, 7-column width, gated values never read); RFC 4180 escaping; formula-injection; BOM; CRLF; Total-row echoes passed totals (fixture deliberately ≠ sum of rows); empty-rows helper behavior; by-office serializer; filenames |
| `npm run build` | ✅ Compiled successfully, TypeScript passed, `/reports` route generated |

## 5. Browser / manual verification (staging, dev server, period 2026-01-01 → 2026-12-31)

**As Admin (owner session):**
- Export CSV + By office CSV buttons render; both downloads verified programmatically.
- Main CSV: BOM ✅, CRLF-only ✅, 6 lines (header + 4 rows + Total), header exact, **Total row `11600,7353,351,4598,39.6,6600,6765` = on-screen Total (USD 11,600 / 7,353 / 351 / 4,598 / 39.6% / 6,600 / 6,765) — exact match**.
- By-office CSV: header + 3 office rows matching the on-screen table (AZ/GE/AM), no total row (as on screen).
- Screenshot: `prototype_audit/screenshots/app/reports_export_admin_p0.png`.

**As Regular (throwaway staging user, owner-approved):**
- Created via the `/users` UI: `test-regular-audit@karven.local`, role **Regular**, office **AZ**, name "P0-3 Audit Regular". Temporary staging-only password: [temporary staging-only password omitted — reported to owner in chat]. Login verified.
- `/reports` shows the amber notice, **no** finance columns, **no** By-office table/button; RLS scope correct (2 AZ reservations only).
- Downloaded CSV (full contents inspected): **7 columns only**, header `Code,Office,Partner,Start,Status,Revenue (USD),AR (USD)`, Total `11600,6600` = that user's on-screen Total. **No Cost/Op.income/Profit/Margin/AP anywhere.**
- **Payload leak scan:** full served HTML (incl. RSC payload) grepped for gated headers, gated JSON keys and every canP-only figure (4598, 7353, 6765, 5353, 6598…) → **none present**. The only "Profit" match is the pre-existing informational notice text ("Profit, cost and margin are visible to Master, Finance and Admin only…"), which contains no values.
- Screenshot: `prototype_audit/screenshots/app/reports_export_regular_p0.png`.

## 6. Acceptance criteria (from P0_ACCEPTANCE_CRITERIA.md, adjusted to owner-approved CSV-only scope)

- [x] `/reports` shows Export CSV control (Excel deferred by owner decision — N/A)
- [x] Exported rows/columns match the on-screen report for the same filters
- [x] Total row in file equals on-screen totals (verified exactly, both roles)
- [x] Regular/Supervisor export contains no Cost/Op.income/Profit/Margin/AP (same gating as screen; verified in file **and** payload)
- [x] Office + Entity + date filters reflected (same server-computed rows; office code in filename)
- [x] CSV opens cleanly (BOM, CRLF, RFC 4180 escaping; escaping unit-tested incl. quotes/commas/newlines/injection)
- [x] `npm test` (incl. serializer + canP=false gating tests) + `npm run build` green
- [x] No schema change / no migration / production untouched / no dependency / no secrets

## 7. Issues & limitations

1. **Staging test user remains:** `test-regular-audit@karven.local` (Regular/AZ) was created on staging and left in place (useful for future role tests). Say the word and it can be deactivated/removed.
2. **QA artifacts (git-ignored, not committed):** `prototype_audit/_capture/verify_export_p03.js`, `regular_qa_p03.js`, and `downloads_p03*/` download folders. Left in place; nothing was deleted without approval.
3. **Dev server:** verification used the already-running dev server on :3000 (owner's process; hot-reloaded the changes). It was not stopped or restarted.
4. **Excel (.xlsx):** deferred per owner decision; no groundwork added beyond the CSV serializer being reusable.
5. Cosmetic: `git diff` emits pre-existing LF→CRLF `core.autocrlf` warnings repo-wide; not caused by this change (diff stat confirms only the 2 files).

## 8. Git diff summary (uncommitted)

```
 .gitignore                          |  2 ++   (pre-existing P0-4 change)
 karven-app/src/app/reports/page.tsx | 48 +++++ (imports, export payload build, 2 buttons)
 new: karven-app/src/lib/reports/exportCsv.ts        (pure serializers, ~120 lines)
 new: karven-app/src/lib/reports/exportCsv.test.ts   (17 tests)
 new: karven-app/src/app/reports/ReportExportButton.tsx (client Blob-download button)
```

*Batch complete. Nothing committed. Awaiting owner review before any further action. P0-2 / P0-1 not started.*
