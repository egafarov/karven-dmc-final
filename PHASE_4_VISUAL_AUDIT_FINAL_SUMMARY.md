# PHASE 4 — Visual Audit · FINAL SUMMARY

**Karven Prototype-to-Production Verification Audit** · **Date:** 1 July 2026 · **Branch:** `prototype-porting-verification-audit`
**Mode:** READ-ONLY throughout — no source/UI/schema changes, no migrations, nothing applied to production.

---

## A. Audit scope
- **Total prototypes found:** **33** canonical `DMC_*.html` (SHA-256 verified in Phase 1; identical backup copies under `_archive_superseded/` and `_BACKUP_*` excluded).
- **Total visually checked (paired prototype + app screenshots):** **33 / 33 (100%).**
- **Remaining unchecked:** **none.**
- **Screenshot evidence:** `C:\DMC SOFT\DMC SOFTWARE\prototype_audit\screenshots\prototypes\` (33 prototype PNGs) and `…\screenshots\app\` (app-side PNGs). Per-batch detail: `BATCH_1A_…`, `BATCH_1A_RECHECK_…`, `BATCH_1B_…`, `BATCH_2A_…`, `BATCH_2B_…`, `BATCH_2C_…`, `BATCH_3A_…`, `BATCH_3B_…`, `BATCH_3C_VISUAL_SUMMARY.md`, plus `VISUAL_COMPARISON_REPORT.md` and the `MODULE_TRACEABILITY_MATRIX.md` final table.
- **Method:** capture harness `prototype_audit/_capture/` (puppeteer-core driving the already-installed system Chrome, reusing the owner's login; prototypes served read-only on `:8899`). `/constructor` was captured in a production build because a Next dev-tools (Segment Explorer) bug blocks it in dev.
- **Staging-only fixtures created (documented; kept for future checks; nothing on production):**
  - **`AUDIT-VISUAL-001`** reservation (Batch 1A recheck): 4 itinerary days, 8 travelers (2×TWIN/1×DBL/2×SGL), 6 supplier cost lines (1 with variance), 2 hotel holds, 2 commissions, 1 optional, 1 guide-cash, 3 notes (incl. private), 1 invoice + 2 payments; plus a closed-on-scheduled-day audit landmark and a call-ahead contact + menu on Khazar Fish.
  - **Constructor plan** (Batch 2A): 1 `itinerary_plan` + 6 items (deliberate overlap + closed-Sunday item).
  - **Templates/Library** (Batch 2A): `program_template` "Azerbaijan 4N Classic (AUDIT)" v2 + 2 `program_template_version` + 1 `quotation` (sent).
  - **Partner history** (Batch 3A): 2 non-converting quotations on WINGON (lost + sent).
  - **Blackout** (Batch 3B): 1 blackout row overlapping AUDIT-VISUAL-001.

## B. Final status counts (33)
| Status | Count | Modules |
|---|---|---|
| MATCHES | **1** | Login |
| MATCHES WITH APPROVED IMPROVEMENTS | **14** | Dashboard, Pricing Engine, Quotation Pipeline, Reservations cockpit, Program Templates, Tour Library, Hotels, Restaurants, Guides, Transport, Landmarks, Optionals, Extra Services, Offices |
| PARTIALLY MATCHES | **12** | Reservation Card, Final Itinerary, Guide Sheet, Rooming List, Voucher, Invoice, Itinerary Constructor, Quotation Screen, Partners CRM, Reports, Settings, Users |
| EMBEDDED PARTIAL ONLY | **5** | Finance, Cost Sheet, Activity Log, Blackout, Work Queue |
| EMBEDDED MINIMAL ONLY | **0** | — |
| NOT PORTED | **1** | Guide Chart |
| NOT CHECKED | **0** | — |
| NOT APPLICABLE | **0** | — |
| DIFFERENT WITHOUT APPROVAL | **0** | — |

Headline: **27 of 33** modules are visually ported (MATCHES / MATCHES-with-improvements / partially), **5** are embedded-partial, **1** is not ported, and **nothing drifted without approval**. Pricing math and tenant isolation were independently verified in earlier audits.

## C. Modules acceptable for alpha AS-IS
Login; Dashboard/home; Pricing Engine; Quotation Pipeline; Reservations cockpit (with the logged Mkt/Type-filter gaps); Program Templates; Tour Library; Hotels; Restaurants; Guides; Transport; Landmarks; Optionals; Extra Services; Offices. — the catalogue + planning-list layer is solid.

## D. Modules acceptable for alpha but WITH LOGGED GAPS (must stay in backlog)
- **Reservation Card**, **Final Itinerary**, **Guide Sheet**, **Rooming List**, **Voucher**, **Invoice** — usable; each has logged gaps (headers/pills, structured doc sections, Excel export, stamp, etc.).
- **Itinerary Constructor** — works in production; "Use in quotation" missing; dev-render bug logged.
- **Quotation Screen** — engine strong; 1–3 hotel options / Sales-Itinerary button / operational header fields missing.
- **Partners CRM** — base usable; follow-ups/meetings/activity-log/commission-matrix missing.
- **Reports** — P&L/AR/AP usable; report catalogue + CSV/Excel missing.
- **Settings** — brands/blackout usable; FX/numbering/markup/defaults/document-rules missing.
- **Users** — role/office usable; permission matrix + multi-office missing; **staging needs `SUPABASE_SERVICE_ROLE_KEY`** for full verification.
- **Finance / Cost Sheet / Activity Log / Blackout (embedded)** — acceptable embedded for alpha **if the calculations are correct**.

## E. Modules that must NOT be called "fully ported"
Reservation Card · Final Itinerary · Guide Sheet · Rooming List · Voucher · Invoice · Itinerary Constructor · Quotation Screen · Partners CRM · Reports · Settings · Users · Finance · Cost Sheet · Activity Log · Blackout · Work Queue · **Guide Chart (NOT PORTED)**.

## F. High-priority gaps (confirmed with evidence)
1. **Quotation — 1–3 hotel options / "+ option" / "or similar"** (single hotel sequence only). *(P22)*
2. **Quotation — "Generate Sales Itinerary" flow** on the builder. *(P22)*
3. **Quotation — operational header fields:** tour code, order type, in/out airports. *(P22)*
4. **Reservation Card — flow-stage pills** (Partner→Quotation(Won)→Sales→Reservation→Final→Invoice). *(P24)*
5. **Reservation Card — operational summary header** (dates/route/PAX/offices/flights/6·6 service-confirm/payment/invoice/archive). *(P24)*
6. **Passenger Excel import** on the reservation card. *(P24)*
7. **Final Itinerary — structured sections** (confirmed-hotels table, restaurant & menu, transport info, guide info, flights block). *(P06)*
8. **Guide Sheet — guide-only operational blocks** (cash-advance sign-off, other-guide contacts, guide/driver/vehicle header, print-on-sheet private notes). *(P09)*
9. **Reports — report catalogue + CSV/Excel export** (AR/AP ageing, commissions, cost-variance, payment-method, sales-&-conversion, market-stats, room-nights, production ×2, cancellations). *(P23)*
10. **Settings — FX editor / numbering schemes / default markup ladder / child-policy defaults / document rules / per-brand stamp flag.** *(P28)*
11. **Users — permission matrix + multi-office membership** (+ active/inactive). *(P31)*
12. **Finance — consolidated finance dashboard.** *(P07)*
13. **Work Queue — central screen.** *(P33)*
14. **Guide Chart — not ported** (future module). *(P08)*

## G. Alpha-safe deferrals (acceptable beyond alpha)
Guide Chart; full Work Queue central screen; standalone Cost Sheet; global Activity Log UI; standalone Blackout checker/calendar; auto km×rate transport pricing; per-hotel rooming sheets; VAT/ƏDV accounting; Rooming/Invoice Excel export (if Word/PDF suffice short-term); per-guide selector on the Guide Sheet.

## H. Production / staging safety reminders
- **No production migration** may be applied to prod (`urlwatjtibfloefdbizd`) without explicit written owner approval. Production remains **schema-complete but data-empty** and untouched by this audit.
- All fixtures were created on **staging** (`gkdevhytpemrziqxzyeq`) only, via DML inserts — no DDL, no migrations.
- **`prototype_audit/_capture/cookies.json` (and the harness) must NOT be committed.** It is currently **untracked and uncommitted** but **not in `.gitignore`** — add it to `.gitignore` or delete it before any `git add`.
- **`SUPABASE_SERVICE_ROLE_KEY` must stay server-only** — never `NEXT_PUBLIC`, never in reports/screenshots.

## I. Recommended next step
**Recommendation: do NOT jump to Phase 6–11 yet, and do NOT start coding fixes yet.** First, hold a short **owner decision + fix-planning round** using the two companion files:
1. `PHASE_4_OWNER_DECISIONS_NEEDED.md` — decide which gaps are true alpha blockers vs backlog.
2. `PHASE_4_FIX_BACKLOG_DRAFT.md` — a prioritised (P0–P3) draft to turn into the implementation plan.

Then: **resume alpha testing now with the known limitations documented above** (the operational core — quote→reservation→documents→finance→reports — is functional and math-verified), while the P0/P1 gaps (quotation hotel-options, reservation operational header, reports catalogue/export, settings production-config) are scheduled. Phases 6–11 (tracker-accuracy, DB/RLS map, test-coverage, navigation, unapproved-changes, final verdict) can run **in parallel as documentation** once you approve leaving read-only mode — but no code changes until you explicitly open an implementation phase.

*Nothing in this summary was implemented. The audit remains strictly read-only.*
