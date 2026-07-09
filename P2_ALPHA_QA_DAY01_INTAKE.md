# P2 — Alpha QA Day 01 Intake (issue register)

**Date:** 9 July 2026 · Risk tier: **GREEN — intake/register only, no fixes** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. This is the planned intake step of the Alpha QA phase (protocol merged in PR #15): convert the owner's Day 01 notes into a structured register — **no code edits, no fixes, no production/staging/Supabase access**. Owner instruction "wait for 2–3 daily files before the first fix batch" is honored: nothing is implemented here.

## 2. Source

- **File:** `karven alfa test 1.docx` (uploaded 8 Jul, 18 embedded screenshots; key screenshots inspected to pin modules: partner card, default PAX ladder, day-by-day programme, reservation card, Reservation P&L, Supplier Cost Lines).
- **Test day:** Day 01.
- **Scope:** AZ-only Alpha manual testing (per protocol Phase A/B).

## 3. Executive summary

- **Likely bugs (4):** header nights/dates not recalculated after deleting a hotel night (AQA-004); day slots generated ≠ nights+1 (AQA-011); reservation card PAX shows "40+1 FOC" from an unclear source (AQA-019); Supplier-Cost-Lines buttons give no visible response (AQA-021).
- **Product/logic decisions (9):** tour end-date field (AQA-005), DURATION = nights (AQA-014), auto "Overnight in {city}" (AQA-010), auto arrival/departure airport lines (AQA-013), inter-city return-day representation (AQA-012, proposal needed), typical meals instead of real restaurants in Sales content (AQA-009), guide/transport only in INCLUDED with day-list when partial (AQA-015), multi-hotel-option pricing display (AQA-016), day-by-day edit rights master+ (AQA-008).
- **UI/UX polish (6):** consistent dashboard/back button (AQA-002), global navigation bar (AQA-003), pax tier reorder (AQA-007), autocomplete on partner fields (AQA-001), "open quotation" in new tab (AQA-018), reservation-card field layout distortion (AQA-017).
- **Document/rendering (2):** INCLUDED block logic on documents (AQA-015), Sales Itinerary per-tier/hotel-option price tables (AQA-016).
- **Clarity, not a calc bug (1):** P&L MARGIN 100% — margin is computed after supplier costs, and cost lines were empty (0 lines); also margin ≠ markup terminology (AQA-020). No evidence of a pricing calculation error in Day 01.
- **Likely blockers:** none — see §6.

## 4. Issue register (Day 01)

| ID | Module | Type | Severity | Source page | Problem | Expected behavior | Implementation note | Owner decision? | Batch | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| AQA-001 | Partners | UX / Data entry | Minor | Partner card (Profile & Commercial Terms) | Free-text fields (Country, Source markets, Languages, Segment focus, Payment terms) typed "как попало" | Autocomplete after 2nd letter from previously saved values in THAT field; picker when several match | Per-field suggestion source = distinct existing values per tenant; applies to red-marked fields on screenshot | no | G | New |
| AQA-002 | Navigation/shell | Navigation | Major | All pages | "← Dashboard/back" button position and style differ per page (left/right, different look) | Same position and identical style on every page | Shared header component; audit all screens | no | A | New |
| AQA-003 | Navigation/shell | Navigation / UX | Major | All pages | No navigation bar; moving between modules is inconvenient | Persistent nav bar for module switching | Shared app shell nav (role-aware) | no | A | New |
| AQA-004 | Quote/Reservation dates | Bug | Major | Quotation editor (header vs accommodation) | Deleted one hotel night below; header still says "3 nights (17–20 Jul)" instead of 17–19 | Header nights/date range recalculates when accommodation nights change | Recompute derived nights/dates on accommodation edit; single source of truth | no | B | New |
| AQA-005 | Quote/Reservation data model | Product logic | Major | Quotation/reservation header | No tour end-date; tour can be longer than booked accommodation (hotel 4 nights, tour 5) | End-date cell next to start date; tour length independent of hotel nights | Add editable end_date; keep hotel nights separate from tour span | no | B | New |
| AQA-006 | Pricing tiers/defaults | Data entry / defaults | Major | Quote pax tiers | New quotes don't open with the standard breakdown | Default ladder on new quotes/reservations: 40+1, 35+1, 30+1, 25+1, 20+1, 15+1, 10+1 (sprinter), 10+1 (coach) — unless overridden | Seed from tenant commercial defaults; extend current Settings ladder (now 4 tiers) to the 8-row standard incl. double 10+1 | no | C | New |
| AQA-007 | Pricing tiers UI | UX | Major | Quote pax tiers | Cannot move a new pax tier up — must delete higher rows and recreate | Reorder tiers up/down | Add move up/down controls (order field) | no | C | New |
| AQA-008 | Quotation day-by-day | Product logic / permissions | Minor | Day-by-day Programme section | Section behavior by role not differentiated | Expanding + editable for Master and above; expanding + read-only for other roles | Role gate on the constructor UI (view for all, edit master/admin) | no | D | New |
| AQA-009 | Itinerary content | Product logic | Major | Day-by-day catalogue (Meals) | Real restaurant names offered in Sales programme picks | "Typical" meal entries (Asian lunch, local dinner, …) in Sales content; real restaurants stay for ops/Final | Add typical-meal catalogue entries; Sales itinerary uses typical labels | no | D | New |
| AQA-010 | Itinerary generation / docs | Product logic | Major | Sales + Final itineraries | No automatic end-of-day overnight line | Auto line per day: Sales = "Overnight in {city of that night's hotel}"; Final = concrete hotel name | City from that night's accommodation; hotel name only in Final | no | D | New |
| AQA-011 | Itinerary days | Bug / logic | Major | Day-by-day programme | 3-night programme opened "кучу окон" (too many day slots) | Day slots = nights + 1; flexible add/remove stays | Generate days from nights+1 (see AQA-005/014 for the nights source) | no | B | New |
| AQA-012 | Itinerary content | Product logic | Major | Sales + Final itineraries | Return legs (e.g. Sheki → back to Baku) are not a service but must be shown properly | A good, possibly automatic way to denote inter-city return/transfer days | Claude to prepare a proposal (e.g. auto "Return to {city}" transfer line from overnight-city change detection); owner reviews wording/behavior | **yes** | D | New |
| AQA-013 | Itinerary generation | Product logic | Major | Sales + Final itineraries | Arrival/departure lines typed manually | Auto "Meeting at the {arrival city} airport" on day 1 and "Transfer to the airport" on last day; cities from tour start/end selection | Start/end city already selected at quote start — reuse | no | D | New |
| AQA-014 | Reservation header | Bug / Product logic | Major | Reservation card DURATION | 3-night reservation shows duration 4 (days) | DURATION counts **nights** (tourism logic: hotels are paid per night; days usually nights+1; exceptions exist). Tour nights even when a night has no hotel (client may skip hotel but take services) | Duration = end−start in nights (tour span, not hotel nights); tied to AQA-005 | no | B | New |
| AQA-015 | Documents / INCLUDED | Product logic / Document | Major | Sales + Final itineraries | Guide/transfer/coach currently appear per-day | Never list guide/transport per-day; only in INCLUDED block at the end. If not every day: "English speaking guide service on day 1, 3, 4" (same pattern for transport) | Derive day-lists from programme service placement; suppress per-day guide/transport rendering | no | E | New |
| AQA-016 | Sales Itinerary pricing | Document / Product logic | Major | Sales Itinerary price tables | Prices must render per earlier notes; same programme must support several hotel options with different prices (old-programme example attached; that example's breakdown was non-standard — no double 10+1) | Per-tier price table per hotel option (multi-option programme) | Hotel-options engine exists in quote lib — verify end-to-end rendering into the Sales document | no | E | New |
| AQA-017 | Reservation card | UX / rendering | Minor | Reservation card header | Fields look distorted ("искажаются поля. Выглядит плохо") | Clean, aligned header layout | Screenshot = reservation card (ROUTE/dates/PAX grid); CSS/layout pass | no | G | New |
| AQA-018 | Reservation card | UX | Minor | Reservation card → SOURCE QUOTE | "open quotation" opens in the same tab | Open in a new tab/window | `target="_blank"` + rel noopener | no | G | New |
| AQA-019 | Reservation header | Bug | Major | Reservation card PAX | Shows "40+1 FOC" — owner: "откуда он взял?" (likely the first/default tier, not the reservation's actual pax) | PAX shows the reservation's real pax; rule needed for which tier represents the reservation when several tiers exist | Investigate pax source; propose rule (e.g. confirmed/won tier or explicit reservation pax field) | **yes** | C | New |
| AQA-020 | Reservation P&L | UX / Calculation clarity | Major | Reservation P&L (USD) | Partner/calc markup is 10%, but P&L shows MARGIN 100% | No confusion between markup and margin; P&L must not show misleading 100% when costs simply aren't drafted yet (0 cost lines → margin=100%) | Not a calc bug: margin = (revenue−costs)/revenue with costs 0. Fix: prominent "no cost lines yet" state, auto-draft prompt, label "Margin (after costs)"; optionally show plan-markup separately | no | F | New |
| AQA-021 | Reservation costs | Bug / UX | Major | SUPPLIER COST LINES | "Draft from quotation" / "+ Add cost line" — clicking does nothing visible | Buttons work; if blocked by role/phase (money-lock after tour start — reservation was In_operation) show a clear disabled state + explanation | Investigate: silent phase/role gate vs real bug; add feedback either way; relates to AQA-020 (empty costs → 100% margin) | no | F | New |

**Total: 21 issues** (AQA-001 … AQA-021).

## 5. Suggested implementation batches (future — NOT now)

| Batch | Theme | Issues |
|---|---|---|
| **A** | Navigation consistency + dashboard/back + nav bar | AQA-002, AQA-003 |
| **B** | Nights/days/date logic (end date, duration=nights, recalculation, days=nights+1) | AQA-004, AQA-005, AQA-011, AQA-014 |
| **C** | Pax tier defaults + reorder + PAX source on reservation | AQA-006, AQA-007, AQA-019 |
| **D** | Itinerary content generation (overnight, airports, returns, typical meals, day-by-day rights) | AQA-008, AQA-009, AQA-010, AQA-012, AQA-013 |
| **E** | Document rendering (INCLUDED guide/coach logic, per-tier & hotel-option price tables) | AQA-015, AQA-016 |
| **F** | P&L clarity + supplier cost lines behavior | AQA-020, AQA-021 |
| **G** | Later UX polish (autocomplete, layout, new-tab, misc) | AQA-001, AQA-017, AQA-018 |

Batch B is the natural first batch later (dates/nights logic feeds C/D/E correctness). Existing carry-forwards (Leaders/FOC falsy-zero, DEFAULT_BRAND fallback, CHD wording, favicon "K") will be merged into the same roadmap at consolidation time.

## 6. Immediate blockers

**No hard blocker found. Owner can continue AZ-only Alpha testing while Day 01 issues are queued.** (AQA-020/021 look alarming but are workable: costs can be added once buttons are investigated, and the 100% figure is explained by empty cost lines, not broken math.)

## 7. Recommendation

**CONTINUE_ALPHA_TESTING_BEFORE_FIXES.**

## 8. Next step

- Owner continues **Day 02** testing per protocol (Phase A/B, TEST data, drafts only, nothing sent).
- **No implementation yet.**
- Wait for **2–3 daily files**, then build the consolidated roadmap and cut the first fix batch (expected: Batch B first).
- One clarification the owner can answer in the Day 02 notes when convenient: AQA-019 — which pax should the reservation card display when the quote has several tiers.

---
*Day 01 intake recorded. No code/tests/migrations edited; no production/staging/Supabase access; no fixes implemented. HARD STOP after commit.*
