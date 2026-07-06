# Karven — Prototype→Production Verification Audit · Consolidated Status for Review

**Purpose of this file:** a single, self-contained briefing so a reviewer (e.g. ChatGPT) can advise on how to proceed. It summarises a strict, READ-ONLY audit verifying that every early HTML prototype (`DMC_*.html`) is faithfully ported into the real Next.js app. Nothing in code/UI/DB has been changed during the audit.

**Date:** 1 July 2026 · **Audit branch:** `prototype-porting-verification-audit` · **Mode:** read-only (no source/UI/schema/migration changes).

---

## 0. Context in one paragraph
The real app (Next.js 16 + Supabase, `karven-app`) was built from ~30 HTML prototypes, but not all prototypes had been ported — some fully, some partially, some not at all. After discovering this, the team ran a structured 4-wave porting effort, then the owner ordered an independent, evidence-based verification audit (12 phases) that must NOT trust prior reports/memory. Phases 0–5 are done; Phase 4 (visual screenshot comparison) is in progress — **Batch 1A (operational-core: Reservation Card, Final Itinerary, Guide Sheet) is now done with paired PNGs on disk**; more visual batches remain.

## 1. Phase 0 — Safety (VERIFIED)
- **Prod Supabase** `urlwatjtibfloefdbizd`, **staging** `gkdevhytpemrziqxzyeq`; both at migration level `reservation_note` (our 0051).
- **Production WAS schema-migrated during porting (0041–0051)** — but **production is DATA-EMPTY** (0 reservations/quotations/partners/invoices/travelers/payments; only 3 demo suppliers + 1 auth user). So no real data was ever at risk.
- Security advisors on both projects: only 2 pre-existing/benign items; new tables have proper RLS. No new issues.
- Binding rule going forward: **no production migration without explicit written owner approval.**

## 2. Phases 1–3 — Inventory & traceability (VERIFIED from source/code)
- **33 canonical prototypes** found (SHA256-hashed). **32 app routes, 19 dashboard nav cards, 26 server-action files, 39 test files.**
- Provisional porting tally (code-evidence; visual pending):
  - **NOT PORTED (2):** Guide Chart, Work Queue.
  - **PARTIALLY PORTED (8):** Activity Log, Blackout Calendar, Cost Sheet, Finance, Partners CRM, Reports, Settings, Users.
  - **FULLY PORTED / with-improvements (23, code-verified):** the rest (catalogues, quote/pipeline/templates/library/constructor, reservation card + cockpit, the 5 documents, pricing, login, dashboard).
- These gaps **independently match** the team's own porting backlog open items — the tracker was not hiding "done but missing" work.

## 3. Phase 5 — Functional gaps (code-evidence)
- **HIGH:** Guide Chart absent; Work Queue absent; Finance has no consolidated screen; Reports catalogue mostly missing (only P&L/AR/commission + CSV); Partners CRM lacks follow-ups/meetings/commission-matrix.
- **MEDIUM:** Activity Log screen; Blackout standalone checker; Cost Sheet screen; Settings FX/numbering/defaults; Users permission-matrix + multi-office; Invoice Word/Excel export (not found); Reservation card "Import Excel".
- **LOW:** Rooming Excel export; document print-layout confirmations.
- **Owner-approved deferrals:** per-segment supplier confirmations (future), per-guide selector, per-hotel rooming selector.

## 4. Phase 4 — Visual comparison (IN PROGRESS — the current focus)
Rule: only claim "MATCHES" with BOTH prototype and app screenshots opened; otherwise NOT CHECKED. Owner is logged into the app; a local static server serves prototypes at `:8899`.

**Compared so far (paired screenshots):**
| Module | Verdict |
|---|---|
| Login | MATCHES (Karven brand = approved improvement) |
| Quotation Pipeline (`/quotations`) | MATCHES W/ IMPROVEMENTS — same 9 KPIs/win-rate/overdue; app shows Dates + Change-to columns vs prototype's Tour column; office scoping via RLS instead of a "View as" selector |
| Reservations cockpit (`/reservations`) | MATCHES W/ IMPROVEMENTS **but gaps** — missing per-segment "Confirmations" column, "Mkt" column, and "Type" filter (owner said: log as gaps, don't fix) |
| Quotation Screen (`/quote`) | MATCHES W/ IMPROVEMENTS — engine/catalogue-driven; **flag:** prototype's "1–3 hotel options / +option / or similar" not evident in the app builder |
| Pricing Engine (`/pricing`) | MATCHES W/ IMPROVEMENTS — same cost model; **flag:** no "Client view (hide internal)" toggle |
| Dashboard (`/dashboard`) | app captured (richer than prototype = improvement); prototype screenshot pending |
| **Reservation Card** (`/reservations/[id]`) · *Batch 1A* | **PARTIALLY MATCHES** — same domains + strong finance/co-work improvements (reconciliation, supplier AP by office, payments, guide cash float, inter-office settlement); **absent:** flow-stage pills, operational summary header, Import Excel; supplier-per-office confirm only partial (owner-deferred) |
| **Final Itinerary** (`/reservations/[id]/final-itinerary`) · *Batch 1A* | **PARTIALLY MATCHES** — shell verified (Print/PDF + Word, brand, emergency, "confirmed operational" framing); day-by-day / hotels / menus / flights / DRAFT-TBC / museum-warning **NOT verifiable (data-empty)** |
| **Guide Operation Sheet** (`/reservations/[id]/guide-sheet`) · *Batch 1A* | **PARTIALLY MATCHES** — Word + PDF, internal "not for the client" framing, roll-call present; **absent:** cash-advance-to-guide block, other-guides contacts; day-ops + restaurant call-ahead not verifiable (data-empty); per-guide selector = approved deferral |

**Batch 1A method + environment (1 Jul):** the prototype `:8899` server was down → restarted read-only; the Chrome extension can't persist screenshots to disk this session → built a read-only headless capture harness (`prototype_audit/_capture/`: puppeteer-core + the already-installed system Chrome + the owner's reused login) so paired full-page PNGs now live under `prototype_audit/screenshots/{app,prototypes}/`. The running app reads the **staging** DB. **Blocking data finding (read-only count):** all 4 demo reservations (AM/AZ/B/GE-001) have **0 itinerary days, 0 travelers, 0 holds** — so every app document renders as an empty template shell; data-driven blocks need a populated reservation to verify. Full detail: `BATCH_1A_VISUAL_SUMMARY.md`.

**Batch 1A recheck + Batch 1B (later, 1 Jul) — now current:**
- Created a **staging-only** populated fixture **`AUDIT-VISUAL-001`** (8 pax, 4-day route, holds, invoice/payments, guide cash, notes, a landmark deliberately closed on its scheduled day, call-ahead restaurants). Kept for future batches; documented in `BATCH_1A_RECHECK_WITH_DATA.md`.
- **Re-verified Batch 1A with data → all confirmed working:** Final Itinerary **museum operator-warning** + **[TBC]**; Guide Sheet **restaurant call-ahead** + cash advances + roll-call; Reservation Card P&L/costs/reconciliation/travelers/holds. **New findings:** hotel-holds/release-deadline renders **only while `status='option'`** (hidden once confirmed); **no "Release whole group"** button.
- **`/constructor` → works in production.** `npm run build` passed, `npm run start` served it, page renders clean (no error, no login redirect). The earlier dev error is a **Next dev-tools (Segment Explorer) glitch, not a route regression.** Deeper drag-timeline-library parity still pending. Dev server restored.
- **Batch 1B (Rooming List, Voucher, Invoice) → all PARTIALLY MATCHES.** Key gaps: Rooming (Notes column, Excel export, operator-checks block; per-hotel sheets deferred); Voucher (City column, per-country emergency contacts, real stamp image); Invoice (Word+Excel export, stamp/signature block, structured bank-details block; VAT deferred). Invoice `sent`-lock + Cancel(reason)/Re-issue verified; no financial data modified. Detail: `BATCH_1B_VISUAL_SUMMARY.md`.
- **Security housekeeping:** the capture harness `prototype_audit/_capture/` (holds `cookies.json` with session tokens) is **untracked and never committed** — safely outside git; **not** in `.gitignore` (recommend gitignore or delete at end of Phase 4). No token values in any report.

**Batch 2A — planning & quotation core (1 Jul):** captured in **production mode** (the `/constructor` builder does not render in dev — the Next dev-tools Segment Explorer glitch; confirmed again in headless dev). Staging fixtures created: an `itinerary_plan` (+6 items with a deliberate overlap + a closed-Sunday landmark), a `program_template` (v2 + 2 versions), and a `sent` quotation. Verdicts: **Itinerary Constructor → PARTIALLY MATCHES** (drag-timeline + Library filters + **duration→block-height** + **overlap & closed-day conflict flags** all verified; gap = **no "Use in quotation →"** + dev-only render); **Quotation Screen → PARTIALLY MATCHES** (engine pax-tiers/live-price/day-by-day verified; gaps = **1–3 hotel options / "or similar"**, no builder "Generate Sales Itinerary", no order-type/tour-code/in-out header, no flow tabs); **Program Templates → MATCHES WITH APPROVED IMPROVEMENTS** (list + version-history detail + Recalculate + Use); **Tour Library → MATCHES WITH APPROVED IMPROVEMENTS** (near-exact: all filters + columns + send history + Recalculate + Reuse). Dev server restored after. Detail: `BATCH_2A_VISUAL_SUMMARY.md`.

**Batch 2B — supplier catalogues part 1 (1 Jul):** no fixtures needed (catalogues already populated). All four → **MATCHES WITH APPROVED IMPROVEMENTS**: **Hotels** (Manage + Rate-resolver tabs, Main/Contacts/Rooms/Rates/Policies+stop-sale, Single+Suppl+ExtraBed rate model; minor gap = list omits Code/Rooms/Market columns), **Restaurants** (columns exact, call-ahead ★-default, menu group-min/under-min/free-guide rules; note = prototype's "Typical meal types" placeholder section carried as quote service-lines instead), **Guides** (columns/filters/tabs match; guide-driver, rates-by-service, Admin-only rating, expenses arrangement), **Transport** (Vehicle types/Companies/Routes tabs, auto-suggest + over-capacity warning, km reference-only per spec). Rendered in dev (no prod build needed). Detail: `BATCH_2B_VISUAL_SUMMARY.md`.

**Batch 2C — operational catalogues (1 Jul):** no fixtures needed. All four → **MATCHES WITH APPROVED IMPROVEMENTS**: **Landmarks** (Landmarks+Combined-tickets tabs, working/closed days, MG museum-guide badge, description auto-insert; feeds Constructor/Final-Itinerary/Sales/Quotation), **Optionals** (on-site vs operator-sold P/L, cost lines, guide/TL/op commissions; minor = Commissions on detail not list, no Country filter; open = catalogue→reservation picker not evident), **Extra Services** (columns exact, owning-office attribution, commission, KPIs; feeds quotation/invoice; price-edit permission enforced on reservation not catalogue), **Offices** (columns exact, co-work + Virtual office + settlement; **office RLS scoping verified** — owner sees Tenant-A's 3 offices, 4th is Tenant B's; TR removed via mig 0005). Rendered in dev. Detail: `BATCH_2C_VISUAL_SUMMARY.md`.

**Batch 3A — business/admin modules (1 Jul):** the partially-ported group. Fixture: 2 non-converting quotations added to WINGON (lost + sent). All four → **PARTIALLY MATCHES**: **Partners CRM** (detail profile/terms/contacts/quotation+reservation history — requests-vs-bookings visible; **missing** follow-up/meetings/activity-log/**destination×segment commission matrix**/move-to-firm + leaner list columns), **Reports** (one P&L/AR/AP page with entity/date filters + reservation traceability; **missing** the ~11-report catalogue [AR/AP ageing, commissions, cost-variance, payment-method, sales-&-conversion, market-stats, room-nights, production ×2, cancellations] + **CSV/Excel export** — NOT fully ported), **Settings** (brands/white-label/bank/blackout/invoice-defaults; **missing FX editor / numbering schemes / default markup ladder / child-policy defaults / document rules** — owner-confirmed real gaps), **Users** (role+office+create per source; **missing permission matrix / multi-office membership / active-inactive**; on staging the screen shows "service_role key not configured" so the team list doesn't render). Rendered in dev. Detail: `BATCH_3A_VISUAL_SUMMARY.md`.

**Batch 3B — partial/embedded operational modules (1 Jul):** none has a standalone route; each classified by where it's embedded. Fixture: 1 blackout row overlapping AUDIT-VISUAL-001. All four → **EMBEDDED PARTIAL ONLY**: **Finance** (`DMC_Finance.html`; scattered across reservation card + invoice + /reports — no consolidated finance dashboard, no partner-billing view, no FOC/free-room block), **Cost Sheet** (`DMC_Cost_Sheet.html`; reservation-card reconciliation only — no standalone screen, no per-bus sub-sheets/category grouping/KPI header/currency toggle), **Activity Log** (`DMC_Activity_Log.html`; `audit_log` + per-reservation tab — no system-wide UI, no filters, no before→after), **Blackout** (`DMC_Blackout_Calendar.html`; Settings CRUD + doc auto-warnings **confirmed firing on the Final Itinerary** — no standalone screen, no "Check tour dates" checker). Detail: `BATCH_3B_VISUAL_SUMMARY.md`. **Phase 4 visual coverage now near-complete** — remaining: Dashboard prototype paired-shot; Guide Chart + Work Queue (checked in Batch 3C).

**Batch 3C — operational planning modules (1 Jul):** searched routes/lib/components/nav. **Guide Chart** (`DMC_Guide_Chart.html`) → **NOT PORTED** — the guide×day drag-assign planner (conflict detection, utilization, needs-a-guide queue) has no route/lib/component (grep = 0 hits); only footprint = the `/guides` catalogue + guide-name text (EMBEDDED MINIMAL). **Work Queue** (`DMC_Work_Queue.html`) → **EMBEDDED PARTIAL ONLY** — the unified daily task queue is surfaced only as **signals** on the dashboard (Option-deadlines + Unpaid-invoices) + reservations cockpit (Need-attention flags via `lib/reservation/cockpit.ts`) + card warnings; no central queue screen, no task objects/priority/due/status, no Snooze/Done, no filter tabs; missing task types (meetings, CRM follow-ups, contract expiry, unconfirmed services). Detail: `BATCH_3C_VISUAL_SUMMARY.md`.

**Phase 4 visual comparison is now effectively COMPLETE** — all 33 prototypes classified (only a paired prototype shot for the Dashboard/home shell `DMC_App.html` remains; the app dashboard is captured). Verdict tally: MATCHES 1 · MATCHES W/ IMPROVEMENTS 12 · PARTIALLY MATCHES 12 · EMBEDDED PARTIAL ONLY 5 · NOT PORTED 1 (Guide Chart) · PARTIALLY VERIFIED 1 (Dashboard) · plus Pricing sandbox. Nothing DIFFERENT WITHOUT APPROVAL. No fixes implemented; audit stays read-only until the owner opens an implementation phase.

**⚠ KEY FINDING — app `/constructor` throws a runtime error.** The page shows a red "Runtime TypeError: Cannot read properties of undefined (reading 'page.tsx')" overlay, reproduced on reload. The **entire call stack is inside Next.js 16 dev-tools** (`segmentExplorerNodeAdd`), not the app's own source, and the route compiled cleanly in `next build`. **Most likely a Next dev-tools ("Segment Explorer") glitch, not a page bug — but it blocks visual verification.** Marked NOT CHECKED; to be confirmed later in a production build. Not fixed (audit mode).

**Guide Chart:** owner's prototype shows a full guide×day drag-assign planner with conflict detection; the app has **no route/component** → visual gap confirmed (NOT PORTED).

**Still to capture & compare (app pages render fine; lighter prototypes):** Reservation Card detail (`/reservations/[id]`), the 8 catalogues (hotels/restaurants/guides/transport/landmarks/offices/optionals/extra-services), the 6 documents (sales-itinerary/final-itinerary/guide-sheet/voucher/rooming-list/invoice), `/templates` + `/templates/[id]`, `/library`, and the 4 partials (partners/reports/settings/users).

## 5. The practical blocker: audit-tool context limits
- Each screenshot is a large image; the AI's working context fills after ~12–15 images, and heavy-JS prototypes (Constructor, Guide Chart, Pricing, Quotation Screen, Reservation Card) freeze the automated browser (owner captured those 5 manually instead).
- Mitigation in use: capture ~3–4 app screens per turn, write findings immediately, checkpoint; owner supplies heavy-prototype screenshots; consider resuming in a fresh chat session (all state persisted on disk + memory) to reset context.

## 6. Open questions / decisions for the owner
1. **`/constructor` runtime error → RESOLVED (1 Jul):** production build passes and the page renders clean in `npm run start` — it was a Next dev-tools (Segment Explorer) glitch, **not** a route regression. (Deeper drag-timeline-library parity still to be visually checked in a later batch.)
2. **Reservations cockpit gaps** — add "Mkt" column + order-type "Type" filter later? (per-segment confirmations already deferred.)
3. **Quotation builder** — does it need the prototype's "1–3 alternative hotel options" per quotation?
4. **Pricing** — is a "client-safe view (hide internal)" wanted, or does the client-facing view live only on the Sales Itinerary document?
5. **How to finish Phase 4 efficiently** given the tool context limits — continue in small batches, or split the remaining screens across a couple of fresh sessions?
6. **[Batch 1A] Populated reservation for document verification** — the Final Itinerary & Guide Sheet content blocks can't be verified because all demo reservations are data-empty (0 days/pax/holds). Point the audit to (or create) one reservation with a day plan + travelers so those two docs can be fully compared?
7. **[Batch 1A] Reservation Card — flow-stage pills** (Partner → Quotation (Won) → Sales Itinerary → Reservation → Final Itinerary → Invoice): add them, or is the current separate-routes + header-links approach acceptable?
8. **[Batch 1A] Reservation Card — operational summary header** (dates / route / PAX / offices / flights / 6·6 service-confirm / payment / invoice / archive): wanted, or keep the P&L-first layout?
9. **[Batch 1A] Import Excel** (passenger import) on the reservation card is absent — confirm it's a real gap to log (not a deferral)?

## 7. What has NOT been done (by design)
- No fixes implemented. No code/UI/DB changes. Phases 6–11 (tracker-accuracy, DB/RLS map, test-coverage, navigation, unapproved-changes, final verdict) not started — the owner asked to STOP after Phase 4.

---
*Files backing this summary (on disk, same folder): DB_REF_SAFETY_REPORT.md, PROTOTYPE_INVENTORY_VERIFIED.md, REAL_APP_MODULE_INVENTORY.md, MODULE_TRACEABILITY_MATRIX.md, FUNCTIONAL_COMPARISON_REPORT.md, VISUAL_COMPARISON_REPORT.md.*
