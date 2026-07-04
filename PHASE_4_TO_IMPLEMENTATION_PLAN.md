# PHASE 4 → Implementation Plan (P0 only)

**Date:** 1 July 2026 · **Status:** PLAN ONLY — nothing implemented. The project stays in **READ-ONLY audit mode** until the owner explicitly approves the implementation phase.
**Scope:** the 4 confirmed **P0** items only. P1/P2/P3 remain in `PHASE_4_FIX_BACKLOG_DRAFT.md` and are out of scope here. **Do not** start with catalogue refinements, Guide Chart, or Work Queue.

**Hard constraints (carried into implementation):** no production migration without written owner approval; production (`urlwatjtibfloefdbizd`) untouched; all dev/test on **staging** (`gkdevhytpemrziqxzyeq`); `SUPABASE_SERVICE_ROLE_KEY` stays server-only; the capture harness / `cookies.json` never committed.

---

## 0. P0 implementation sequence (recommended order + why)
1. **P0-4 Users staging service-role config** — do first: it's env-only (no code), unblocks full Users testing, and de-risks nothing else. (Owner performs the key entry.)
2. **P0-3 Reports CSV/Excel export** — smallest code change, self-contained, no schema; quick win + immediately useful for alpha.
3. **P0-2 Reservation Card operational summary header** — medium; mostly assembling existing data + one new flights field (snapshot-first, no migration).
4. **P0-1 Quotation 1–3 hotel options / "or similar"** — largest; touches the builder + snapshot + Sales Itinerary + convert-to-reservation; do last so the earlier items are already green.

> Rationale: ascend by risk/complexity, front-load the zero-code config, and leave the pricing-adjacent change (hotel options) for last with the most surrounding safety already in place.

---

## 1. P0-4 — Users: configure staging `SUPABASE_SERVICE_ROLE_KEY`
- **Business purpose:** let Admin/Master create users and edit roles/offices so the Users screen can be fully tested in alpha.
- **Current gap:** `lib/users/list` reports `serviceKey=false`; `UsersClient` shows "Service role key not configured" instead of the team list + create form.
- **Files likely affected:** **none (code).** Only `karven-app/.env.local` (server env).
- **DB changes:** none. **Migration:** none. **RLS impact:** none (user creation uses the service role server-side, as designed; RLS unchanged).
- **Who does it:** **the OWNER** adds the key (I must not handle secrets). Add `SUPABASE_SERVICE_ROLE_KEY=<staging service_role key>` (server-only, **never** `NEXT_PUBLIC_…`) then restart the dev server.
- **Test plan:** `npm test` unaffected; manual — open `/users` as Admin.
- **Visual verification:** the "Create user" form + "Team (N)" table render; role + office dropdowns work; a role change persists after refresh. Capture `users_AUDIT_configured.png` for the recheck.
- **Rollback:** remove the env var + restart (screen returns to the warning; no data change).
- **Risk:** **Low** (config only). **Complexity:** **XS.**
- **Security note:** the key is a server-only secret — never `NEXT_PUBLIC`, never pasted into reports/screenshots/commits; keep it out of `git` (it lives in `.env.local`, which is already `.env*`-ignored).

## 2. P0-3 — Reports: CSV / Excel export
- **Business purpose:** operators/finance export the P&L / AR / AP report to spreadsheets.
- **Current gap:** `/reports` has Print/PDF only; no CSV/Excel.
- **Files likely affected:** `src/app/reports/page.tsx` (it already computes `rows`, `byOffice`, totals and `canP`); a small client "Export" control (new `src/app/reports/ReportExport.tsx` client component) or a server action `src/app/reports/exportActions.ts`. Optional lib for XLSX (e.g. SheetJS) — CSV needs no dependency.
- **DB changes:** none. **Migration:** none. **RLS impact:** none — data is already office/entity-filtered server-side; **the export must reuse the same `canSeeProfit` gating** so cost/profit/margin/AP columns are **omitted** for Regular/Supervisor.
- **Test plan:** unit-test the row→CSV serializer (columns, escaping, totals); a `canP=false` case asserts profit/cost/margin/AP columns are absent. `npm test` green.
- **Visual verification:** export as Admin → CSV + Excel open with the same figures as the screen; export as a Regular test user → no profit/cost/margin/AP columns. Totals row equals the on-screen totals.
- **Rollback:** remove the export control/action (revert commit); report page otherwise unchanged.
- **Risk:** **Low.** **Complexity:** **S.**
- **Scope detail:**
  - **CSV:** the visible management-report columns (Code, Office, Partner, Start, Status, Revenue, [Cost, Op.income, Profit, Margin — finance only], AR, [AP — finance only]) + a Total row; filename `karven-report_{from}_{to}.csv`.
  - **Excel:** same columns/rows as a single sheet; number formatting for currency; a second "By office/entity" sheet mirroring the on-screen breakdown (finance-only figures gated identically).
  - **Totals-match rule:** the export computes nothing new — it serializes the already-computed `rows`/`byOffice`/`T` so figures are identical by construction.
  - **Profit-safety rule:** branch on the same `canP` used for rendering; never serialize gated columns when `canP` is false.

## 3. P0-2 — Reservation Card: operational summary header
- **Business purpose:** restore the "operational heart" at-a-glance header the prototype has; the current P&L-first layout isn't enough for operators.
- **Current gap:** `/reservations/[id]` opens on the P&L card; no summary header.
- **Files likely affected:** `src/app/reservations/[id]/page.tsx` (loader — pass a few more props), `src/app/reservations/[id]/ReservationDetailClient.tsx` (new header block above the P&L), possibly a new `ReservationHeader.tsx`. Data helpers already exist (`cockpit.ts`, `holds.ts`, `blackout.ts`, `pl.ts`).
- **DB changes:** **one new data point — flights.** Recommend **snapshot-first**: store `snapshot.flights = { arrival, departure }` (text) so **no migration** is needed; add a small editable "Flights" field on the header (operator can type them) OR carry them from the P1 quote header. *(If the owner prefers a typed column later, that's a P1 migration; P0 stays migration-free.)*
- **Migration:** **none** (snapshot-first). **RLS impact:** none (same reservation row + existing office scoping).
- **Header fields (all from data that already exists, except flights):**
  - **Dates** — `reservation.start_date/end_date`.
  - **Route** — derived from `snapshot.program` day cities (or `snapshot.countries`).
  - **PAX** — top tier `snapshot.results[].pax` and/or `traveler` count (`x+FOC` from leaders).
  - **Offices** — from `reservation_segment` + cost-line `office_id`s (co-work).
  - **Owner office** — `reservation.office_id` → office code.
  - **Source quote** — `reservation.quotation_id` → link to the quotation.
  - **Arrival / departure flights** — `snapshot.flights` (new, editable).
  - **Service-confirmation count** — confirmed vs total `reservation_cost` lines (e.g. "5/6 confirmed"). *(Full per-segment supplier confirmation stays the deferred future feature.)*
  - **Payment status** — client payments vs invoice total (add a client-payment sum to the loader, mirroring the invoice page).
  - **Invoice status** — `invoice.status` + number (already loaded).
  - **Archive countdown** — `end_date + 14 days` (matches the auto-archive rule).
  - **Blackout / release warnings** — reuse `blackoutsForRange` + `holdsSummary` (already computed; surface as header banners).
- **Preserve:** all current P&L / cost / reconciliation / AP / payments / commissions / guide-cash / co-work / travelers / notes blocks stay exactly as they are — the header is **added above**, nothing removed.
- **Test plan:** unit-test the header derivations (route from program, pax from results/travelers, service-confirm ratio, archive countdown). `npm test` green.
- **Visual verification:** open the populated `AUDIT-VISUAL-001`; header shows every field (flights editable), P&L untouched; capture `reservation_card_header.png` and compare to `DMC_Reservation_Card.png`.
- **Rollback:** the header is an additive component — remove it (revert commit); the rest of the card is unchanged. Snapshot `flights` is inert if unused.
- **Risk:** **Low–Medium** (additive UI; one new snapshot field). **Complexity:** **M.**

## 4. P0-1 — Quotation: 1–3 hotel options / "+ option" / "or similar"
- **Business purpose:** a single commercial offer must be able to present alternative hotels of the same category for the same itinerary (core DMC sales workflow).
- **Current gap:** the builder holds a **single** hotel sequence (`stays: UIStay[]`); the Sales Itinerary shows one hotel per stay + "or similar" text.
- **Files likely affected:** `src/app/quote/QuoteClient.tsx` (per-stay options UI), `src/lib/quote/build.ts` (`Stay` model), `src/lib/quote/snapshot.ts` (parse/serialize options), `src/lib/pricing/engine` (unchanged — see design), `src/app/quotations/[id]/sales-itinerary/page.tsx` (render options), `src/app/quote/actions.ts` (`saveQuotation`/`saveQuotationVersion` carry options; `convertToReservation` picks the confirmed hotel). `snapshot` is JSONB.
- **DB changes:** **none** — options live in `snapshot.stays[i].options` (JSONB). **Migration:** **none.** **RLS impact:** none.
- **Design (preserves the verified pricing engine):**
  - **How to support 1–3 options per stay:** extend each stay to `{ ...stay, options: HotelOption[] }` where `options[0]` is the **lead** hotel and `options[1..2]` are same-category alternatives. UI: a "+ option" button per stay (max 3), each option pickable from the catalogue (or manual), with a "lead" toggle.
  - **How "or similar" appears:** the Sales Itinerary already prints "or similar"; extend the Accommodation row to list the option names — e.g. **"Wyndham Baku / Hilton Baku / Marriott Baku (or similar)"** — keeping the existing "or similar" wording + the child-policy remark.
  - **How each option affects pricing:** **the lead option prices the quote** exactly as today — the per-night newest-wins resolution (`buildQuoteHotels`) runs on the lead, so the verified engine and results tiers are **unchanged**. Alternatives are same-star "or similar" equivalents shown commercially and **not** separately priced by default. *(Optional P1 enhancement: a "price each option" toggle that re-runs the engine per option to show a small per-option delta — additive, not required for P0.)*
  - **How it flows into the Sales Itinerary:** from `snapshot.stays[i].options` → the Accommodation & route table (names joined + "or similar").
  - **How it converts to a Reservation:** on **convert-to-reservation (status → WON)**, the operator **picks the confirmed hotel** from each stay's options; the chosen hotel becomes the `itinerary_day.hotel` / Final-Itinerary confirmed hotel and the reservation's supplier cost line. The frozen quotation snapshot **retains all options** for history.
  - **Preserve existing engine improvements:** pax tiers (custom labels, multiple options per range), live margin/override, per-night newest-wins resolution, multi-currency, snapshot versioning — **all untouched**; hotel options are an additive commercial layer on top.
- **Test plan:** unit-test snapshot round-trip of `stays[i].options`; assert the lead option drives `buildQuoteHotels`/`results` (pricing identical to a single-hotel quote when only a lead is present — regression guard); test convert-to-reservation picks the confirmed hotel. `npm test` green (existing 245+ tests must stay green).
- **Visual verification:** build a quote with 3 hotel options on a stay; Sales Itinerary shows "A / B / C (or similar)"; price tiers equal the lead-only price; convert → the picked hotel appears on the Final Itinerary. Capture `quote_hotel_options.png` + `sales_itinerary_options.png` and compare to `DMC_Quotation_Screen.png`.
- **Rollback:** the options array is additive and back-compatible (a stay with no `options` behaves exactly as today); revert the commit to remove the UI/render. No data migration to undo.
- **Risk:** **Medium** (pricing-adjacent, but the engine is untouched by design). **Complexity:** **L.**

---

## 5. Cross-cutting notes
- **Order types / tour code / in-out airports (P1)** are related to both the quote header and the reservation header; capturing flights on the reservation in P0-2 is a stopgap until the P1 quote-header work feeds them forward.
- **No P0 item requires a database migration.** If, during P0-2, the owner prefers typed `reservation.flights`/`route` columns over snapshot fields, that becomes a **P1 migration** (staging-first, with the safety checklist) — P0 remains migration-free.
- Every P0 item has a **paired-screenshot recheck** against its prototype, mirroring the Phase 4 method, so "done" is evidence-backed.

*Nothing above is implemented. Await explicit owner approval to leave READ-ONLY mode before writing any code.*
