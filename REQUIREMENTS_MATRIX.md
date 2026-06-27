# REQUIREMENTS_MATRIX.md
**Comparison:** original `DMC_MASTER_REQUIREMENTS.md` (§ refs) ⟷ current implemented prototypes ⟷ features added later via voice commands.
**Date:** 27 Jun 2026 (Alpha Stabilization, PHASE 2). No code changed.

**Legend:** ✅ Implemented · 🟡 Partial · ❌ Missing · ⚠️ Implemented-but-risky · 🔀 Implemented-differently · ➕ Added-after-original · ⏭️ Postpone-to-V2
**Global caveat:** ALL statuses below describe the *prototype* (UI + logic). Persistence, real auth, and server-side enforcement are absent for everything (see PROJECT_AUDIT §0/§11/§12) — so even "✅" items are ✅-as-prototype, not production-ready.

---

## A. Core principle & lifecycle (§5, §6, §11)
| Feature | Status | Where | Notes / risk |
|---|---|---|---|
| Quotation is NOT a reservation | ✅ | Quotation_Pipeline, Reservations | Convert→reservation marks quote **Won** ✅ |
| Quotation statuses: Draft, Sent, Follow-up Needed, Revised, Won, Lost, Expired | ✅ | Quotation_Pipeline | Auto-Expired when validity passes & not Won/Lost |
| Reservation statuses: Option/Waiting, Confirmed, In Operation, Completed, Cancelled, Archived | ✅ | Reservations, Card | Status pills + order type |
| Auto-archive 14 days after tour end | 🟡 | Settings (config), Reservations (note) | **Label/setting only — no transition code**; "Archived" rows are hand-set. Needs a scheduled job (prod). |
| Quotation history under partner/client | ✅ | Partners_CRM (quoteHist) | |
| Quotation versioning + preserve old snapshots | ✅ | Program_Templates, CRM (v1..vN) | Recalculate creates a NEW version, keeps old ✅ |
| Reservation code logic / partner country code / route logic | ✅ | Reservations (Mkt column), Card | Code formats DIVERGE across files ⚠️ (see Audit §8) |

## B. Quotations, templates & pricing (§7, §10)
| Feature | Status | Where | Notes / risk |
|---|---|---|---|
| Reusable Sales-Itinerary / Program Templates | ✅ | Program_Templates, Tour_Library | Stores structure + last-pricing snapshot |
| Recalculate button (new dates, current rates, new version) | ✅ | Program_Templates | Keeps history ✅ |
| Flexible pax ranges incl. 23+1 FOC, custom labels | ✅ | Pricing_Engine_v4 | Editable tiers + FOC leaders |
| Multiple options for same pax range (e.g. Sprinter & coach) | 🟡 | Pricing_Engine_v4 | Per-tier vehicle selectable; two rows same pax/different vehicle possible but not a first-class "option A/B" grouping — **confirm UX** |
| Markup methods: % / fixed $pp / manual override / fixed-group | ✅ | Pricing_Engine_v4 | + conflict warning when % AND $pp both set (`mkWarn`) ✅ |
| Markup% vs Margin% labeling | ⚠️ | Pricing_Engine_v4 | Input is markup-on-cost but "Margin" shown is margin-on-price → 11% markup reads 9.99% margin (relabel) |
| Suggested formula = per-person + per-group/pax | ✅ | Pricing_Engine_v4 | Universal service-line model |
| FOC / TL cost distribution over paying pax | ✅ | Pricing_Engine_v4, Finance | |
| Single Supplement = Σ per-night supplements | ✅ | Pricing_Engine_v4 | Single + Double-Suppl + Extra-Bed model |
| Triple = DBL+EXB sold at DBL PP (no separate TRPL discount) | ✅ | Pricing_Engine_v4 | Internal cost line; matches confirmed rule |
| Children policy (0–2 free / 3–11 ±bed / 12+ adult, configurable %) | ✅ | Pricing_Engine_v4, Settings | |
| Transport selection + capacity warning | ✅ | Pricing_Engine_v4, Transport | Capacity now includes FOC leaders ✅ (fixed 27 Jun) |
| Rate validity / expired-rate warning | 🟡 | Cost_Sheet ✅ / Pricing_Engine ❌ | Engine lacks validity dates on hotel rates → no expiry warning there |
| Pricing snapshot preserved | ✅ | Program_Templates | |
| Multi-currency supplier cost, USD management reporting | ✅ | Finance, Cost_Sheet | FX→USD; **FX direction differs between files** ⚠️ (unify) |

## C. Itinerary & constructor (§8, §9)
| Feature | Status | Where | Notes |
|---|---|---|---|
| Sales Itinerary vs Final Itinerary distinction | ✅ | Quotation_Screen / Final_Itinerary | Sales="or similar", includes/excludes; Final=real hotels/guides/[TBC]/[TBA] |
| Drag-and-drop itinerary constructor (manual ordering, MVP) | ✅ | Itinerary_Constructor | Cascading country→city filters |
| MVP warnings (blackout, museum closed-day) | ✅ | Final_Itinerary, Blackout_Calendar | Closed-day check suggests another day |
| Auto Arrange Day | ⏭️ | — | Correctly deferred to V2 |

## D. Suppliers (§15–§19)
| Module | Status | Notes |
|---|---|---|
| Hotels (list, data, contacts, room types, occupancy, rates) | ✅ / 🟡 | Built; **rate-selection edge logic §15.7–15.13 (overlap validity, check-in-based, ROH, latest-priority, group/individual, market) unconfirmed in engine** |
| Stop-sale / availability (§15.14) | ❌/⏭️ | Not modelled |
| Restaurants (menus, under-min logic, guide-meal, commissionable) | ✅ | + default-contact flag ➕ |
| Transport (vehicle types, suppliers, capacity, MVP manual price) | ✅ | + Routes/distances km reference ➕; border double vehicle+guide 🟡 (noted, not auto) |
| Guides (data, filters, rates, expenses) | ✅ | |
| Landmarks (data, working days, duration, museum guide, combined tickets) | ✅ | |
| Extra / custom services (MICE-like) | ➕ ✅ | Extra_Services module + price-edit permission by tour phase |

## E. Documents (§22)
| Document | Status | Notes |
|---|---|---|
| Sales Itinerary / Quotation | ✅ | |
| Final Itinerary | ✅ | [TBC]/[TBA] for unconfirmed |
| Invoice (editable lines) | ✅ | "Caucasus Tour" masking (MICE&Travel + Armenia, invoice-only) ✅; stamp/signature when required ✅ |
| One general Voucher | ✅ | Real route kept (no masking) |
| Rooming List | ✅ | Hides partner name (Group ref + market) ✅ |
| Guide Operation Sheet | ✅ | Cash-advance prompt, meal/contact details |
| Cost Sheet (Expected vs Actual reconciliation) | ➕ ✅ | Added from the real Expenses Excel; variance + reason codes + cash float + FX dual-rate |
| Export to PDF (default) / editable Word / Excel | ➕ ✅ | Client-side; Word/Excel not pixel-identical (decided: PDF=identical channel) |

## F. Finance (§20, §21)
| Feature | Status | Notes |
|---|---|---|
| Client payments, supplier payments, partial, balances, history | ✅ | Finance |
| Full-payment / bank-charge tolerance (5%/$50) | ✅ | Settings + demo |
| Multi-currency, USD consolidation | ✅ | Reconciles ✅ (net derives two ways) |
| Commissions (restaurant/shop/optional) as reservation operational profit | ✅ | In segment commissions + commission report |
| Cancellation finance: supplier penalties + partner penalties (independent) | ➕ ✅ | Penalty asymmetry + free-rooms-received-vs-granted (built in Finance ⑤) |
| Cancelled reservation keeps full financial history (never deleted) | ✅ | Soft-cancel; **partner hard-delete in CRM violates rule** ⚠️ |
| Reservation P/L consistent across modules | ✅ (fixed 27 Jun) | Card / Finance / Reports now all = $9,390 for WGN030726-3C |
| Refund / credit notes | ❌ | Missing — needed before real money moves |
| FX gain/loss on split-rate payments | ❌ | Deposit@rateA + balance@rateB not handled |

## G. Roles, joint-office, security (§13, §24)
| Feature | Status | Notes |
|---|---|---|
| Roles: Admin, Master, Supervisor, Regular, Finance | ✅ (declared) / ⚠️ | Users module declares them; **enforcement is client-side & role vocabulary diverges across files; full 5-role×4-office matrix not implemented** |
| Joint-office ownership + visibility + private cost/note protection | ✅ logic / ⚠️ | Row-scoping real in Reservations/Reports; but private data shipped to client & CSS-hidden elsewhere (Finance/Cost Sheet) |
| Office row-scoping app-wide + child-office visibility + Entity reporting | ➕ ✅ | Deep co-work/virtual-office model (beyond original §13) |
| Authentication | ⚠️ | Mock only (any password) |

## H. Reports, Settings, Audit (§23, §25, §26)
| Feature | Status | Notes |
|---|---|---|
| Reports (P/L, AR/AP ageing, commissions, production, variance, by order type) | 🟡✅ | Built v1 + extras; **date-range / period filters missing** (owner deferred); Excel export polish |
| Filters + Excel export | 🟡 | Office-scope + Entity toggle ✅; custom date range ❌ |
| Audit log | ➕ ✅ | Global (Admin) + per-reservation + per-partner |
| Settings (FX, numbering, brands/templates, bank, presets) | ✅ | Brand mini-constructor incl. stamp/signature |

## I. Added AFTER original requirements (➕ — confirm they stay in scope)
Cost Sheet/reconciliation · Work Queue (daily attention) · Group option holds + release-deadline reminder · Supplier-vs-partner penalty asymmetry & free rooms · Extra/Custom Services + MICE handling · Karven product-brand + tenant white-label model · CRM v2 depth (tier/markets/credit-limit/commission-by-dest/AR-aging/series/sub-agent/desk/analytics/activity-log) · Guide Chart planner · Optionals catalog · Blackout calendar · App shell + Login.
**⚠️ Scope note:** the original calls CRM "lightweight." Our CRM v2 is fairly rich — confirm this is wanted (it is still internal partner CRM, not a sales/marketing CRM, which is correct), or trim for MVP.

## J. Missing / risky / V2 (consolidated)
**Missing (consider for MVP):** persistence/DB, real auth+authorization, refund/credit-notes, FX on split payments, live passenger/passport/child-age data (currently NO-NAME), single canonical data model + shared FX/office/role/brand reference, expired-rate warning in pricing engine, per-currency bank account on invoice.
**Risky:** client-side-only permission enforcement & private-data exposure, XSS sinks, partner hard-delete, divergent codes/FX/office maps, auto-archive not actually automatic.
**Correctly deferred to V2 (per §4/§31):** VAT/tax accounting, email integration, AI name-list reader, supplier portals/extranet, automated supplier confirmations, Auto-Arrange-Day, stop-sale/availability, advanced accounting, sub-DMC, QR vouchers, B2B agent portal.

## K. Questions before PHASE 4/5
1. Confirm **Path A (static alpha demo) vs Path B (production rebuild)** — see PROJECT_AUDIT §0/§13.
2. Keep CRM v2 depth, or trim to "lightweight" for MVP?
3. Are **refunds/credit-notes** and **live passenger data** MVP or V2?
4. Is **Stop-sale/availability + hotel rate-selection edge logic (§15.7–15.14)** MVP or V2?
5. Approve **initializing Git** + archiving the 6 obsolete files (no deletion).
