# P0-2 — Reservation Card Operational Summary Header: Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented.** No app code, schema, migration, dependency, or commit was made while producing this plan. Awaiting explicit owner approval.
**Inputs:** live inspection of `karven-app/src/app/reservations/[id]/page.tsx` (loader), `ReservationDetailClient.tsx` (~680 lines), `src/lib/reservation/{pl,cockpit,option,holds,phase,costsheet,rooming,segments,optionals,guidecash}.ts`, `src/lib/quote/{snapshot,program,build}.ts`, `src/lib/finance/visibility.ts`, `src/lib/blackout.ts`, migration `0009` (read-only); plus `HANDOFF_TO_FABLE5.md`, `P0_ACCEPTANCE_CRITERIA.md` (P0-2), `PHASE_4_TO_IMPLEMENTATION_PLAN.md` §3, `CURRENT_STATE_FOR_OWNER.md`.

---

## 1. Current Reservation Card status (verified by inspection)

- **Route/pages:** `/reservations/[id]` → `src/app/reservations/[id]/page.tsx` (server loader) → `ReservationDetailClient.tsx` (single client component). Sub-documents: `voucher/`, `rooming-list/`, `guide-sheet/`, `final-itinerary/` pages.
- **Current top of card:** logo + `title (code)` + one plain text line `partner · market · dates · status`, and document buttons (Voucher / Rooming / Guide sheet / Final itinerary / ← Reservations). **No structured operational header.**
- **Current sections (order):** brand selector (if >1 brand) → *option-release deadline + hotel holds* (only while `status === "option"`) → **Reservation P&L (USD)** (finance roles only — so for Regular/Supervisor the page effectively opens on supplier costs) → supplier cost lines → AP by office (co-work) → cost-sheet reconciliation → supplier payments (AP) → day-by-day plan → commissions → optional tours → guide cash float → co-work segments & settlement → travelers & rooming → notes + activity.
- **Data already loaded by the server loader:** reservation row (`code, title, partner_name, market, status, start_date, end_date, option_release_date, brand_id, office_id, snapshot`), brands, offices, segments, profile role, invoice (`lines, status, number, currency`), cost lines, **supplier** payments, travelers, commissions, itinerary days, holds, optionals, guide cash, blackouts (already filtered via `blackoutsForRange`), supplier names, notes, audit (managers only), revenueUSD (invoice-or-quote, cancelled ⇒ 0) + `revenueSource`.
- **Not currently loaded:** `reservation.quotation_id` (column exists — migration 0009 — just not in the `select`), **client** payments (`payment.kind = "client"`), and nothing surfaces the archive countdown, service-confirmation ratio, or attention flags on this page (the cockpit list has `attentionFlags()` but the card doesn't use it).
- **Role visibility behavior today:** `showProfit = canSeeProfit(role)` hides the whole P&L section; `canSeeAudit` gates the activity feed; `canEditMoney` locks money edits after tour start (corrections require a reason). RLS scopes which reservations a user can open.

## 2. P0-2 scope — what the header adds

One new **operational summary header** section rendered directly under the existing title row (above brand selector / option block). All data at-a-glance, most of it already computed:

| # | Field | Content |
|---|---|---|
| 1 | Code + status pill | `r.code`, colored status pill (Option / Confirmed / In operation / Completed / Cancelled / Archived) |
| 2 | Partner | `partner_name` + market |
| 3 | Programme/tour name | `r.title` (already in the H1 — repeated compactly in the header grid for print/scan) |
| 4 | Travel dates + countdown | `start_date → end_date` + "departs in Nd" / "day X of tour" / "ended Nd ago" |
| 5 | Route | derived from snapshot programme day titles when parseable; editable text override stored in `snapshot.route` (see §4) |
| 6 | PAX + FOC | top results tier pax + FOC count from snapshot tiers (`foc` flag); travelers-entered count as secondary ("names 8/8") |
| 7 | Offices involved | codes from `reservation_segment` + cost-line `office_id`s (co-work) |
| 8 | Owner / lead office | `r.office_id` → office code |
| 9 | Source quotation | link to `/quotations/…` via `reservation.quotation_id` (needs adding to the select — column exists) |
| 10 | Arrival / departure flights | `snapshot.flights = { arrival, departure }` — **new snapshot field, editable** on the header (no migration; JSONB) |
| 11 | Service confirmation | "N/M confirmed" from active cost lines (`status === "confirmed"` vs total non-cancelled) |
| 12 | Payment status / balance due | invoice total vs **client** payments (new read of existing `payment` rows, `kind="client"`, non-voided) → Paid / Partial / Unpaid + balance |
| 13 | Invoice status | `invoice.status` + number, link stays on the card (invoice page link already exists elsewhere) |
| 14 | Archive timing | Completed: "auto-archives in Nd" (`end_date + 14`); Archived: label; else "—" |
| 15 | Blackout warning | banner when `blackouts.length > 0` (already computed server-side) |
| 16 | Option/release warning | compact badge from existing `optionReleaseStatus` + `holdsSummary` (complements the existing option section; shown even in header when relevant) |
| 17 | Attention badges | reuse `attentionFlags()` from `lib/reservation/cockpit.ts` (departs soon / balance due / no invoice / awaiting confirmation / release overdue) |

Editable in the header: **flights** (arrival/departure, free text) and **route override** — both saved into `snapshot` via a small server action. Everything else read-only/derived.

## 3. Out of scope (explicitly NOT in this batch)

- **No new database schema, columns, tables, or migrations** (flights/route live in the existing `snapshot` JSONB).
- **No new financial calculations** — payment status reuses `invoiceTotal`/`costLineUSD`/`balanceDue`; P&L math untouched.
- No Work Queue screen, no Guide Chart, no new Reports, no passenger Excel import, no flow-stage pills (P1), no per-segment supplier-confirmation workflow (future — the N/M count uses existing cost-line statuses only).
- **No P0-1** (quotation hotel options). No redesign/reorder/removal of any existing card section. No refactor of unrelated modules.

## 4. Data mapping (per header field)

| Field | Source | Derived/stored | Fallback | Clickable | Visible to |
|---|---|---|---|---|---|
| Code, status | `reservation.code/status` (loaded) | stored | — (always present) | no | all roles |
| Partner, market | `reservation.partner_name/market` (loaded) | stored | "—" | no (partner link = P1 pills) | all |
| Tour name | `reservation.title` (loaded) | stored | "—" | no | all |
| Dates + countdown | `start_date/end_date` + `countdown()` (cockpit.ts, exists) | stored + derived | "—" if null dates; no countdown | no | all |
| Route | derived: parse city names from `snapshot.program[].title` (e.g. "Day 2 — Gabala"); editable override `snapshot.route` (string) | derived + stored override | "—", editable | no | all |
| PAX + FOC | `snapshot.results[]` top tier pax (`quotedRevenueUSD` pattern); FOC = snapshot `tiers[].foc`; secondary: `travelers.length` | derived | travelers count; else "—" | no | all |
| Offices involved | `segments[].office_id` ∪ `costs[].office_id` → office codes (all loaded) | derived | owner office only | no | all |
| Owner office | `reservation.office_id` → `offices` code (loaded) | stored | id prefix | no | all |
| Source quotation | `reservation.quotation_id` — **add to the loader select** (existing column, read-only) | stored | hidden when null | **yes** → `/quotations` context (link target: the sales-itinerary page `/quotations/{id}/sales-itinerary`, the existing quotation view) | all |
| Flights | `snapshot.flights.arrival/departure` — **new JSONB field**, saved by new server action (merge, don't clobber snapshot) | stored (editable) | empty inputs | editable | all |
| Service confirm | `costs[]`: confirmed vs non-cancelled count | derived | "0/0" hidden when no lines | no | all (cost **lines** are already visible to Regular/Supervisor — a count reveals nothing new) |
| Payment status | `invoiceTotal(inv.lines)` (loaded) vs **new query** `payment` where `kind="client"`, `!voided` (existing table; RLS applies); `balanceDue()` (exists) | derived | "No invoice" when no invoice | no | all (AR side — same rule as Reports, where Revenue/AR are shown to all roles) |
| Invoice status | `invoice.status/number` (loaded) | stored | "No invoice" | no | all |
| Archive timing | `end_date + 14d` (`addDays` in museumcheck.ts, exists) vs today; statuses completed/archived | derived | "—" | no | all |
| Blackout warning | `blackouts` (loaded, already range-filtered) | derived | hidden when none | no | all |
| Option/release | `optionReleaseStatus()` + `holdsSummary()` (both already computed in the client) | derived | hidden unless status=option | no | all |
| Attention badges | `attentionFlags()` (cockpit.ts, exists) fed with invoiceTotal/clientPaid/hasInvoice | derived | hidden when none | no | all |

## 5. Role / security rules

- **The header contains NO profit, cost-total, margin, commission or P&L figure — by design.** Every field is operational (dates/route/pax/offices/statuses) or AR-side (invoice total, client-paid, balance due). Nothing to strip for Regular/Supervisor beyond what the page already sends them (cost lines with amounts are already visible to them per the business rule; the header only counts their statuses).
- **Admin/Master/Finance:** full header, identical to others (P&L remains in its own gated section below, unchanged).
- **Regular/Supervisor:** full header too — same fields. Payment/invoice status is revenue/AR-side and matches the established Reports rule (Revenue + AR visible to all). **Owner decision D-A (§12) if you prefer to hide payment/balance from Regular/Supervisor** — then the loader will simply not pass `clientPaid`/`invoiceTotal` into the header props for `!canP` (server-side stripping, same pattern as P0-3) and the header shows the invoice status label only.
- **Cross-office:** RLS already gates who can open the reservation; the header displays office codes only (no per-office money). Co-work AP/settlement stay in their existing sections.
- **Server-side stripping:** not needed for the default design (no gated data in header); if D-A = hide, applied as described above.
- **New server action (flights/route save):** validates auth + office scope exactly like existing actions in `src/app/reservations/*Actions.ts`, merges `{...snapshot, flights, route}` server-side (never trusts a client-supplied whole snapshot — only the two string fields, length-capped), and is disabled for archived/cancelled reservations.

## 6. UI design (consistent with Karven UI)

- **Placement:** new `<section>` card (`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm` — the standard card style) directly under the title/actions row, **above** the brand selector. Nothing moved or removed.
- **Layout:** responsive grid of compact stat chips (the existing `Stat` mini-component pattern: 11px uppercase label + bold value), 2 cols mobile → 4–6 cols desktop: Dates · Route · PAX · Offices · Owner · Quote · Flights · Service confirm · Payment · Invoice · Archive.
- **Badges row (top of the header card):** status pill (existing status colors) + attention flags as red/amber chips (same colors as cockpit: `bg-red-100 text-red-700` / `bg-amber-100 text-amber-800`).
- **Warning hierarchy:** red (release overdue, departs <7d with balance) → amber (due soon, no invoice, awaiting confirmation) → info. Blackout = its own amber banner line inside the header card (icon ⚠, blackout name + dates), matching the amber notice style used on Reports.
- **Flights/route editing:** small inline inputs with the shared `inp` class + save-on-blur via the server action (`wrap()`/`router.refresh()` pattern already used across the card); disabled while `busy` and for cancelled/archived.
- **Print:** the header is operational and **should print** (useful on the printed card); attention badges get `print:hidden` (transient signals). No `no-print` on the data grid.
- **Mobile:** grid collapses to 2 columns; badges wrap. No new breakpoints beyond Tailwind defaults already in use.

## 7. Files likely affected (when approved)

**UI (edit):**
- `src/app/reservations/[id]/page.tsx` — add `quotation_id` to the reservation select; add one read of client payments (existing `payment` table, `kind="client"`); compute header payload; pass props. No other loader changes.
- `src/app/reservations/[id]/ReservationDetailClient.tsx` — render `<ReservationHeader …/>` under the title row (one insertion; nothing removed/reordered).

**UI (new):**
- `src/app/reservations/[id]/ReservationHeader.tsx` — client component: stat grid + badges + editable flights/route.

**Server action (new):**
- `src/app/reservations/headerActions.ts` — `updateHeaderFields(reservationId, { flightsArrival?, flightsDeparture?, route? })`, server-side snapshot merge (pattern of existing `*Actions.ts`).

**Helpers (new, pure):**
- `src/lib/reservation/header.ts` — `routeFromProgram()`, `paxSummary()`, `serviceConfirmSummary()`, `archiveCountdown()`, `paymentStatus()` (thin wrapper over `balanceDue`).

**Tests (new):**
- `src/lib/reservation/header.test.ts` — see §8.

**No migration files. No dependency. No changes to pl.ts / cockpit.ts / visibility.ts / any pricing or quote module.**

## 8. Test plan

**Unit (vitest; baseline 287 must stay green, nothing removed):**
1. `routeFromProgram`: titles with/without city suffixes; empty programme; override precedence.
2. `paxSummary`: top-tier pax; FOC counted from `foc` tiers; travelers fallback; empty snapshot.
3. `serviceConfirmSummary`: mixed pending/confirmed/cancelled lines → "N/M"; all-cancelled → 0/0.
4. `archiveCountdown`: end+14 vs today (before/on/after); completed vs archived vs live statuses.
5. `paymentStatus`: no invoice; unpaid; partial; paid; over-paid clamps at 0 due (reuses `balanceDue`).
6. Snapshot merge helper for the action (pure part): merging flights/route never drops existing snapshot keys (results/fx/program/stays intact); length caps enforced.
7. (If D-A = hide) gating test: header props builder omits payment fields when `canP=false`.

**Build:** `npm run build` green.

**Manual browser smoke (staging, fixture `AUDIT-VISUAL-001`):** per §9 + owner smoke test in `P0_ACCEPTANCE_CRITERIA.md` (dates 08→11 Nov, PAX 8, owner AZ, invoice sent, P&L 7,597.66 / 65.5% unchanged below).

## 9. Visual verification plan (screenshots, paired vs `DMC_Reservation_Card.png`)

1. `prototype_audit/screenshots/app/reservation_card_header_admin_p0.png` — Admin on `AUDIT-VISUAL-001`: full header, every field populated, flights typed + persisted after refresh, P&L intact below.
2. `prototype_audit/screenshots/app/reservation_card_header_regular_p0.png` — existing `test-regular-audit@karven.local` (Regular/AZ): header renders; P&L section absent as today; (if D-A = hide) no payment/balance figures.
3. `prototype_audit/screenshots/app/reservation_card_header_warning_p0.png` — warning state: `AUDIT-VISUAL-001` already has an overlapping **blackout fixture** (Batch 3B); for option/release, temporarily set a held fixture to `option` **or** reuse an existing option-status hold fixture — staging-only, restored afterwards; blackout banner + release badge visible.
4. Cross-check: values on header vs the sections below (dates, invoice number/status, service-confirm count vs cost-line statuses, payment vs invoice page).

## 10. Acceptance criteria (PASS/FAIL — mirrors P0_ACCEPTANCE_CRITERIA.md P0-2)

- [ ] Header appears **above** the P&L block with: dates, route, PAX (+FOC), offices, owner office, source quote (linked), arrival/departure flights, service-confirm count (e.g. 5/6), payment status, invoice status, archive countdown.
- [ ] Flights visible and **editable**; persist after refresh (stored in snapshot; no migration).
- [ ] Blackout and hold/release warnings surface in the header when applicable.
- [ ] **All existing blocks intact** — P&L, cost lines, reconciliation, AP/payments, commissions, guide cash, co-work, day plan, travelers, notes/activity — nothing removed or reordered.
- [ ] Source-quote link opens the originating quotation.
- [ ] No profit/cost/margin/P&L value in the header for any role; Regular/Supervisor page payload unchanged on the finance side (or D-A stripping verified).
- [ ] Existing snapshot keys untouched by flights/route saves (verified by test + a before/after fixture check).
- [ ] `npm test` (287 baseline + new header tests) + `npm run build` green.
- [ ] Paired screenshots captured (§9); owner smoke test signed off.
- [ ] No schema change, no migration, production untouched, no dependency, no secrets.

## 11. Rollback plan

- One commit → `git revert` removes the header cleanly: `ReservationHeader.tsx`, `header.ts(+test)`, `headerActions.ts` are new files; `page.tsx`/`ReservationDetailClient.tsx` edits are additive.
- `snapshot.flights` / `snapshot.route` are **inert if unused** — old code ignores unknown snapshot keys (verified: snapshot parsing is tolerant), so no data cleanup is required after a revert.
- Files to check after revert: the two edited files back to `1340c96` state; no `lib/reservation/header*` remain.
- **No migration rollback needed** — there is no migration.

## 12. Final recommendation & owner decisions needed

**Recommendation: implement "header + warning badges" (middle option).**
- *Minimal header only* would miss the blackout/release/attention signals that make it the "operational heart" the prototype shows — and those signals already exist as tested pure helpers (`attentionFlags`, `optionReleaseStatus`, `holdsSummary`, `blackoutsForRange`), so including them adds little risk.
- *Header + deeper linked summary* (flow-stage pills, per-segment supplier confirmations, passenger import) crosses into P1 scope — excluded.

**Owner, please decide before implementation:**
1. **D-A — Payment/balance visibility for Regular/Supervisor:** show (default; matches the Reports rule where Revenue/AR are visible to all) — or hide (server-side stripped, invoice status label only)?
2. **D-B — Route field:** auto-derived + editable override in `snapshot.route` (recommended), or derived-only (no editing)?
3. **D-C — Warning-state screenshot:** OK to temporarily flip a staging fixture to `option` status (restored afterwards) if no option-status fixture is available?
4. **D-D — Confirm scope choice:** header + warning badges (recommended) / minimal header only.

---

**HARD STOP.** Plan only — no app code, schema, migration, dependency, commit, or production access. Awaiting your approval and the four decisions above before implementation. P0-1 not started.
