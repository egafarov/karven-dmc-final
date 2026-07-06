# BATCH 3A — Business / admin modules · Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production.
**Fixture created (staging only):** 2 non-converting quotations added to partner **WINGON** — "Georgia Wine & Culture 5N" (**lost**) and "Baku City Break 3N" (**sent**) — so the partner's **quotation history / "many requests → few bookings"** is visible (now 3 quotations vs 1 reservation). No other data touched.
**HARD STOP after this batch. No Batch 3B, no Phase 6, no fixes.**

> This is the **partially-ported business/admin group**. All four modules = **PARTIALLY MATCHES**, corroborating Phases 3/5 and the owner's warnings.

---

## 1. Screens checked (5 app / 4 prototypes)
| # | App route | Prototype |
|---|---|---|
| 1 | `/partners` + `/partners/4d4ce68a-…` | `DMC_Partners_CRM.html` (P18) |
| 2 | `/reports` | `DMC_Reports.html` (P23) |
| 3 | `/settings` | `DMC_Settings.html` (P28) |
| 4 | `/users` | `DMC_Users.html` (P31) |

## 2. Screenshots created (9, `prototype_audit/screenshots/`)
App: `app/partners_list_AUDIT.png`, `app/partner_detail_AUDIT.png`, `app/reports_AUDIT.png`, `app/settings_AUDIT.png`, `app/users_AUDIT.png`.
Prototypes: `prototypes/DMC_Partners_CRM.png`, `DMC_Reports.png`, `DMC_Settings.png`, `DMC_Users.png`.

## 3. Verdicts
| Module | Verdict |
|---|---|
| Partners CRM (P18) | **PARTIALLY MATCHES** |
| Reports (P23) | **PARTIALLY MATCHES** |
| Settings (P28) | **PARTIALLY MATCHES** |
| Users (P31) | **PARTIALLY MATCHES** |

## 4. Matched
- **Partners:** partner list + **detail** (profile & commercial terms); **contacts** (role + decision-maker/emergency flags); **quotation history + reservation history** shown separately → a request that never converts stays visible; **default document brand**; CRM notes.
- **Reports:** **management P&L** (per reservation + totals) with revenue/cost/**op-income (commissions)**/profit/margin; **AR** + **AP** columns; **office + entity** filters (combined / parent-only / sub-offices); **date** filters; profit/cost/AP gated to Finance/Master/Admin; **reservation-level traceability** (each Code links to `/reservations/[id]`).
- **Settings:** company brand & requisites; **white-label Brands** manager; **bank details** + invoice notes; **Blackout calendar** management.
- **Users:** *(from source — see §8 staging note)* user list, **role assignment**, **office assignment**, **create user**, the 5 roles (Admin/Master/Supervisor/Regular/Finance).

## 5. Matched with approved improvements
- **Partners:** richer terms than the prototype — tier, credit limit/days, source markets, languages, segment focus, default commission %, contact roles + DM/emergency flags; per-partner default document brand.
- **Reports:** **entity breakdown** (parent + sub-offices, or isolate) + role-based profit gating.
- **Settings:** true **white-label multi-brand** with a documented resolution order (reservation override → partner default → tenant default).
- **Users:** office-scoped visibility; self-role-escalation prevented **server-side** (fixed in an earlier audit).

## 6. Partial
All four are PARTIALLY MATCHES — the core is present but important prototype blocks are missing (§8).

## 7. Different without approval
**None.** Differences are missing blocks or technical adaptations.

## 8. Missing buttons / exports / sections (classified) — the important part
**Partners CRM (P18):**
- **Follow-up / next-action** — missing function block.
- **Meetings / reminders** — missing function block.
- **Partner activity log** — missing function block.
- **Destination × segment commission matrix** — missing (only a single flat "default commission %").
- **"Move contact / person to another firm"** — missing function block.
- **List columns** Quotes / **Conversion %** / Brand / Type / Payment-terms / Contract / Owner — missing (the conversion ratio is only derivable from the detail's counts). → missing visual blocks.
- *(Present: quotation history — so "many requests, few bookings" IS visible per-partner in the detail.)*

**Reports (P23) — biggest gap:**
- The app is **one P&L / AR / AP page**. The prototype's **report catalogue** is missing: **AR ageing**, **AP ageing (payables ageing)**, **Commissions** report, **Cost variance / reconciliation**, **Payment method**, **Sales & Conversion**, **Market statistics (sales by market)**, **Room nights by hotel**, **Production by order type**, **Production by country**, **Cancellations**. → missing function blocks.
- **CSV / Excel export** — missing (app has Print/PDF only; prototype has "Export CSV"). → missing export.
- **Not to be marked fully ported** (per owner). Report **totals do trace to reservation-level** figures (Code links) ✓.

**Settings (P28) — owner-flagged real gaps:**
- **Currencies & FX editor** — missing (FX is entered per quotation).
- **Numbering schemes** — missing (invoice numbering is hard-coded INV-YYMMDD).
- **Default markup ladder** — missing (markup entered per quotation tier).
- **Defaults (child policy / pax-tier defaults)** — missing as a settings section.
- **Document rules** — missing.
- Per-brand **stamp-required** flag (prototype) — not surfaced (ties to the Batch 1B invoice-stamp gap).

**Users (P31):**
- **Permission matrix display** (Capability × Admin/Master/Finance/Supervisor/Regular) — missing.
- **Multi-office membership** — missing (each user has a **single** office; the prototype supports several).
- **Active / inactive** state toggle + a **Login** column — missing.
- **Staging note:** the Users screen currently shows **"Service role key not configured"** — `SUPABASE_SERVICE_ROLE_KEY` isn't set in the staging `.env.local`, so the team list + create form don't render here (config, not a code gap). Structure confirmed from source.

## 9. Special-check answers (as requested)
- **Partners — every request visible even if never booked?** **Yes** — the detail's Quotations list is independent of Reservations (WINGON: 3 quotations, 1 reservation). Follow-up/meetings/activity-log/commission-matrix/move-firm are **not** built.
- **Reports — catalogue present?** **No** — one P&L/AR/AP page only; the ~11-report catalogue + CSV/Excel are missing → **not fully ported**.
- **Settings — FX / numbering / markup / document rules?** **All missing** → **real gaps** (as you instructed).
- **Users — permission matrix / multi-office?** **Both missing** → real gaps; RLS is enforced server-side but the screen doesn't display who-can-do-what or multi-office membership.

## 10. Questions for the owner
1. **Reports catalogue + CSV/Excel** — confirm as the priority build for this group (it's the largest gap)?
2. **Settings** — build **FX editor / numbering schemes / default markup ladder / child-policy defaults / document rules** (all confirmed missing)?
3. **Users** — build the **permission matrix** + **multi-office membership** + active/inactive; and should I note that the staging env needs `SUPABASE_SERVICE_ROLE_KEY` set for the Users screen to function?
4. **Partners** — schedule the CRM-v2 items (follow-up, meetings/reminders, activity log, destination×segment commission matrix, move-to-firm) + the richer list columns (Quotes/Conversion%)?

## 11. Notes
- Capture harness `prototype_audit/_capture/` (incl. `cookies.json`) remains **untracked, uncommitted, not in `.gitignore`** — flagged only; final cleanup at end of Phase 4. No token values in any report.
- All screens render in **dev mode** (no production build needed).
