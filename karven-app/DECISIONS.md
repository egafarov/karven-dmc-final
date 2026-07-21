# Karven — Confirmed Decisions Ledger (source of truth for conformance audits)

Every owner-confirmed rule lives here as a **checkable** statement. Audits must verify CODE against THIS list (not code-vs-code). When the owner confirms a new decision, add it here in the same turn. Status: ✅ conforms · ⚠️ partial · ❌ violates · ⛏️ not built yet (roadmap). Last audited: 2026-06-29 (6-agent conformance pass).

## Pricing engine (LOCKED)
- ✅ Single Supplement = `single − DBL pp`. **FINAL — never change, never make configurable**, even if other calculators look different.
- ✅ DBL pp = `(single + suppl) / 2`. Triple is **sold at DBL pp**; triple **cost** = DBL + extra bed.
- ✅ Profit is **always in the sale currency** (never USD-only, never local). Fixed markup added in the sale currency.
- ✅ Sale/quote currency = **USD or EUR only** (never AZN/GEL/AMD). Supplier costs may be any currency. (UI selector restricted; engine emits a warning if violated.)
- ✅ **The office that CREATES the booking sets the sale currency — one per quote/reservation, and other (participating) offices cannot change it.** (decided 2026-06-29)
- ⛏️ **Multi-country / multi-segment calculation**: a quote = per-office/per-country **segments**, each with its OWN local cost currency and its OWN markup (per-segment, e.g. AZ ×1.12, AM ×1.10, GE ×1.07–1.20); each segment computed by the single-segment engine in the single sale currency; combined per-pax = Σ segment sells; SS = Σ segment SS. Engine layer `lib/pricing/multi.ts` (built + tested against the real WG LMKIG11N 3-country example; e2e `engine3c.test.ts` runs raw costs through engine→combine within ~1 USD of the program); flags per-tier missing segments so blank tiers aren't silently summed as 0. **Builder UI live at `/quote/multi`** (add country/office segments, per-segment cost currency + per-pax sell + SS, sale-currency USD/EUR, combined per-pax table with per-segment breakdown + missing-tier warnings). Multi-quote **persists** via `saveQuotation` (snapshot `{multi:true, saleCurrency, segments, results, singleSupp}`) → appears in /quotations + renders in the Sales Itinerary (combined per-pax in the sale currency). Per-segment **"From costs"** mode added: enter a segment's local-currency costs (accommodation/dbl room, per-pax services, group cost, per-tier transport, FX, markup%) → `engine.ts` computes the per-pax sell (Manual entry mode kept; toggle per segment). **Co-work segments + inter-office settlement BUILT** (migration 0031 `reservation_segment` applied, RLS lead-office-aware): per-reservation segments by office with a lead flag + segment selling price; `lib/reservation/segments.ts` settlement rules (4 tests) — lead owes each office its segment price, lead retains partner total − Σ others, flags lead-markup/shortfall; Co-work section on the reservation card (add/edit/remove segments, office picker, settlement summary). **Entity reporting in Reports BUILT**: Reports has an Entity filter (Office + sub-offices / This office only / Sub-offices only) using `parent_office_id`, plus a "P&L by office / entity" breakdown table (revenue/cost/profit/margin per operating office). **Profit/margin privacy by role BUILT**: `lib/finance/visibility.ts` (`canSeeProfit` = Admin/Master/Finance; `canSeeAllOfficeFinance` = Admin only), 2 tests. Reports hides Cost/Op.income/Profit/Margin/AP columns + the by-office breakdown from Supervisor/Regular (they see Revenue + AR only, with a notice); the reservation card hides the whole P&L section from them. Granular gating done: optionals net-profit + co-work settlement summary hidden from non-finance. **Virtual-office own AP done**: each supplier cost line carries an operating `office_id` (editable per line when co-work, >1 office), supplier payments carry office_id; `apByOffice` (pl.ts, tested) shows supplier AP per operating office on the reservation card (finance only). **Master/Finance now scoped to their OWN office (+ sub-offices) at the RLS level** (migration 0032): `private.auth_can_see_office(office_id)` = own office, OR admin (all), OR master/finance for sub-offices (parent_office_id). SELECT policies rebuilt on reservation, quotation, reservation_cost, payment, reservation_commission, invoice, optional_tour, guide_cash, reservation_hold, traveler, itinerary_day, reservation_segment. Only **Admin** sees all offices now. (Write policies unchanged — server actions re-select the row, so tighter SELECT also blocks cross-office edits.) Co-work finance half COMPLETE.
- ✅ Sale price rounds **UP to the cent** (`ceilCents`). Only cents are force-rounded.
- ✅ Management / P&L always in **USD**: `toUSD = amount / fx[currency]` (fx = units per USD). `sell()` USD figure uses round2 by design — do not change to ceil (would break MOTUL reconciliation 1247.93 / 1280.18).
- ✅ FOC / TL cost spread over the **paying** pax.
- ✅ Markup: % on cost OR fixed per-pax (in sale ccy) OR manual override; warn if a tier has **both** % and pp.
- ✅ Warn if rates are missing / expired.
- ✅ Editable pax ranges + labels; custom pax (23+1 FOC); multiple options per pax range — /quote now has add/remove pax-option + a Label field; label persists into the snapshot and shows on the Sales Itinerary (fixed 2026-06-29).
- Regression-locked by the real MOTUL F1 case (`engine.motul.test.ts`).

## Quotation ↔ Reservation lifecycle
- ✅ Quotation statuses EXACTLY: Draft, Sent, Follow-up Needed, Revised, Won, Lost, Expired.
- ✅ Reservation statuses EXACTLY: Option / Waiting Confirmation, Confirmed, In Operation, Completed, Cancelled, Archived.
- ✅ A quotation/calc is **not** a reservation; saved under partner history; becomes a reservation only on client confirm (convert).
- ✅ Convert ⇒ quotation auto-**WON**; reservation starts **Option**. WON not manually settable.
- ✅ Completed reservations auto-**Archive 14 days after tour end** (daily cron).
- ✅ Option release deadline **derived = earliest confirmed-hotel release date** — `reservation_hold` table + `lib/reservation/holds.ts` rules + holds editor on the reservation card; recomputed on every hold change; manual field used only when no holds exist (fixed 2026-06-29).
- ✅ Group threshold ~10 rooms warning (below-threshold + group flags from confirmed rooms); reduce/increase framed as allotment change, not cancellation (fixed 2026-06-29).

## Finance / Co-office / P&L
- ✅ Management P&L in USD; client + supplier payments, partials, dates, history, balances.
- ✅ Cancelled reservations **never deleted**; keep all financial history.
- ✅ Restaurant/shop/other commissions = operational profit of that reservation; show in reservation P/L **and** commission reports.
- ✅ Supplier-side and partner-side penalty economics are **independent**.
- ✅ No VAT/tax accounting in MVP.
- ✅ Co-work **segments per office**; lead office invoices partner; inter-office settlement (lead owes each office its segment price) — `reservation_segment` (mig 0031) + `lib/reservation/segments.ts` + Co-work panel on reservation card (built 2026-06-29). See also the full Co-work block lower in this file.
- ✅ Virtual office own supplier AP + parent reports by **entity** (combined / parent-only / child-only) — `apByOffice` (pl.ts) per operating office + Reports Entity filter & by-office P&L (built 2026-06-29).
- ✅ Master/Finance **office-scoped** (own office + sub-offices); only Admin sees all offices — RLS `auth_can_see_office`/`auth_can_manage_office` (migs 0032/0033, built 2026-06-29).
- ⛏️ FOC rooms **received** vs **granted** tracked separately (retained = margin) — **not built**.
- ✅ Cost Sheet: Expected (sold calc) vs Actual per supplier, variance + reason codes — `reservation_cost.expected_amount` + `variance_reason` (migration 0029 applied), `lib/reservation/costsheet.ts` rules (3 tests), reconciliation panel on the reservation card (per-line expected/actual/variance/reason + by-supplier rollup + unexplained-variance warning) (fixed 2026-06-29).
- ✅ Guide cash-float — `guide_cash` table (migration 0030 applied) + `lib/reservation/guidecash.ts` rules (3 tests); per-guide held-cash balance (advance + collection − expense − return) with settled/to-settle flag on the reservation card; operational only, not folded into P&L (fixed 2026-06-29).
- ✅ **Audit log** — append-only `audit_log` (migration 0036) via SECURITY DEFINER trigger on reservation/cost/commission/payment/invoice/segment/optional/guide_cash/profile; records actor, time, table, row, action, before/after JSON, reason; read-only to admin/master/finance, no client writes; verified live (2026-06-30).
- ✅ **Financial locking** — Regular/Supervisor cannot edit financial values after tour start; **Finance** added to Master/Admin as allowed post-start correctors (`phase.ts`). Archived reservations are immutable: DB trigger (migration 0037) blocks UPDATE/DELETE on cost/commission/segment/invoice for all roles — corrections go in as adjustment INSERTs, which require a reason; verified live (2026-06-30).
- ✅ **Invoice correction (sent) = Option A** (owner-approved 2026-06-30). Sent invoices immutable; cancel a sent/draft invoice with a REQUIRED reason (`cancel_invoice` RPC → audit_log.reason); cancelled invoice kept in history; re-issue creates a NEW invoice for the same reservation; per-tenant sequential numbers (INV-00001) via DB trigger; one-invoice-per-reservation unique constraint dropped (migration 0038). Credit notes deferred to the future tax milestone.
- ✅ **Post-start correction reasons** — after tour start (non-archived), corrections to supplier costs, sale prices, penalties, commissions and segment prices require a reason, written to audit_log.reason via SECURITY INVOKER correction RPCs (`correct_reservation_cost`/`_commission`/`_segment`, migration 0039); UI prompts once per session and reuses. Invoice-line corrections use the cancel+reissue flow above.
- ✅ **Backup/rollback + cron monitoring** — documented in DEPLOY.md §5/§6 (pg_dump before each migration, app redeploy rollback, no DB down-migrations; `cron.job_run_details` inspection for the auto-archive job).

## Documents & branding
- ✅ MVP docs: Sales Itinerary, Final Itinerary, Invoice, Voucher, Rooming List, Guide Operation Sheet.
- ✅ Sales Itinerary = commercial (hotels "or similar", includes/excludes, pricing, child policy, validity, remarks; sell-side only).
- ✅ Invoice has a default structure but lines are **editable before send**; **locks on send — enforced server-side** in `updateInvoice` (rejects edits unless status='draft'), not only the hidden UI button (fixed 2026-06-29 audit).
- ✅ Voucher = **one general voucher** for the whole tour in MVP.
- ✅ Interface + generated documents in **English** this version.
- ✅ Sale price on documents shown in the **sale currency** (USD or EUR) — Sales Itinerary + Invoice now read `saleCurrency`/`sellLocal` (fixed 2026-06-29).
- ✅ Hotel-facing docs must **not show the partner/agency name** — Rooming List now shows the group ref instead (fixed 2026-06-29).
- ✅ Branding two layers: **KARVEN** = permanent embedded software brand (login + app shell, non-removable); **MICE&Travel** = replaceable tenant brand on documents.
- ✅ Per-partner default brand + per-reservation brand override (multi-brand white-label) — `brand` table (migration 0026, applied) + `partner.default_brand_id` + `reservation.brand_id`; Brands manager in Settings, default-brand picker on partner, override picker on reservation; every doc resolves via `loadBrandForReservation`/`loadBrandForQuotation` (override → partner default → tenant default) (fixed 2026-06-29).
- ⛏️ Final Itinerary structured fields for flights / menus / emergency contacts — partly free-text.
- ✅ Blackout calendar (country/city, Hard/Warning, one-off periods) — `blackout` table (migration 0028 applied) + `lib/blackout.ts` overlap rules (4 tests); manager in Settings; overlaps surfaced on the reservation card, Final Itinerary (operational note) and Sales Itinerary (client remark) (fixed 2026-06-29).
- ⛏️ Per-museum weekly open-day validation in Final Itinerary — still not built (needs a museum catalogue + structured day-activity links; Final Itinerary days are free-text today).
- Treat uploaded sample docs as understanding to **improve**, not replicate 1:1.

## Security / roles / RLS
- ✅ Roles EXACTLY: Admin, Master, Supervisor, Regular, Finance.
- ✅ Office visibility rules are separate from roles; private costs/notes protected.
- ✅ Profile self-escalation blocked server-side (column-grant revoke).
- ✅ Convert / version inherit office+tenant from the source row, not the actor.
- ✅ Enforcement server-side (RLS + server actions re-check affected rows).
- ✅ Child-office reservations visible only to Master/Finance/Admin.
- ✅ Tenant isolation via RLS holds; service-role admin client is server-only.

## Scope discipline / UX
- ✅ NOT a CRM — only a small B2B partner mini-CRM. No lead scoring, deal pipelines, marketing automation.
- ✅ MICE handled via custom / extra services (no separate MICE logic).
- ✅ Transport pricing **manual** in MVP (per-km auto = v2).
- ✅ UI in English; Karven palette reaches every screen.
- ✅ Extra-service / cost-line price editable by any staff **before** tour start, **Master/Admin only after** start — server-side guard in `costActions.ts` + tested rules in `lib/reservation/phase.ts` + UI lock banner (fixed 2026-06-29).
- ✅ Optional tours (on-site off-invoice vs operator-sold on-invoice; min-pax; guide/TL commission %) — `optional_tour` table (migration 0027 applied) + `lib/reservation/optionals.ts` rules (4 tests); optionals editor on reservation card; net profit (sell − cost − guide/TL commission, counted only at min-pax) folded into reservation **and** Reports operational income/P&L (fixed 2026-06-29).
- ⛏️ Shared component library (inputs/cards) — currently copy-pasted; palette unified.

## Itinerary Constructor — reusable drafts (CORE-2A / AQA-023, decided + built 2026-07-10)
- ✅ The Itinerary Constructor is a **reusable draft-programme builder**, not a quote-tied tool — plans are saved and reused across quotations.
- ✅ Constructor plans are **nights-based** — identified by number of nights (1–30), not by a calendar date range.
- ✅ Constructor plans are **date-free** — no arrival/departure dates are entered in the Constructor.
- ✅ **Arrival/departure dates belong to the quotation flow** — concrete dates are assigned when a draft is used in a quotation (AQA-024 / CORE-2B), never in the Constructor.
- ✅ A plan stores **nights + involved countries (subset of AZ/GE/AM/TR) + halal flag** plus day-by-day items; legacy `start_date`/`end_date` are kept (nullable since 0048) for backward compatibility.
- ⛏️ **Office derivation from countries is deferred** — the draft is authored under the creator's office; `countries[]` is captured so offices can be derived later in the consumption/operations flow (not built in CORE-2A).
- ✅ **Closed-day checks remain advisory** — date-free days carry weekday −1, so closed-day/overlap warnings are advisory only and never block saving.
- Built by migration `0062_constructor_reusable_drafts` (additive) + `lib/constructor/drafts.ts`; merged PR #19 (`f1c0bf8`), applied to staging + production. Verdict `CORE-2A_COMPLETE_WITH_TECH_DEBT`; non-blocking debt and full closeout in `../P2_CORE_2A_CLOSEOUT_REPORT.md` (§5 "Outstanding Technical Debt").


## Role visibility — supplier-side operational finance (owner decision 2026-07-21)
- ✅ **Supervisor and Regular MAY see supplier-side operational finance within their own office scope** — individual supplier **cost lines** (buy price), the **cost-sheet reconciliation** (expected/actual/variance per supplier), and **supplier payments / AP / balances**. They need this to run mutual settlements with suppliers; it is **intentional business behaviour, not a leak**. Matches current code: on the reservation detail these sections sit **outside** the `showProfit` gate in `ReservationDetailClient.tsx` (the gate wraps only the "Reservation P&L (USD)" summary card).
- ✅ **Still forbidden for Supervisor/Regular:** profit, margin, revenue, commissions / income, optionals net profit, aggregated / by-office **P&L**, and any **cross-office** data outside their scope. Revenue and commissions are not even sent to their client layer (neutralised to `0` / `[]`); enforced by the `showProfit` render gate + RLS `auth_can_see_office` (own office only), and locked by `reservationProfitVisibility.test.ts`.
- Reconciliation note: this does **not** contradict the earlier "Profit/margin privacy by role" bullet. That bullet governs the **P&L / Reports** surfaces (hidden from Supervisor/Regular); this decision governs the **supplier-side operational** surfaces on the reservation detail (visible to them). Two different kinds of "finance" — supplier-side operational vs profit/revenue.

## Itinerary Constructor — Auto-Notes confirmation UI (owner decisions 2026-07-21, S4b / LEG-011)
- ✅ **Location:** the confirmation surface lives in the **Itinerary Constructor** (next to the day-by-day editor) — auto-notes derive from the reusable, date-free plan, not from a specific reservation.
- ✅ **Presentation:** inline **non-blocking banner + expandable review panel** (never a blocking modal), matching the constructor's "advisory, never blocks saving" model.
- ✅ **No silent auto-apply:** nothing changes without an explicit operator action; the operator clicks **"Apply N safe changes"**.
- ✅ **Bulk-apply the safe buckets** (insert / refresh / remove) in one action — non-destructive to human edits by construction.
- ✅ **Per-conflict resolution** for a human-edited auto note: **Keep mine / Use auto / Dismiss** (one explicit choice each). Human-edited auto notes are surfaced as **conflicts** and are **NEVER** included in the bulk safe apply — human edits are never overwritten.
- ✅ **Auto chip:** auto-authored notes render with a small **"auto"** chip; a human-edited auto note is visually distinct (**"auto·edited"**).
- ✅ **No fabricated return note:** if the plan's last day has no derivable city, the engine emits **no** "Return to …" note (never invents a place); the UI shows an advisory **hint** to add a city instead.
- ✅ **No new migration** — provenance columns `origin` / `auto_hash` already live (migration `0072`).
- Status: engine `lib/constructor/itineraryAutoNotes.ts` built + test-locked; confirmation UI implemented in **PR #39** (`feat/s4b-autonotes-confirm-ui`), **open, not merged** (awaiting owner merge, sequenced after S1).
