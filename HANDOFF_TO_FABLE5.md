# HANDOFF TO CLAUDE FABLE 5 — Karven DMC Software

**Single source of truth for the new chat.** Created 2 July 2026 at the end of the P0-4 verification session.
**Read this file first, then the files listed in §5. Do not implement anything until the owner approves — see §6 and the opening prompt in §10.**

---

## 1. Project identity

- **Project name:** Karven DMC Software (product brand **KARVEN** / karvensoft.com; tenant brand for documents = **MICE&Travel**, white-label).
- **Purpose:** an **incoming DMC / incoming travel-agency automation program** — *not* a generic/startup CRM. A small internal mini-CRM exists only for B2B partners, contacts, quotation history, follow-ups, brands, templates and payment terms.
- **Main business logic (end-to-end):** Inquiry → Quotation / Sales Itinerary → Follow-up → Confirmed Reservation → Final Itinerary → Operations → Supplier costs & confirmations → Invoice → Client Payments → Supplier Payments → Reservation P&L → Reports → Archive. Supporting modules: reusable **Tour Library** + **custom Itinerary Constructor**, flexible **pricing engine** (pax tiers, FOC/TL, multi-currency, markup methods, versioned snapshots), **Partners mini-CRM**, **Offices** (real + virtual, co-work model), **Roles/visibility**, **Reports**, and operational **documents**.
- **Stack:** Next.js 16.2.9 (App Router, Turbopack), React 19, TypeScript; Supabase (`@supabase/ssr` cookie auth, Postgres + RLS with tenant + office scoping); `@supabase/supabase-js` 2.108.2. App lives in `karven-app/`. 270 unit tests (vitest).

## 2. Current branch and safety state

- **Current branch:** `p0-implementation` (created from the app baseline, not the audit-docs branch).
- **Baseline commit:** `1488af5` (= `alpha-stabilization`).
- **Current git status:** among **tracked** files, **only ` M .gitignore` is modified** (the capture harness was added to it). ~94 **untracked** working-tree files exist (Phase-4 audit reports, prototype HTML, the capture harness) — all **uncommitted**.
- **What changed so far this phase:** nothing in the application. Only `.gitignore` (git-safety) and new **documentation/verification** markdown files + a gitignored capture/diagnostic harness under `prototype_audit/_capture/`.
- **No app code was changed during P0-4.** ✅ (Verified — the only tracked change is `.gitignore`.)
- **Production was not touched.** ✅ No migrations, no schema change, no writes, no MCP calls against production.
- **`.env.local` is git-ignored.** ✅ (`.env*` rule; confirmed via `git check-ignore`.)
- **`prototype_audit/_capture/` is git-ignored.** ✅ (Contains `cookies.json` + diagnostic scripts; confirmed ignored.)
- **Secrets are not committed.** ✅ No key value is in any tracked file, report, or screenshot.

## 3. Supabase environment

- **Staging ref:** `gkdevhytpemrziqxzyeq` — **active for alpha smoke testing**; all dev/test happens here.
- **Production ref:** `urlwatjtibfloefdbizd` — **must not be touched** (no migrations, schema, or writes).
- **Keys (values are NOT recorded anywhere):** staging `.env.local` uses a **matching pair of legacy JWTs** — `NEXT_PUBLIC_SUPABASE_ANON_KEY` = legacy **anon** JWT, `SUPABASE_SERVICE_ROLE_KEY` = legacy **service_role** JWT (server-only, never `NEXT_PUBLIC_`).
- **Key handling rule:** key values must **never** be printed, displayed, screenshotted, committed, or written into any report or document. If a key ever needs changing, the **owner** edits `.env.local` directly; the assistant only verifies value-safely (presence / type / length).
- *If keys are ever standardized on the new model, switch the pair together (anon = `sb_publishable_…` **and** service = `sb_secret_…`) — do not mix models.*

## 4. Completed work

- **Phase 4 visual audit — COMPLETE.** ~33 prototypes compared to the live app; results in the Phase-4 reports (§5).
- **P0 implementation plan — CREATED** (plan only; nothing implemented): `PHASE_4_TO_IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_SAFETY_CHECKLIST.md`, `P0_ACCEPTANCE_CRITERIA.md`.
- **P0-4 Users service-role configuration — VERIFIED ✅ PASS.** Summary:
  - `/users` works (no "service role key not configured" warning).
  - Admin path `admin.auth.admin.listUsers()` **succeeds** (8 auth users; **7** shown in the owner's tenant, the 8th correctly filtered as the other staging tenant).
  - **Team table renders** (columns Email / Name / Role / Office, 7 rows).
  - **Create-user form renders** (Email / Password / Full name / Role / Office + Create).
  - **Role dropdown renders** (admin / master / supervisor / regular / finance).
  - **Office dropdown renders** (AM / AZ / GE).
  - **`npm test` passed** (270 / 39 files). **`npm run build` passed** (TypeScript + all routes).
  - **Screenshot:** `prototype_audit/screenshots/app/users_AUDIT_configured.png` (real `/users`, no secrets).
  - **Production untouched.** Full detail: `P0_4_USERS_CONFIG_VERIFICATION.md`.
  - *Along the way, two staging env-config issues were found and fixed by the owner (wrong service-role value; anon key model-mismatch that blocked login). No app code changed.*
  - *Not exercised: role/office change-persists-after-refresh (would mutate the shared fixture users) — can be run on request.*

## 5. Files the new Fable 5 chat must read first

1. `HANDOFF_TO_FABLE5.md` (this file)
2. `PHASE_4_VISUAL_AUDIT_FINAL_SUMMARY.md`
3. `PHASE_4_OWNER_DECISIONS_NEEDED.md`
4. `PHASE_4_FIX_BACKLOG_DRAFT.md`
5. `PHASE_4_TO_IMPLEMENTATION_PLAN.md`
6. `IMPLEMENTATION_SAFETY_CHECKLIST.md`
7. `P0_ACCEPTANCE_CRITERIA.md`
8. `P0_4_USERS_CONFIG_VERIFICATION.md`

(All at the repo root `C:\DMC SOFT\DMC SOFTWARE\`. Also useful: `CURRENT_STATE_FOR_OWNER.md`.)

## 6. Owner-approved P0 sequence

- **P0-4 Users verification: DONE / ✅ PASS.**
- **Next recommended P0: P0-3 — Reports CSV / Excel export.**
- Then **P0-2 — Reservation Card operational summary header.**
- Then **P0-1 — Quotation 1–3 hotel options / "+ option" / "or similar".**
- **One P0 item per implementation batch.** **Stop after every batch for owner review.** Do not start any P0 coding until the owner explicitly approves leaving READ-ONLY/plan mode for that item.

## 7. P0-3 Reports export — guardrails (for the next batch, once approved)

- **Before implementing, check `karven-app/package.json`** for an existing Excel/XLSX library.
- **Do not add a new dependency without owner approval.**
- **CSV** export can be implemented with **no dependency** (safe default).
- **Excel (.xlsx)** export only if a suitable library is **already present**, or the **owner approves** adding one.
- Export must **respect role visibility**: reuse the same `canSeeProfit(role)` gate used on screen (`src/app/reports/page.tsx` computes `rows`, `byOffice`, totals `T`, `canP`).
- **Hidden profit columns must not be exported** for Regular/Supervisor (no Cost / Op.income / Profit / Margin / AP columns when `canP` is false).
- **Totals in the export must equal the on-screen totals** (serialize the already-computed `rows`/`byOffice`/`T`; compute nothing new).
- Office + Entity + date filters must be reflected in the export.
- **Production not touched. No migrations** unless explicitly approved (P0-3 needs none). Add a unit test (serializer + a `canP=false` gating test); keep `npm test` + `npm run build` green; capture a paired screenshot vs the prototype.

## 8. Business rules that must not be broken

- **A quotation is NOT a reservation.** Every calculation/quote is saved under the related **partner CRM/history**. It becomes a real reservation only when the client confirms.
- **When a quote is converted to a reservation, its status becomes WON.** (Quote statuses: Draft, Sent, Follow-up Needed, Revised, Won, Lost, Expired. Reservation statuses: Option/Waiting Confirmation, Confirmed, In Operation, Completed, Cancelled, Archived.)
- **Sales Itineraries are usually custom but must be reusable** for other partners (reusable **program/tour templates** storing structure, service logic, and a previous-pricing snapshot).
- **Recalculate button** asks for new dates, uses current rates, **creates a new version, and preserves the old version/history**.
- **Pricing engine = improved Excel-calculator logic, NOT a literal Excel clone.** Editable pax ranges/labels; custom pax (e.g. 23+1 FOC); multiple options per pax range; percentage markup / fixed per-person markup / manual selling-price override (warn on conflicting methods); FOC/TL distributed among paying pax; multi-currency supplier costs; versioned snapshots; warn if rates missing/expired.
- **Cost lines are visible to Regular/Supervisor within their office, but P&L / profit is HIDDEN from them.**
- **Reservation P&L is in USD using the frozen FX snapshot** (revenue = invoice-or-quote; cost in USD via snapshot FX).
- **Quotation / Invoice sale currency is USD or EUR.**
- **Payments are VOIDED, never deleted.**
- **Cancelled reservations are never deleted** — they keep all financial history, including **supplier penalties and partner penalties** (the two sides are independent).
- **Completed reservations auto-archive 14 days after the tour end date.**
- **MVP documents:** Sales Itinerary, Final Itinerary, Invoice, Voucher, Rooming List, Guide Operation Sheet. **Voucher exists** (one general voucher per tour in MVP). **Supplier request/confirmation sheet was removed** (future feature). Invoice lines are editable before sending.
- **Sales Itinerary ≠ Final Itinerary** — sales is the commercial quote ("or similar" hotels, includes/excludes, price tables, child policy, validity); final is the confirmed operational document (real hotels, guides, transport, restaurants, flights, emergency contacts).
- **V1 is English only.**
- **No separate MICE concept in this version** — MICE-like/unusual services go through custom/extra services.
- **Offices:** real and virtual offices with a **co-work model**; the lead office invoices the partner; inter-office settlement; costs/margins private per office. **Armenia is a virtual office under Georgia.**
- **Roles are global logic (Admin, Master, Supervisor, Regular, Finance), not separate per office;** office **visibility** rules are separate from roles.
- **Restaurant/shop/other commissions** are operational profit of the specific reservation and appear in both reservation P&L and commission reports.
- **When unclear, ask the owner first — do not invent business rules.**

## 9. Known future / backlog items (not alpha blockers)

- **Guide Chart** — future; not an alpha blocker.
- **Work Queue** central screen — future; embedded attention signals are enough for alpha.
- **Finance dashboard** — future; embedded finance is enough for alpha.
- **Standalone Cost Sheet** — future; embedded cost sheet is enough for alpha.
- **Settings** production gaps (FX table, numbering, default markup, rules) — **P1**.
- **Users permission-matrix / multi-office UI** — **P1**.
- **Google Maps auto-arrange itinerary** — future / **V2**; transport km-per-leg auto-pricing also V2.
- **Server-side PDF generation** — future (documents currently print-to-PDF from the browser).
- Other future features: email integration, AI name-list reader, supplier portals, advanced accounting/VAT/tax, automated supplier confirmations. (Architecture should stay ready for these.)

## 10. Exact opening prompt for the new Claude Fable 5 chat

> Copy everything in the block below into the new chat.

```
You are continuing the Karven DMC Software project. Work in C:\DMC SOFT\DMC SOFTWARE (app in karven-app/).

FIRST, read these files as your source of truth, in order:
1. HANDOFF_TO_FABLE5.md
2. PHASE_4_VISUAL_AUDIT_FINAL_SUMMARY.md
3. PHASE_4_OWNER_DECISIONS_NEEDED.md
4. PHASE_4_FIX_BACKLOG_DRAFT.md
5. PHASE_4_TO_IMPLEMENTATION_PLAN.md
6. IMPLEMENTATION_SAFETY_CHECKLIST.md
7. P0_ACCEPTANCE_CRITERIA.md
8. P0_4_USERS_CONFIG_VERIFICATION.md

Current state to confirm before doing anything:
- Branch: p0-implementation (baseline commit 1488af5). Among tracked files only .gitignore is modified; no app code changed.
- P0-4 (Users staging service-role config) is DONE / PASS: /users works, admin listUsers succeeds, Team table + Create form + role/office dropdowns render, npm test (270) and npm run build both green, production untouched. Evidence: prototype_audit/screenshots/app/users_AUDIT_configured.png and P0_4_USERS_CONFIG_VERIFICATION.md.
- Staging Supabase ref gkdevhytpemrziqxzyeq is active; production ref urlwatjtibfloefdbizd must not be touched.

Your task RIGHT NOW: read the files, confirm the state above, and propose a plan for the next single P0 item — P0-3 (Reports CSV/Excel export) — following P0_ACCEPTANCE_CRITERIA.md and the P0-3 guardrails in HANDOFF_TO_FABLE5.md §7. Then STOP and wait for my explicit approval before writing any code.

HARD RULES (do not break):
1. Do NOT touch production (urlwatjtibfloefdbizd). 2. Do NOT run migrations. 3. Do NOT change database schema. 4. Do NOT implement more than one P0 item per batch; stop after each for my review. 5. Do NOT add any new npm dependency without my approval (CSV needs none; Excel only if a library already exists or I approve one). 6. Do NOT print, display, screenshot, commit, or write any secret/key value or .env.local contents. 7. Do NOT start implementing until I say go — plan first, then stop.
```

---

*End of handoff. Nothing here is an instruction to implement — it is context for the next chat. The assistant that produced this made no app-code, schema, migration, or production changes.*
