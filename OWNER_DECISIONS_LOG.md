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

---
_I will update this log as he gives more comments. Each item gets closed only when built AND he confirms._
