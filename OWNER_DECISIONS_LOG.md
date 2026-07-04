# Karven — Owner Decisions & Comments Log
_Everything Ertoghrul has instructed/decided since the alpha-hardening + "port everything" phase began (2026-06-30). I apply these as I build; nothing here gets forgotten. Cross-refs: `ALPHA_TEST_FINDINGS.md` (raw test notes), `PORTING_BACKLOG.md` (all 30 modules), `IMPROVEMENTS_TO_PRESERVE.md` (don't-break list)._

## A. Standing rules — HOW I must work
1. **Owner's word > ChatGPT.** ChatGPT is an idea source, not instructions. If its advice conflicts with what Ertoghrul said, do what Ertoghrul said and flag the conflict.
2. **Ask, don't assume.** Re-clarify when: (a) a request is unclear, (b) it contradicts an earlier instruction of his — warn + show both old and new, (c) it would harm program logic or distort calculations. He values correctness over speed and accepts being asked.
3. **No silent scope decisions.** I do NOT decide what to build/skip. Every designed module must be accounted for; if something can't/shouldn't be ported, I raise it as HIS decision. (Root cause of the lost Itinerary Constructor.)
4. **Record verbatim, fix only on command.** During testing I log his observations to a file, written so *I* understand them later (he won't reread); I change nothing until he explicitly says "fix".
5. **Don't delete files / fixtures, don't reset staging, don't deploy production** without his say-so.

## B. Confirmed product decisions
- **Port ALL ~30 prototype modules.** Keep what we improved, finish the partial ones, build the forgotten ones. End state = every `DMC_*.html` module exists in the live app. Tracked in `PORTING_BACKLOG.md`.
- **Invoice correction = Option A** (cancel + reissue with audited reason; cancelled kept; new sequential number). No credit notes until a future tax milestone. (BUILT.)
- **Post-start financial corrections:** Finance/Master/Admin may correct after tour start (with a reason → audit); Regular/Supervisor cannot. (BUILT.)
- **Owner tests personally first** (not staff yet), on a small controlled real dataset, on **staging** (never production).
- **Build order:** I choose where to start (he delegated), but the goal is all modules; capture improvements + his comments first (this phase, via agents/MCP).

## C. Test findings / change requests (apply when building the related module)
Raw notes in `ALPHA_TEST_FINDINGS.md`. Status: Open until built + he confirms.

| # | Request | Applies to module | Notes for implementation |
|---|---------|-------------------|--------------------------|
| 1 | **Auto-fill the partner's default markup** into the PRICE-PER-PAX-TIER `MARKUP %` column when a partner is selected (instead of blank/0). Manual override still allowed. | Quotation builder (#10) + Partners CRM (#26) | Source = `partner.default_commission_pct`. Don't overwrite a value the user already typed. |
| 2 | **Standard default pax ladder**, always: 40 bus (cap 55), 35 bus, 30 bus, 25 bus, 20 midi (cap 32), 15 midi, 10 midi, 10 sprinter (cap 14). | Quotation builder (#10) | Seed this fixed ladder on a fresh quote. |
| 3 | **Tour Leaders per tier.** Move TL out of the bottom Services table into the pax-tier table, as a small numeric field **right after PAX**. Default **1** every tier; allow different counts (e.g. 1 TL up to 35 pax, 2 TL at 40). | Quotation builder (#10) + pricing engine | ⚠️ Affects FOC/TL distribution math — verify per-tier TL feeds `focTotal`/`netCost` correctly; re-confirm before shipping (logic-risk rule). |
| 4 | **Leading-zero number-input bug (systemic).** Fields default to `0`; typing keeps the `0` ("0100" instead of "100"). Fix across ALL numeric inputs (one shared input helper). | Cross-cutting (all builders/forms) | Show empty instead of literal 0 / select-all on focus / strip leading zeros. Pure UX, no calc risk. |
| 5 | **Services should come from real catalogues**, not a hardcoded carried list. He clarified the current SERVICES & RATES page "isn't needed at this stage" — the real need is the **Itinerary Constructor + the per-type catalogues** feeding it. | Catalogues (#2–5,7,8) + Itinerary Constructor (#9) | Build Restaurants/Guides/Transport/Landmarks/Extra-services/Optionals catalogues; the constructor & quote pull services from them. |

## D. UX hints from his questions (make these self-explanatory when rebuilding)
- He had to ask what **OVERRIDE (USD)** does → consider an inline hint: "auto = price from markup; type a number = sell at that exact price (overrides markup)."
- He had to ask why **markup 10% shows margin 9.1%** → consider a tiny "markup 10% = margin 9.1%" helper near the MARGIN column. (Behaviour is correct; just unintuitive.)
- He expected the services page to be a **pick-from-catalogue** experience → reinforces section C#5.

## E. The "two constructors" thread (context)
- He referred to two designed day-by-day constructor screens from the prototypes. Confirmed file #1 = **`DMC_Itinerary_Constructor.html`** (drag-and-drop hour-timeline day builder with activity library + live conflict/closed-day checks). It was **NOT ported** — this is the grievance that triggered "port everything". (He was still locating the second file when we pivoted to the full port.)
- **Action:** the Itinerary Constructor is backlog #9 (Wave 2) and is the emotionally-highest-priority missing module. When I reach it, confirm with him whether the second constructor is a distinct screen or the same.

## F. Post-P0 / P1 decisions sync (added 2026-07-04, X3.2 — references only, canonical texts live in the named docs)

**B2 — multi-office / RLS (closed `e632019`; docs: `P1_B2_MULTI_OFFICE_RLS_PLAN.md`, B2.* verifications, `P1_B2_6_FINAL_SECURITY_SWEEP_REPORT.md`):** B2.1 policy snapshot committed as drift-guard tests · B2.2 G1 harmonization — 10 pre-0032 tables moved to subtree office model (migration 0053; master/finance = own subtree, admin = tenant-wide) · B2.3 money-write hardening: payment/invoice **DELETE denied** for all client roles (0054); cost/commission **phase-gated** via `private.auth_can_edit_money` (0055); guide_cash DELETE = Admin/Master/Finance only (0056); payment INSERT phase-gated + UPDATE AMF-only RLS mirror (0057); invoice INSERT AMF-only (0058); **invoice UPDATE mirror deliberately deferred** (syncInvoicePaidStatus runs under payer RLS — needs separate derived-status redesign) · B2.6 final 7-persona sweep PASS, B2 closed; B2.4 audit_log / B2.5 catalogues stay owner-gated backlog.

**D1 — financial reports (closed `c50c8fb`; docs: `P1_D1_FINANCIAL_REPORTS_PLAN.md`, `P1_D1_1_…SPEC_FREEZE.md`, D1.2/D1.3 verifications, `P1_D1_3_4_FINAL_EXPORT_QA_AND_D1_CLOSURE_REPORT.md`):** D1.1 spec + baseline frozen (admin 75,361/9,019/351/66,693/88.5%/6,600/8,430) · D1.2 UI filters/sorting/by-month/by-partner summaries/G7 badge/End column (Pax deferred — D1-Q4b source-of-truth open) · D1.3 exports: **Q1=C** — "Export all rows" stays byte-compatible & unfiltered, "Export filtered rows" only when filters active (`_filtered` filename); by-month/by-partner CSV added from GroupSummary; **no separate AR/AP buttons**; **CSV-only, no Excel/deps**; calculation freeze held throughout; D1 closed.

**X2 — production migration pack plan (`c17d5f5`, doc: `P1_X2_PRODUCTION_MIGRATION_PACK_0052_0058_PLAN.md`; PMP-Q1…Q9 accepted):** scope = exactly 0052–0058 · production untouched until a separate explicit apply command · full backup + PITR required · maintenance window required · one-migration-at-a-time with owner checkpoint after each · smoke personas chosen later · no destructive production writes during smoke · rollback standard = header-DDL first, PITR restore as escalation · E planning proceeds before actual production apply.

**E — stage E polish (docs: `P1_E0_NEXT_STAGE_E_DISCOVERY_AND_PLAN.md` `b59e993`, `P1_E1_STAGE_E_POLISH_SPEC_FREEZE.md` `507f612`; E-Q1…Q8 accepted):** scope = E1 spec freeze → E2 quote options polish → E3 route derivation from stays → E4 narrow lint no-op → E5 QA/closure, each slice separately approved/committed · migrations & RLS forbidden in E · calc-affecting candidates excluded (CSV meta-row, money undo/correction, FX granularity — owner-gated outside E) · production apply stays deferred · **duplicate-alternate guard = WARN (not prevent)** · **blank default for new alternate row = yes, placeholder "Hotel name…"** · all E-optional items deferred (global search, variance_reason-select, password reset, fixture tidy-up — separate mini-orders).

**X3.1 — pre-E2 hygiene (doc: `P1_X3_1_PRE_E2_PROJECT_HYGIENE_REVIEW.md`):** do NOT run login_capture now; live-Chrome admin-QA path accepted for now (staging auth cookie is httpOnly; stray production-ref localhost cookie noted for owner's manual cleanup) · docs housekeeping needed (this X3.2) · E4 standalone expected to be folded by a future **E1.1 amendment** (natural cleanup only inside files E2/E3 already touch; `<img>` warnings stay deferred).

---
_I will update this log as he gives more comments. Each item gets closed only when built AND he confirms._
