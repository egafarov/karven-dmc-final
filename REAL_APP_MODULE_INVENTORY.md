# REAL_APP_MODULE_INVENTORY — Phase 2

**Audit:** Prototype-to-Production Verification (READ-ONLY)
**Generated:** 1 July 2026
**Evidence basis:** filesystem inspection of `karven-app/src` via the mounted repo (routes = `app/**/page.tsx`; server actions = `app/**/*ctions.ts`; business logic = `src/lib/**`; tests = `src/lib/**/*.test.ts`; components = `src/components`), dashboard nav from `app/dashboard/page.tsx`, and the applied-migration ledger (Supabase `list_migrations`, 52 on prod). App screenshots are **pending owner login** (app redirects to `/login`); this inventory is code-evidence based.

---

## 1. Routes that exist (32 `page.tsx`), verified

**Top-level screens (reachable):**
`/` (root), `/login`, `/dashboard`, `/quote`, `/quote/multi`, `/quotations`, `/templates`, `/library`, `/constructor`, `/reservations`, `/partners`, `/hotels`, `/landmarks`, `/restaurants`, `/guides`, `/transport`, `/optionals`, `/extra-services`, `/reports`, `/settings`, `/offices`, `/users`, `/pricing`.

**Detail / dynamic routes:**
`/partners/[id]`, `/templates/[id]`, `/reservations/[id]`, `/invoices/[id]`.

**Document-generation routes (5):**
`/quotations/[id]/sales-itinerary`, `/reservations/[id]/final-itinerary`, `/reservations/[id]/guide-sheet`, `/reservations/[id]/rooming-list`, `/reservations/[id]/voucher`.
(Invoice document = `/invoices/[id]` print view.)

## 2. Dashboard navigation (19 cards), verified from `app/dashboard/page.tsx`

`/quote, /quotations, /templates, /library, /constructor, /reservations, /partners, /hotels, /landmarks, /restaurants, /guides, /transport, /optionals, /extra-services, /reports, /settings, /offices, /users, /pricing`.

**Reachable but NOT on the dashboard (contextual/among lists):** `/quote/multi`, all `[id]` detail pages, and the 5 document routes (opened from reservation/quotation screens). **Orphan check** → none of these are orphans; each is linked from a parent screen (verified links exist in the parent `page.tsx`/client files). `/pricing` is a "raw pricing sandbox" card.

## 3. Server-action files (26), verified

`constructor/actions`, `extra-services/actions`, `guides/actions`, `hotels/hotelActions`, `invoices/actions`, `landmarks/actions`, `login/actions`, `offices/actions`, `optionals/actions`, `partners/actions`, `quote/actions`, `restaurants/actions`, `settings/actions`, `settings/blackoutActions`, `settings/brandActions`, `transport/actions`, `users/actions`, and reservation-scoped: `costActions`, `dayActions`, `guideCashActions`, `holdActions`, `noteActions`, `optionalActions`, `paymentActions`, `segmentActions`, `travelerActions`.

## 4. Business-logic libraries (`src/lib`), verified — 39 test files total

- **pricing/** engine (v4 rules), **rates/** resolver, **quote/** (build, snapshot, status, pipeline, program), **library/** (tours)
- **reservation/** — cockpit, costsheet, guidecash, guidesheet, holds, museumcheck, option, optionals, phase, pl, rooming, segments
- **finance/** visibility, **partner/**, **payment/**, **invoice/**, **settings/**, catalogues (**hotel, landmark, restaurant, guide, transport, optional**), **blackout**, **money**, **validate**, **users**, **supabase/** (client/actionContext)

## 5. Components
`PrintButton.tsx`, `WordExportButton.tsx` (HTML→.doc export), `ui.ts` (shared input styles).

## 6. Database (migration ledger evidence — prod 52 records through `reservation_note`/0051)
Module-bearing tables created by migrations include: supplier, hotel_rate, stop_sale, allotment (0006); quotation, reservation (0009); partner, partner_contact (0010); invoice (0013); payment (0014); reservation_cost (0015); traveler (0018); tenant_settings (0019); reservation_commission (0021); itinerary_day (0022); program_template (0023); reservation_hold (0026); brands (0027); optional_tour (0028); blackout (0029); cost_sheet (0030); guide_cash (0031); reservation_segment (0031); audit_log (0036); landmark (0041); restaurant (0042); guide (0043); vehicle/transport (0044); office cols (0046); optional_catalog/extra_service (0047); itinerary_plan (0048); program_template_version (0049); reservation_note (0051).

## 7. Cross-cutting modules WITHOUT a dedicated route (key structural findings)

Verified absent as standalone routes (`app/<name>` does not exist): **`/blackout`, `/activity`, `/finance`, `/work-queue`, `/guide-chart`, `/cost-sheet`.** Where their functionality currently lives:

| Prototype module | Standalone route? | Where it lives in the app today | Preliminary status (confirmed in Phase 3) |
|---|---|---|---|
| Blackout Calendar (P03) | ❌ none | `lib/blackout.ts` + `settings/blackoutActions.ts` + auto-warnings rendered in sales-itinerary, final-itinerary, reservation, and management in `/settings` | PARTIAL — no standalone interactive date-range checker screen |
| Activity Log (P01) | ❌ none | `audit_log` table (0036) + per-reservation "Activity" tab (`NotesActivity`, reservation card) | PARTIAL — per-record only; **no system-wide Activity Log screen** |
| Finance (P07) | ❌ none | reservation card "Finance / P&L" section + `/reports` + `lib/finance/visibility.ts`, `lib/reservation/pl.ts`, `segments.ts` | PARTIAL — no consolidated co-work Finance dashboard screen |
| Cost Sheet (P04) | ❌ none | `lib/reservation/costsheet.ts` + reservation card reconciliation UI | PARTIAL — no standalone Cost Sheet screen |
| Guide Chart (P08) | ❌ none | not present (no lib, no route) | **NOT PORTED** |
| Work Queue (P33) | ❌ none | not present (no lib, no route); some signals exist on dashboard/cockpit | **NOT PORTED** |

> These six align with the owner-approved porting backlog's still-open items (#20 Guide Chart, #21 Work Queue, #22 Blackout, #23 Finance, #29 Activity Log; Cost Sheet core exists in the card). Phase 3 assigns final porting status with per-module evidence.

## 8. Not yet verified in this phase (requires owner login)
Live-app **screenshots** and click-through of each screen (Phases 4 & 9) — the running app on `:3000` redirects to `/login` and I cannot enter the password by policy. Once signed in, app screenshots will be attached to `prototype_audit/screenshots/app/` and the visual comparison completed.
