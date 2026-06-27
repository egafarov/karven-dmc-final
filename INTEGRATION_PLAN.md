# INTEGRATION_PLAN.md
**Date:** 27 Jun 2026 · Alpha Stabilization PHASE 4 (plan only — NO code changes until approved).
**Agreed direction:** Demo → then CUSTOM build (Next.js + PostgreSQL + Clerk). Prototypes = approved SPEC.
Because of this, "integration" splits into TWO tracks. Track 1 is small, safe prototype work we can do now (with Git as a safety net). Track 2 is the real software build (done by the dev team / AI-assisted, foundation-first).

---

## SAFETY PRECONDITION (do this FIRST, before ANY edit)
- **Initialize Git** in `C:\DMC SOFT\DMC SOFTWARE\`, commit ALL current files as `baseline-prototype`, then create branch `alpha-stabilization`. Rollback = `git checkout` / revert. **Risk: none. Blocker until done.** (Needs your "go".)
- Optional: also keep a dated ZIP backup of the whole folder.

---

# TRACK 1 — DEMO POLISH (now, prototype edits, fully reversible)
Goal: turn the 36 screens into ONE coherent, signed-off clickable alpha demo. Edits are presentation/consistency only — **business logic & math behavior must NOT change** (only made consistent).

### Already connected ✅
- `DMC_App.html` shell links all ~30 modules into an iframe; Login → App → Sign out works; Karven logo embedded.
- Reservation P/L now reconciles across Card / Finance / Reports ($9,390 demo group).
- Global focus-visible added; AZ-permission fallback fixed; brand-name normalized.

### What still needs connecting / fixing for a clean demo
| # | Item | Why | Risk | Rollback |
|---|---|---|---|---|
| 1 | Archive 6 obsolete files (`Pricing v2/v3`, `Sales_Itinerary.html`, `Software_Prototype_v1`, `dmc_dashboard_final_compact` + its OLD copy) into `/archive` | Remove confusion/duplication; v2 still ships the deprecated triple-reduction | Low | Git / move back |
| 2 | Add TR & AM to the office maps that omit them (Finance `OFF`, Invoice `OFFNAME`, CRM `OFFICES`) | Avoids "undefined" render for TR/AM segments in the demo | Medium (financial display) | Git; test each file |
| 3 | Normalize divergent demo identifiers (reservation/invoice/voucher codes; SIA Jun/Jul) | One group should read consistently across screens | Low | Git |
| 4 | Note (not fix) the FX-direction split as a build item; keep demo numbers consistent | Real fix belongs to the shared FX module in the build | Low | n/a |
| 5 | UI/UX design-system pass: shared token override (palette → Karven; 11px font floor; remaining contrast), hide the duplicate in-iframe top bar when embedded, standardize empty states | The owner asked to "optimize all pages"; makes the demo feel like one product | Low–Med (visual) | Git; per-file |
| 6 | Freeze a single consistent demo dataset story (one partner/group threaded through all screens) | Testers follow one coherent narrative | Low | Git |
| 7 | Host the demo as a static link (read-only) for the 15 staff | Sign-off | None | n/a |

**Do NOT touch in Track 1:** the pricing-engine formulas, the Finance reconciliation logic, the confirmed business rules (co-work model, penalty asymmetry, TRPL=DBL+EXB, masking rules, group-hold deadline). We only make presentation/data CONSISTENT, never change calculations.

**Order (incremental):** 1 → 6 → 5 → 2/3 → 7. Verify (node --check + DOM-stub) after each financial-display change.

**Files likely changed (Track 1):** `DMC_App.html`, the module pages for the design pass, `DMC_Finance.html` / `DMC_Invoice.html` / `DMC_Partners_CRM.html` (office maps), a new `/archive` folder, optionally a tiny shared `karven.css`. (No business-logic files' behavior altered.)

---

# TRACK 2 — PRODUCTION BUILD (the real integration, foundation-first)
This is NOT prototype editing — it is the dev plan. Build the spine ONCE, then features. (The prototypes are the spec for each.)

### Order of implementation (each step is a payable milestone with acceptance tests from TEST_SCENARIOS.md)
| Step | Build | Risk | Notes |
|---|---|---|---|
| 0 | Repo, CI, PostgreSQL, environments (dev/staging/prod), backups, **tenant_id baked in from day 1** (offices = first tenant) | Med | Get backup-restore working before any real data |
| 1 | **ONE shared data model** (Partner, Contact, Quotation+Version, Reservation, Segment, ServiceLine, Supplier×types, Rate, Payment, Penalty, Commission, Office, User, Brand, Snapshot, AuditLog) | High | The foundation; get it right |
| 2 | **ONE rules "brain"**: pricing/markup, FX (one dated snapshot, money as integer minor units), statuses, role+office+tenant permissions — written once | High | Replaces the 4 diverged engines; unit-test FIRST |
| 3 | Auth + roles (Clerk Orgs = office/tenant); **server-side** enforcement; audit log | High | Security is the riskiest thing to get wrong |
| 4 | Suppliers + **hotel rate engine (newest-created rate wins)** + stop-sale/allotments | Med | Per your decisions |
| 5 | Quotation → templates → recalculate (preserve snapshots) | Med | |
| 6 | Reservation → pax(optional)/rooming → operations → confirmations | Med | |
| 7 | Finance: payments, penalties (supplier/partner independent), commissions, **refunds/credit-notes**, co-work settlement, Cost-Sheet reconciliation | High | Money — test exhaustively |
| 8 | Documents (Sales/Final/Invoice/Voucher/Rooming/Guide/Cost-Sheet) from snapshots; PDF + editable Word/Excel | Med | |
| 9 | Reports (+ date-range filters), Work Queue + **scheduled jobs** (auto-archive 14d, release-deadline reminder) | Med | |
| 10 | Hardening, staging UAT with real staff, then production | High | Run alongside old method first |
| V2 | Full white-label tooling, ROH/market rates, accounting (QuickBooks/Xero) integration, email, AI name reader, auto-arrange-day, supplier portals | — | Deferred |

### Rollback strategy (build)
Git branches + PR review; deploy to **staging first**, never straight to production; database migrations are reversible + backed up before each; feature flags for risky changes; keep the prototypes + old method available during parallel-run.

### What must NOT be touched / re-decided silently
Confirmed business rules in memory (co-work model, penalty asymmetry, hotel newest-rate-wins, group-hold deadline, masking, TRPL=DBL+EXB, children, FOC/TL). Any change to these is a business decision → ask first.

---

## QUESTIONS BEFORE WE PROCEED
1. **Approve Git init + baseline commit + branch** (Track 1 precondition)? 
2. **Approve Track 1 demo polish now** (presentation/consistency only, no logic change), or wait?
3. Final nod: **refunds/credit-notes in MVP** (Step 7) — yes/keep, or V2?
4. Who will build Track 2 — your own hires, an agency, or AI-assisted with me guiding? (Affects how I package the spec.)
5. For the staged custom build, do you want me to next produce **QA_REPORT.md, ALPHA_READINESS_CHECKLIST.md, DEPLOYMENT_PLAN.md** (PHASES 6–8) tailored to the chosen stack?
