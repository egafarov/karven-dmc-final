# BATCH 3B — Partial / embedded operational modules · Visual Summary (Phase 4, READ-ONLY)

**Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit` · **Mode:** read-only audit — no source/UI/schema changes, no migrations, nothing on production.
**Fixture created (staging only):** 1 blackout row — Azerbaijan · Baku · "City event — partial road closures (AUDIT)" · Warning · 09→10 Nov 2026 — overlapping AUDIT-VISUAL-001, to demonstrate the blackout auto-warning. No other data touched.
**HARD STOP after this batch. No Batch 3C, no Phase 6, no fixes.**

> These four modules have **no standalone app route**. Each is classified by finding where the function actually lives. **All four = EMBEDDED PARTIAL ONLY.**

---

## 1. Modules checked (4) · prototype filenames (from PROTOTYPE_INVENTORY_VERIFIED.md)
| # | Prototype file | App: standalone route? | Where it's implemented |
|---|---|---|---|
| Finance (P07) | `DMC_Finance.html` | **none** (`/finance` absent) | reservation card (P&L, supplier cost/AP, supplier payments, commissions, **co-work segments & inter-office settlement**, guide cash, optionals) + **invoice** (client payments) + **/reports** (P&L/AR/AP by office/entity) |
| Cost Sheet (P04) | `DMC_Cost_Sheet.html` | **none** (`/cost-sheet` absent) | reservation card **"Cost-sheet reconciliation"** (Expected/Actual/Variance/Reason + by-supplier) + **guide cash float** |
| Activity Log (P01) | `DMC_Activity_Log.html` | **none** (`/activity` absent) | `audit_log` table (mig 0036) + reservation card **"Activity log"** tab (`NotesActivity`, Admin/Master/Finance) |
| Blackout (P03) | `DMC_Blackout_Calendar.html` | **none** (`/blackout` absent) | **/settings → "Blackout Calendar"** (CRUD) + auto-warnings in Final Itinerary / Sales Itinerary / reservation card |

## 2. Screenshots created (`prototype_audit/screenshots/`)
Prototypes: `prototypes/DMC_Finance.png`, `DMC_Cost_Sheet.png`, `DMC_Activity_Log.png`, `DMC_Blackout_Calendar.png`.
App embeds: `app/final_itinerary_blackout.png` (**blackout warning fires**), `app/reservation_card_blackout.png` (finance + cost-sheet + activity embeds), `app/settings_blackout.png` (blackout CRUD row). Also referenced: `app/reservation_card_AUDIT.png` (Batch 1A — finance/cost-sheet blocks), `app/reports_AUDIT.png` (Batch 3A — P&L/AR/AP).

## 3. Verdicts (standalone vs embedded)
| Module | Standalone route | Verdict |
|---|---|---|
| Finance (P07) | ❌ none | **EMBEDDED PARTIAL ONLY** |
| Cost Sheet (P04) | ❌ none | **EMBEDDED PARTIAL ONLY** |
| Activity Log (P01) | ❌ none | **EMBEDDED PARTIAL ONLY** |
| Blackout (P03) | ❌ none | **EMBEDDED PARTIAL ONLY** |

## 4. Matched / present (embedded)
- **Finance:** reservation P&L (USD); per-office **supplier AP**; supplier payments; commissions; **co-work segments + inter-office settlement**; guide cash; client payments (on the invoice); management P&L/AR/AP by office+entity (on /reports); role-gated profit; USD consolidation.
- **Cost Sheet:** Expected vs Actual per cost line; **variance + reason codes** (rate_change / extra_service / fewer_pax / more_pax / fx_change / supplier_change / calc_error / other); by-supplier variance; supplier balance → AP; guide **cash float** (advance vs spent vs return).
- **Activity Log:** append-only `audit_log` **is written** by app actions (invoice, cost/price, cancellations, etc.); a per-reservation **"Activity log"** tab shows action / table / reason / actor / time (Admin/Master/Finance only).
- **Blackout:** CRUD in Settings (country/city/name/kind/from/to); **auto-warning fires on the Final Itinerary** (confirmed with the fixture) and in Sales Itinerary + reservation card; Hard vs Warning severity.

## 5. Missing vs the prototype's intended scope (classified)
**Finance (P07) → the prototype is a single consolidated per-reservation finance dashboard; the app scatters it across 3 places.**
- No **consolidated finance dashboard/module** (one view of billing + settlement + per-office segments + consolidated P/L + penalties + FOC) → missing visual/function block.
- No **partner billing / payment-schedule** view (client payments live only on the invoice) → adaptation + partial.
- No explicit **FOC / free-room retained-margin** block (prototype has one) → missing block.
- Scattering across card/invoice/reports → **necessary technical adaptation**, but not a real Finance module.

**Cost Sheet (P04) → prototype is a standalone line-item reconciliation with sub-sheets.**
- No **standalone Cost Sheet screen** → embedded in the reservation card only.
- No **per-bus / sub-sheet** breakdown; no **category grouping** (Transport/Hotels/Meals/Entry/Guide/Cash); no **savings-vs-calc / still-owed / paid-to-date KPI header**; no **currency-conversion toggle** (current vs sales-itinerary rate) → missing blocks.

**Activity Log (P01) → prototype is a system-wide audit UI.**
- No **system-wide Activity Log screen**; only the per-reservation tab.
- No **filters** (user / module / action / office / severity); no **before → after** detail display; no partner/user/global activity views → missing blocks.
- *(For the SQL-built fixture the per-reservation tab is empty — `audit_log` is populated by app-driven actions, not raw inserts.)*

**Blackout (P03) → prototype is a standalone checker + calendar.**
- No **standalone blackout screen**; lives in Settings.
- No interactive **"Check tour dates"** date-range checker; Settings table is simpler (no **Sales-Itinerary-remark** column, no upcoming/current filter) → missing blocks.
- Blackout warnings appear in Final Itinerary / Sales Itinerary / reservation card, **not** in the Itinerary Constructor (which uses landmark closed-days, a separate check) → note.

## 6. Not ported / different-without-approval
- **Not ported:** none of the four is fully absent — each has an embedded partial implementation.
- **Different without approval:** none. All differences are missing blocks or accepted technical adaptations.

## 7. Special-check answers
- **Finance** — a real consolidated finance module? **No** → EMBEDDED PARTIAL ONLY (reservation/invoice/report blocks).
- **Cost Sheet** — standalone or reservation-card-only? **Reservation-card reconciliation only** → EMBEDDED PARTIAL ONLY.
- **Activity Log** — DB-only or real UI? **DB `audit_log` + per-reservation tab; no system-wide UI** → EMBEDDED PARTIAL ONLY (do not mark fully ported).
- **Blackout** — standalone/checker or Settings-only? **Settings CRUD + document warning logic; no standalone checker** → EMBEDDED PARTIAL ONLY.

## 8. Questions for the owner
1. **Finance:** build a **consolidated finance dashboard** (per reservation and/or per office/entity) that rolls up billing + client/supplier payments + inter-office settlement + penalties + FOC + consolidated P/L — or keep it embedded across the card/invoice/reports?
2. **Cost Sheet:** wanted as a **standalone screen** with per-bus sub-sheets + category grouping + savings/overrun KPIs + currency toggle, or is the reservation-card reconciliation enough for alpha?
3. **Activity Log:** build the **system-wide Activity Log UI** (with user/module/action/office filters + before→after), or keep only the per-reservation tab for now?
4. **Blackout:** add the standalone **"Check tour dates" checker** + the Sales-Itinerary-remark column, or keep Settings CRUD + automatic document warnings?

## 9. Notes
- Capture harness `prototype_audit/_capture/` (incl. `cookies.json`) remains **untracked, uncommitted, not in `.gitignore`** — flagged only; final cleanup at end of Phase 4. No token values in any report.
- All app locations render in **dev mode** (no production build needed).
