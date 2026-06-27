# PROJECT_AUDIT.md
**Project:** Karven — Incoming DMC / Travel-Agency Operations Automation (tenant: MICE&Travel / "INTER SG" LLC)
**Audit date:** 27 Jun 2026 · **Phase:** Alpha Stabilization — PHASE 0/1 (read-only, no code changed)
**Auditor note:** This audit reflects the ACTUAL current files, cross-checked against `DMC_MASTER_REQUIREMENTS.md` and a prior 5-agent deep audit. Where I am unsure, it is written as a QUESTION, not assumed.

---

## 0. EXECUTIVE REALITY CHECK (read this first)
The current project is a **set of ~36 standalone, self-contained HTML prototypes** (each file = inline CSS + vanilla JS + in-memory demo data). It is an **extremely complete, clickable design/spec prototype** of the whole DMC system — NOT yet a deployable production application.

**What this means concretely:**
- **No backend, no database, no persistence.** Every screen holds its own hard-coded JS demo arrays. *All data resets on page refresh.* Nothing is saved.
- **No real authentication.** `DMC_Login.html` accepts any non-empty password; roles are chosen from a "View as" dropdown on each page (self-selected, not enforced).
- **No package manager, build step, framework, tests, env files, or API.** Files are opened directly in a browser (or via the `DMC_App.html` iframe shell).
- Therefore the PHASES that assume a real stack (DB migrations, build, server deploy) **cannot be executed against the current artifact as-is** — they describe the *production rebuild*, which has not started.

**Decision the owner must make (see Questions §13):** Do we (A) package these prototypes as a **clickable Alpha DEMO** for stakeholder evaluation (fast, no real data), or (B) begin the **production rebuild** (real framework + database + auth) using these prototypes as the approved UI/UX + business spec? The two paths have very different PROJECT plans. My strong recommendation: **B**, because the system is meant for real money/operations — but the prototypes are the right foundation to build from and should be preserved verbatim as the spec.

---

## 1. CURRENT FOLDER STRUCTURE
Single flat folder: `C:\DMC SOFT\DMC SOFTWARE\`. No subfolders except `AZE MONO EXAMPLE` (reference) and asset/reference files.

**Application prototypes (HTML, 39 files):**
- Shell/entry: `DMC_Login.html`, `DMC_App.html` (sidebar + iframe shell).
- Sales: `DMC_Quotation_Screen.html`, `DMC_Quotation_Pipeline.html`, `DMC_Tour_Library.html`, `DMC_Program_Templates.html`, `DMC_Pricing_Engine_v4.html` (+ superseded v2, v3).
- Operations: `DMC_Reservations.html`, `DMC_Reservation_Card.html`, `DMC_Guide_Chart.html`, `DMC_Itinerary_Constructor.html`, `DMC_Work_Queue.html`.
- Documents: `DMC_Invoice.html`, `DMC_Voucher.html`, `DMC_Final_Itinerary.html`, `DMC_Rooming_List.html`, `DMC_Guide_Operation_Sheet.html`, `DMC_Cost_Sheet.html`.
- Suppliers: `DMC_Hotels_Module.html`, `DMC_Restaurants_Module.html`, `DMC_Guides_Module.html`, `DMC_Transport_Module.html`, `DMC_Landmarks_Module.html`, `DMC_Extra_Services.html`.
- Finance & CRM: `DMC_Finance.html`, `DMC_Partners_CRM.html`.
- Catalog: `DMC_Optionals_Catalog.html`, `DMC_Blackout_Calendar.html`, `DMC_Offices.html`.
- Insights/Admin: `DMC_Reports.html`, `DMC_Users.html`, `DMC_Settings.html`, `DMC_Activity_Log.html`.
- Superseded/orphans (NOT linked from the shell): `DMC_Pricing_Engine_v2.html`, `DMC_Pricing_Engine_v3.html`, `Sales_Itinerary.html`, `DMC_Software_Prototype_v1.html`, `dmc_dashboard_final_compact.html`, `OLD dmc_dashboard_final_compact.html` (byte-identical duplicate).

**Specs / docs (Markdown):** `DMC_MASTER_REQUIREMENTS.md` (2577 lines, original), `DMC_SOFTWARE_SPEC_v1_Discovery.md`, `PROJECT_ROADMAP.md` (living tracker), `CALCULATOR_INSIGHTS.md`, `MCP_AND_INTEGRATIONS.md`, `REVIEW_AGENTS.md`.

**Reference business inputs (do not deploy):** real calculators (`CALCULATOR_v7.xlsx`, `NEW Calculator UPD April 2026.xlsx`, partner calcs QUOTATION_1/KOTASYON/Tuareg/EU13BKN), example documents (`Invoice 32.pdf`, `MT_Final_Itinerary_WG3C.docx`, `MT_Sales_Itinerary…docx`, `Sales_Itinerary*.docx`), brand assets (`logo_micetravel_*`, `karvenlogo.PNG`, `karven_transparent.png`, `stamp_intersg.png`, signatures), brief (`DMC soft brief.docx`, `dmc_proje_ozeti.pdf`).

## 2. DETECTED TECH STACK
- **Frontend:** hand-written HTML5 + inline CSS + vanilla JavaScript (ES6). No framework (no React/Vue), no bundler.
- **Branding/logo:** Karven logo embedded as base64 in login + shell; transparent PNG produced via PowerShell (no Python on host).
- **Backend / API:** NONE.
- **Database:** NONE (in-memory JS arrays per page).
- **Package manager / build / CI:** NONE (no package.json, lockfile, tsconfig, Docker, env).
- **Auth:** client-side mock only.
- **Doc export:** client-side — print-to-PDF (`@media print`), plus Word (.doc) and Excel (.xls) via DOM→HTML Blob (`exportWord/exportExcel`).
- **Version control:** NONE (no Git). **← deployment/safety blocker, see §11.**

## 3. MODULES / PAGES (functional status)
All ~30 functional screens are BUILT as interactive prototypes (verified syntactically + with DOM-stub logic tests during development). Highlights: Pricing Engine v4 (universal service-line, Single+Suppl+ExtraBed, FOC/TL, TRPL=DBL+EXB, children, markup ladder, warnings); Reservations cockpit (status, attention, countdown, payment badges, office row-scoping, market column, order-type); Reservation Card (services, pax/rooming, optionals, P/L now on co-work model, group-option-holds + release deadline, per-reservation activity log); Finance (co-work consolidation that reconciles, inter-office settlement, penalty asymmetry + free-rooms, FX); Cost Sheet (Expected vs Actual, reason codes, cash float, FX dual-rate, sell currency USD/EUR); Partners CRM v2 (profile/commercial/analytics/governance + contacts with office binding, employer history, enrichment, activity log); the 5 MVP documents + Cost Sheet; Suppliers (Hotels/Restaurants/Guides/Transport/Landmarks/Extra Services); Optionals, Blackouts, Offices; Reports (incl. variance + order-type + Entity toggle); Users, Settings (Brands/Templates), Activity Log; Work Queue; App shell.

## 4. API ROUTES / BACKEND FUNCTIONS
**None.** No server, no endpoints. All "actions" (save, send, confirm, pay) are prototype stubs (`alert()` or in-memory mutation). Production must define the full API surface.

## 5. DATA MODELS / SCHEMAS
**No database.** Conceptual entities exist only as ad-hoc JS object shapes, re-declared per file and DIVERGENT (a key risk, §8). The master requirements §28 lists the intended entities (Partner, Contact, Quotation, QuotationVersion, Reservation, Segment, ServiceLine, Supplier×types, Rate, Payment, Penalty, Commission, Office, User, Brand, Document, Snapshot…). A single canonical schema does NOT yet exist — it must be authored for production.

## 6. STATE MANAGEMENT
Per-page only: each prototype owns local JS arrays and re-renders via `innerHTML`. No shared store, no cross-page persistence, no URL/router state (navigation = iframe `src` swap in the shell). On refresh, all edits are lost (prototype behavior).

## 7. KEY LOGIC LOCATIONS (for the future centralization)
- **Pricing/markup/quotation:** `DMC_Pricing_Engine_v4.html` (the real engine; v2/v3 obsolete and v2 still contains the DEPRECATED "−$X triple reduction" — must be retired). `DMC_Quotation_Screen.html` builds the offer; `DMC_Program_Templates.html` recalculation/versioning.
- **Finance/payment/P&L:** `DMC_Finance.html` (co-work consolidation, settlement, penalties, FOC, FX) — the most logic-heavy financial file; `DMC_Cost_Sheet.html` (actuals reconciliation).
- **Statuses/lifecycle:** quotation pipeline in `DMC_Quotation_Pipeline.html`; reservation statuses in `DMC_Reservations.html`/card.
- **Auth/roles:** `DMC_Login.html` (mock) + per-page "View as" dropdowns + CSS body classes (`.noprofit/.nofin`) + `covers()/visible()` row filters.
- **Documents:** the 5 doc pages + shared `exportWord/exportExcel/_styleCss/_exportDoc` injected block.
- **Settings/brands:** `DMC_Settings.html` (brand constructor, FX, numbering, tolerances).

## 8. DUPLICATION / OVERLAP / INCONSISTENCY (from 5-agent audit)
- **Superseded duplicates:** Pricing v2/v3 vs v4; `Sales_Itinerary.html` vs Quotation screen; `DMC_Software_Prototype_v1.html`, `dmc_dashboard_final_compact.html` + its byte-identical `OLD …` copy. → archive (do NOT delete) once confirmed unused.
- **Divergent data across files (CRITICAL for a shared model):** office maps OMIT TR/AM in some files (Finance `OFF`, Invoice `OFFNAME`, CRM `OFFICES` no AM); FX maps use OPPOSITE directions (Finance/Optionals = USD-multiplier; Pricing = units-per-USD) — reciprocals, but merging naively would invert; identifier schemes differ for one group (reservation `WGN030726-3C` vs invoice `WGN-2706-03` vs voucher `WG-LMKIG11N`); a SIA code mismatches Jun/Jul between Reservations and Reports; role vocabulary diverges (`admin/GE/GE_sub/reg` vs `az_m/ge_m`) and none implements the full 5-role×4-office matrix that `DMC_Users.html` declares.
- **No shared CSS** — 34 inline `:root` token blocks that have drifted; brand palette (Karven navy/teal) does not reach the module pages (they use a different primary + teal-green accent).

## 9. HARDCODED VALUES THAT SHOULD BECOME SETTINGS
FX rates (per-file), markup defaults, child policy %, group-threshold (10 rooms), release-reminder lead (4 days), auto-archive (14 days — currently label only), bank tolerance (5%/$50), office/role/country/brand/currency-symbol lists, reservation `NOW`/`TODAY` constants, demo financial figures. Settings page exists for some (FX, numbering, brands, tolerances) but most live as literals in each prototype.

## 10. MOCK / DEMO DATA (MUST NOT reach real testing as truth)
**Everything is demo data.** Representative seeded reservation `WGN030726-3C` (Wingon, AZ+GE+AM), partners (Wingon/Gezi/Asia Pacific/Black Sea/Siam), suppliers, payments, penalties, analytics, activity logs, demo login `admin@micetravel.az / demo`. None is persisted or real. For alpha testing this data is fine to DEMONSTRATE flows, but no figure here is a real business number.

## 11. SECURITY RISKS (prototype → production)
1. **Fake auth** — any password logs anyone in; no session/role binding. (Prototype-only; production needs real auth.)
2. **Private financial data shipped to client & only CSS/JS-hidden** — Finance builds all offices' costs/margins + consolidated P/L into the DOM; Reports holds every office's numbers in JS; Cost Sheet has no gating. In production the SERVER must omit unentitled fields/rows.
3. **Stored-XSS sinks** — unescaped partner/contact/meeting/free-text → `innerHTML` (CRM) and `exportWord/exportExcel` serialize DOM `outerHTML` into Office files. Escape/sanitize at render + before export.
4. **Never-delete partially violated** — `delPartner()` hard-deletes; branch/meeting splice. (Contacts move-employer + reservations soft-cancel are correct.) Production: soft-delete partners with history.
5. **Multi-tenant** — Karven product brand + tenant brand are both hard-coded client-side; no tenant_id / data isolation for the future "license to other agencies" goal.
6. Demo credentials visible on the login page (remove for any external alpha).

## 12. DEPLOYMENT BLOCKERS
1. **No backend/DB/persistence** — cannot operate on real data. (Path B blocker.)
2. **No Git** — no version control / rollback safety. **Fix first.**
3. **No build/env/secrets management.**
4. **No real auth/authorization.**
5. **Cross-file data-model divergence** (must converge to one schema).
6. Obsolete files + demo data to quarantine.
(For Path A "static alpha demo," only #2 + remove demo creds + the UI/UX polish are relevant; the rest are production-rebuild items.)

## 13. OPEN QUESTIONS FOR THE OWNER (answer before PHASE 4/5)
1. **Path A (static alpha demo) or Path B (production rebuild)?** This determines the entire plan.
2. If Path B: preferred stack? My recommendation for this domain: **a single web app** — e.g. React/Next.js (or plain server-rendered) front end + a typed backend (Node/TypeScript or Python) + **PostgreSQL** + role/tenant-aware API. Hosting opinions follow in DEPLOYMENT_PLAN.
3. May I **initialize Git** now and commit the current prototypes as the baseline (non-destructive)? (Strongly recommended regardless of path.)
4. May I **archive** the 6 obsolete files into an `/archive` subfolder (no deletion)?
5. Confirm MVP **non-goals stay deferred** (VAT/tax accounting, email integration, supplier portals, auto-arrange-day, AI name reader) per requirements §4/§31.
6. For alpha testing data: do you want a **realistic but clearly-fake seed dataset** (recommended) so testers can exercise flows without touching real partners?

## 14. RECOMMENDATION (PHASE 0 close)
1. **Initialize Git + commit baseline + create branch `alpha-stabilization`** (I cannot do branch creation until Git exists — awaiting your go-ahead).
2. Keep all prototypes **as the approved spec** (do not rewrite).
3. Proceed to REQUIREMENTS_MATRIX.md (PHASE 2), then decide Path A/B before any code (PHASE 4/5).
