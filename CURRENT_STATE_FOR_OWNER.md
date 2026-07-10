# Karven DMC Software — Current State (for the owner)

*Plain-language summary · 10 July 2026 · phase: P2-Alpha core logic*

## Where we are
The reservation, quotation and finance backbone is built and live. We are now in the **P2-Alpha core-logic** stream, reshaping the itinerary flow from your alpha-test feedback. Two core slices are done:

- ✅ **CORE-1** — reservation "truth" fields (expected / actual pax, rooming status, held rooms) now sit on the reservation card.
- ✅ **CORE-2A** — the **Itinerary Constructor is now a reusable draft builder**: you build a programme by **nights** (no fixed dates), tag it with countries + halal, and reuse it. Exact dates come later, when the plan is used in a quotation.

## What just finished (CORE-2A)
The Constructor no longer forces dates. You create a draft like "AZ 4 nights, halal", drag activities onto Day 1…5, and save it as a reusable plan. It is merged, live on staging and production, and passed the production sanity check. Verdict: **complete**, with a short list of non-blocking technical debt recorded in the closeout report (see below).

## What is safe
- **818 automated tests green, build green, lint clean (0 errors).**
- Migration `0062` applied to **staging AND production**; additive only — old plans and everything else behave exactly as before.
- Production untouched except the one approved migration; no secrets committed; no data deleted.

## What's next
**CORE-2B** — the Quotation Builder gets a "**Use saved itinerary plan**" button: pick a saved draft (filtered by nights + involved countries), pull it into a quotation, set the real arrival/departure dates, and it re-prices under your quotation rules (pax tiers, markup, seasons). This is what makes the drafts you now create actually usable inside a quote. After that, the rest of Batch 1 follows: constructor card layout, typical meals, non-service programme notes, and a unified ITINERARIES menu.

## Where to read more
- Full closeout: `P2_CORE_2A_CLOSEOUT_REPORT.md`
- Developer handoff (for whoever builds next): `PROJECT_STATE_HANDOFF_2026_07_10.md`
- The plan & batch order: `P2_ALPHA_CORE_LOGIC_DECISION_PLAN.md`
- Known technical debt: `P2_CORE_2A_CLOSEOUT_REPORT.md` (§5 "Outstanding Technical Debt")
