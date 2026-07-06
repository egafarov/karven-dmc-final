# MODULE_TRACEABILITY_MATRIX — Phase 3

**Audit:** Prototype-to-Production Verification (READ-ONLY)
**Generated:** 1 July 2026
**Evidence basis:** Phase 1 (`PROTOTYPE_INVENTORY_VERIFIED.md`) + Phase 2 (`REAL_APP_MODULE_INVENTORY.md`), i.e. prototype source, app routes, server actions, lib modules, tests, and the migration ledger.

> **Important honesty caveat (per audit rules):** "FULLY PORTED" strictly requires opening the real app page and comparing it visually. The live app requires login, which is not yet available, so **Visual Match = NOT CHECKED for every app page except `/login`** (the one page I could load). The **Porting Status** column below is therefore *code-evidence provisional* — backed by routes + server actions + lib + tests — and will be finalised after Phase 4 (visual) once the owner logs in. Functional assessment (Phase 5) is code-based.

Porting status legend: **FP** FULLY PORTED · **FP+** FULLY PORTED WITH APPROVED IMPROVEMENTS · **PP** PARTIALLY PORTED · **NP** NOT PORTED · **DEF** DEFERRED BY OWNER · **?** UNKNOWN.

| # | Prototype | App route(s) | Main component(s) / lib | DB tables (migration) | Tests | Porting | Visual | Functional | Notes |
|---|---|---|---|---|---|---|---|---|---|
| P01 | Activity_Log | *(none)* | `audit_log` table; `NotesActivity` (per-reservation tab) | audit_log (0036) | — | **PP** | NOT CHECKED | per-record only | **No system-wide Activity Log screen.** Backlog #29 open. |
| P02 | App (Home) | `/dashboard`, `/` | `dashboard/page.tsx` (KPIs + nav) | quotation, reservation, invoice, payment | — | **FP+** | NOT CHECKED | code-verified | Dashboard adds live KPIs/attention beyond prototype home. |
| P03 | Blackout_Calendar | *(none)*; in `/settings` | `lib/blackout.ts`(+test); `settings/blackoutActions.ts`; warnings in docs | blackout (0029) | blackout.test | **PP** | NOT CHECKED | partial | Management + doc auto-warnings exist; **standalone interactive date-range checker screen missing.** Backlog #22. |
| P04 | Cost_Sheet | *(none)*; in reservation card | `lib/reservation/costsheet.ts`(+test) | cost_sheet (0030), reservation_cost | costsheet.test | **PP** | NOT CHECKED | partial | Reconciliation UI in card; **no standalone Cost Sheet screen.** |
| P05 | Extra_Services | `/extra-services` | `extra-services/actions.ts` | extra_service (0047) | — | **FP** | NOT CHECKED | code-verified | Catalogue present. |
| P06 | Final_Itinerary | `/reservations/[id]/final-itinerary` | `lib/reservation/museumcheck.ts`(+test) | itinerary_day, landmark | museumcheck.test | **FP+** | PARTIALLY MATCHES (data) | verified w/ fixture | Adds museum open-day check, DRAFT/[TBC], Word. Verify PDF/Word buttons in Phase 4. |
| P07 | Finance | *(none)*; card + `/reports` | `lib/finance/visibility.ts`, `lib/reservation/pl.ts`, `segments.ts` | payment, reservation_segment, reservation_commission | pl.test, segments.test, visibility.test | **PP** | NOT CHECKED | partial | **No consolidated co-work Finance dashboard screen.** Backlog #23. |
| P08 | Guide_Chart | *(none)* | *(none — no lib, no route)* | — | — | **NP** | NOT CHECKED | missing | **Not built.** Backlog #20. |
| P09 | Guide_Operation_Sheet | `/reservations/[id]/guide-sheet` | `lib/reservation/guidesheet.ts`(+test) | itinerary_day, restaurant, guide_cash, reservation_note | guidesheet.test | **FP+** | PARTIALLY MATCHES (data) | verified w/ fixture | Adds day programme, call-ahead, cash advances, notes, Word. Per-guide selector deferred. |
| P10 | Guides_Module | `/guides` | `guides/actions.ts` | guide, guide_rate (0043) | — | **FP** | NOT CHECKED | code-verified | |
| P11 | Hotels_Module | `/hotels` | `hotels/hotelActions.ts`; `lib/rates/`,`lib/hotel/` | supplier, hotel_rate, stop_sale (0006/0045) | rates + hotel tests | **FP** | NOT CHECKED | code-verified | Full CRUD + rate resolver tab. |
| P12 | Invoice | `/invoices/[id]` | `invoices/actions.ts`; `lib/invoice/` | invoice (0013), payment | invoice tests | **FP** | NOT CHECKED | code-verified | **Verify Word/Excel export buttons** (prototype has PDF+Word+Excel). |
| P13 | Itinerary_Constructor | `/constructor` | `constructor/actions.ts`; `lib/constructor/conflicts.ts`(+test) | itinerary_plan, itinerary_plan_item (0048) | conflicts.test | **FP** | RENDERS IN PROD | prod build OK | Drag-timeline planner. Dev-mode runtime error = Next dev-tools glitch (renders clean in `next start`); deeper drag-timeline parity still pending. |
| P14 | Landmarks_Module | `/landmarks` | `landmarks/actions.ts`; `lib/landmark/days.ts`(+test) | landmark, landmark_combo (0041) | days.test | **FP** | NOT CHECKED | code-verified | |
| P15 | Login | `/login` | `login/actions.ts` | auth.users | — | **FP** | **MATCHES** ✅ | verified | **Only app page visually loaded** — Karven login confirmed (screenshot `app/login` captured). |
| P16 | Offices | `/offices` | `offices/actions.ts` | office (0002/0046) | — | **FP** | NOT CHECKED | code-verified | Admin-only. |
| P17 | Optionals_Catalog | `/optionals` | `optionals/actions.ts`; `lib/optional/` | optional_catalog (0047), optional_tour | optional tests | **FP** | NOT CHECKED | code-verified | |
| P18 | Partners_CRM | `/partners`, `/partners/[id]` | `partners/actions.ts`; `lib/partner/` | partner, partner_contact (0010) | partner tests | **PP** | NOT CHECKED | partial | Directory + terms + history present; **follow-ups/meetings/activity-log/commission-matrix pending.** Backlog #26. |
| P19 | Pricing_Engine_v4 | `/pricing` | `lib/pricing/` (engine) | — (pure) | pricing tests | **FP** | NOT CHECKED | code-verified | Raw engine sandbox. |
| P20 | Program_Templates | `/templates`, `/templates/[id]` | `quote/actions.ts` (template fns) | program_template (0023), program_template_version (0049) | — | **FP+** | NOT CHECKED | code-verified | Adds version history + recalc. |
| P21 | Quotation_Pipeline | `/quotations` | `lib/quote/pipeline.ts`(+test) | quotation | pipeline.test | **FP+** | NOT CHECKED | code-verified | List reworked into pipeline (KPIs, win-rate, overdue). |
| P22 | Quotation_Screen | `/quote`, `/quote/multi` | `quote/actions.ts`; `lib/quote/build`, `program`(+tests) | quotation | build/program/status tests | **FP+** | NOT CHECKED | code-verified | Catalogue-driven + day-by-day programme. |
| P23 | Reports | `/reports` | `reports/page.tsx`; `lib/reservation/pl.ts` | (aggregations) | pl.test | **PP** | NOT CHECKED | partial | P&L/AR/AP by date + office filter present; **full ~12-report catalogue + all CSV pending.** Backlog #25. |
| P24 | Reservation_Card | `/reservations/[id]` | `ReservationDetailClient` + `NotesActivity`; many `lib/reservation/*` | reservation + 10 related tables | many reservation tests | **FP+** | PARTIALLY MATCHES (data) | verified w/ fixture | Adds Notes+Audit tab (#15). Verify all prototype tabs present in Phase 4. |
| P25 | Reservations | `/reservations` | `lib/reservation/cockpit.ts`(+test) | reservation, invoice, payment | cockpit.test | **FP+** | NOT CHECKED | code-verified | Cockpit KPIs/attention/payment/docs. **Segment confirm-dots deferred** (supplier confirmations = future). |
| P26 | Restaurants_Module | `/restaurants` | `restaurants/actions.ts`; `lib/restaurant/` | restaurant, restaurant_contact, restaurant_menu (0042) | restaurant tests | **FP** | NOT CHECKED | code-verified | |
| P27 | Rooming_List | `/reservations/[id]/rooming-list` | `lib/reservation/rooming.ts`(+test) | traveler | rooming.test | **FP+** | NOT CHECKED | code-verified | Adds passport column + Word. **Verify Excel export** (prototype has Excel). |
| P28 | Settings | `/settings` | `settings/actions`, `brandActions`, `blackoutActions`; `lib/settings/` | tenant_settings (0019), brand (0027), blackout | settings tests | **PP** | NOT CHECKED | partial | Brands + blackout present; **FX editor / numbering schemes / default markup ladder pending.** Backlog #27. |
| P29 | Tour_Library | `/library` | `lib/library/tours.ts`(+test) | quotation, program_template, partner | tours.test | **FP** | NOT CHECKED | code-verified | Aggregation + multi-filter + send history. |
| P30 | Transport_Module | `/transport` | `transport/actions.ts`; `lib/transport/` | vehicle_type, transport_company, transport_route (0044) | transport tests | **FP** | NOT CHECKED | code-verified | |
| P31 | Users | `/users` | `users/actions.ts`; `lib/users/` | profile, auth.users | users tests | **PP** | NOT CHECKED | partial | Account/role creation present; **multi-office membership + permission-matrix display pending.** Backlog #28. |
| P32 | Voucher | `/reservations/[id]/voucher` | `voucher/page.tsx` | reservation snapshot | — | **FP+** | NOT CHECKED | code-verified | Adds stamp/signature + Word. |
| P33 | Work_Queue | *(none)* | *(none)* | — | — | **NP** | NOT CHECKED | missing | **Not built.** Backlog #21. |

---

## Provisional tally (code-evidence; visual pending)

- **NOT PORTED (NP): 2** → Guide Chart (P08), Work Queue (P33).
- **PARTIALLY PORTED (PP): 8** → Activity Log (P01), Blackout (P03), Cost Sheet (P04), Finance (P07), Partners CRM (P18), Reports (P23), Settings (P28), Users (P31).
- **FULLY PORTED / FP+ (code-verified, visual pending): 23** → the remainder.
- **Visually confirmed: 1** → Login (P15).

## Cross-checks flagged for later phases
- **PDF/Word/Excel export parity:** prototypes advertise export buttons on Invoice (PDF+Word+Excel), Rooming (PDF+Word+Excel), Final Itin/Guide Sheet/Voucher (PDF+Word). App has `WordExportButton` + `PrintButton` (PDF via print). **Excel export on Invoice & Rooming needs verification** in Phase 5.
- **Modules in code but not on dashboard nav:** none are orphaned, but Blackout/Cost Sheet/Finance/Activity Log have **no dashboard entry point** because they live inside other screens — relevant for Phase 9 navigation audit.
- **No prototype exists without a mapping**, and **no app route exists without a prototype origin** (checked against the 33). `/quote/multi` is an app-only extension of the Quotation screen (multi-country) — an approved improvement, not a missing prototype.

---

## FINAL VISUAL STATUS — all 33 prototypes (Phase 4 complete · 1 July 2026)

Every prototype now has a paired-screenshot visual verdict (evidence: `prototype_audit/screenshots/{prototypes,app}/` + the per-batch summaries). No prototype is left UNKNOWN.

| # | Prototype | Batch | Final visual status | Evidence (app / prototype) |
|---|---|---|---|---|
| P01 | Activity_Log | 3B | **EMBEDDED PARTIAL ONLY** | reservation-card "Activity log" tab / `DMC_Activity_Log.png` |
| P02 | App (Dashboard/home) | wrap-up | **MATCHES WITH APPROVED IMPROVEMENTS** | `dashboard_AUDIT.png` / `DMC_App.png` |
| P03 | Blackout_Calendar | 3B | **EMBEDDED PARTIAL ONLY** | `settings_blackout.png` + `final_itinerary_blackout.png` / `DMC_Blackout_Calendar.png` |
| P04 | Cost_Sheet | 3B | **EMBEDDED PARTIAL ONLY** | `reservation_card_AUDIT.png` (reconciliation) / `DMC_Cost_Sheet.png` |
| P05 | Extra_Services | 2C | **MATCHES WITH APPROVED IMPROVEMENTS** | `extra_services_AUDIT.png` / `DMC_Extra_Services.png` |
| P06 | Final_Itinerary | 1A/recheck | **PARTIALLY MATCHES** | `final_itinerary_AUDIT.png` / `DMC_Final_Itinerary.png` |
| P07 | Finance | 3B | **EMBEDDED PARTIAL ONLY** | reservation card + invoice + `reports_AUDIT.png` / `DMC_Finance.png` |
| P08 | Guide_Chart | 3C | **NOT PORTED** | *(no app route; guides catalogue only)* / `DMC_Guide_Chart.png` |
| P09 | Guide_Operation_Sheet | 1A/recheck | **PARTIALLY MATCHES** | `guide_sheet_AUDIT.png` / `DMC_Guide_Operation_Sheet.png` |
| P10 | Guides_Module | 2B | **MATCHES WITH APPROVED IMPROVEMENTS** | `guides_AUDIT.png` / `DMC_Guides_Module.png` |
| P11 | Hotels_Module | 2B | **MATCHES WITH APPROVED IMPROVEMENTS** | `hotels_AUDIT.png` / `DMC_Hotels_Module.png` |
| P12 | Invoice | 1B | **PARTIALLY MATCHES** | `invoice_AUDIT.png` / `DMC_Invoice.png` |
| P13 | Itinerary_Constructor | 2A | **PARTIALLY MATCHES** (production-only render) | `constructor_builder_AUDIT.png` / `DMC_Itinerary_Constructor.png` |
| P14 | Landmarks_Module | 2C | **MATCHES WITH APPROVED IMPROVEMENTS** | `landmarks_AUDIT.png` / `DMC_Landmarks_Module.png` |
| P15 | Login | early | **MATCHES** | app `/login` (Karven brand) / `DMC_Login.html` |
| P16 | Offices | 2C | **MATCHES WITH APPROVED IMPROVEMENTS** | `offices_AUDIT.png` / `DMC_Offices.png` |
| P17 | Optionals_Catalog | 2C | **MATCHES WITH APPROVED IMPROVEMENTS** | `optionals_AUDIT.png` / `DMC_Optionals_Catalog.png` |
| P18 | Partners_CRM | 3A | **PARTIALLY MATCHES** | `partner_detail_AUDIT.png` + `partners_list_AUDIT.png` / `DMC_Partners_CRM.png` |
| P19 | Pricing_Engine_v4 | early | **MATCHES WITH APPROVED IMPROVEMENTS** | app `/pricing` / `DMC_Pricing_Engine_v4.png` |
| P20 | Program_Templates | 2A | **MATCHES WITH APPROVED IMPROVEMENTS** | `templates_list/detail_AUDIT.png` / `DMC_Program_Templates.png` |
| P21 | Quotation_Pipeline | early | **MATCHES WITH APPROVED IMPROVEMENTS** | app `/quotations` / `DMC_Quotation_Pipeline.png` |
| P22 | Quotation_Screen | 2A | **PARTIALLY MATCHES** | `quote_AUDIT.png` / `DMC_Quotation_Screen.png` |
| P23 | Reports | 3A | **PARTIALLY MATCHES** | `reports_AUDIT.png` / `DMC_Reports.png` |
| P24 | Reservation_Card | 1A/recheck | **PARTIALLY MATCHES** | `reservation_card_AUDIT.png` / `DMC_Reservation_Card.png` |
| P25 | Reservations | early | **MATCHES WITH APPROVED IMPROVEMENTS** (Mkt/Type-filter gaps logged) | `reservations_cockpit_AUDIT.png` / `DMC_Reservations.png` |
| P26 | Restaurants_Module | 2B | **MATCHES WITH APPROVED IMPROVEMENTS** | `restaurants_AUDIT.png` / `DMC_Restaurants_Module.png` |
| P27 | Rooming_List | 1B | **PARTIALLY MATCHES** | `rooming_list_AUDIT.png` / `DMC_Rooming_List.png` |
| P28 | Settings | 3A | **PARTIALLY MATCHES** | `settings_AUDIT.png` / `DMC_Settings.png` |
| P29 | Tour_Library | 2A | **MATCHES WITH APPROVED IMPROVEMENTS** | `library_AUDIT.png` / `DMC_Tour_Library.png` |
| P30 | Transport_Module | 2B | **MATCHES WITH APPROVED IMPROVEMENTS** | `transport_AUDIT.png` / `DMC_Transport_Module.png` |
| P31 | Users | 3A | **PARTIALLY MATCHES** (staging service-role key unset) | `users_AUDIT.png` / `DMC_Users.png` |
| P32 | Voucher | 1B | **PARTIALLY MATCHES** | `voucher_AUDIT.png` / `DMC_Voucher.png` |
| P33 | Work_Queue | 3C | **EMBEDDED PARTIAL ONLY** | `dashboard_AUDIT.png` + `reservations_cockpit_AUDIT.png` / `DMC_Work_Queue.png` |

**Final tally (33):** MATCHES 1 · MATCHES WITH APPROVED IMPROVEMENTS 14 · PARTIALLY MATCHES 12 · EMBEDDED PARTIAL ONLY 5 · EMBEDDED MINIMAL ONLY 0 · NOT PORTED 1 · NOT CHECKED 0 · NOT APPLICABLE 0 · DIFFERENT WITHOUT APPROVAL 0.
(Guide Chart's minimal footprint — guides catalogue + guide-name text — is noted under its NOT PORTED row rather than counted as EMBEDDED MINIMAL, because the planner itself is entirely absent.)
