# P2 — Alpha Core Logic Decision Plan (consolidated: Day 01 + Day 02 + Group Lifecycle)

**Date:** 9 July 2026 · Risk tier: **GREEN — decision plan only, nothing implemented** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. Owner Decisions 1–5 in this order confirm exactly the four blocking questions of the Group Lifecycle memo (two-axis model, soft-A conversion, card fields, room-mix categories incl. TRPL) — those are now CLOSED. Decisions 6–8 (supplier assignment workflow, Constructor as draft builder, import wording) align with the project brief: the brief's "reusable Sales Itinerary / Program Templates" is precisely the Constructor-as-draft concept, and the main reservation status machine stays untouched. Nothing here modifies code, data or environments.

## 2. Inputs reviewed

1. `P2_ALPHA_QA_DAY01_INTAKE.md` — 21 issues (AQA-001…021), batches A–G.
2. `KARVEN ALFA TEST 2.docx` — Day 02 notes, 5 screenshots (vehicle catalogue, constructor cards, quotation builder, broken Final Itinerary render, supplier cost lines) — all inspected.
3. `P2_ALPHA_GROUP_LIFECYCLE_DISCUSSION.md` — lifecycle model, READY_FOR_OWNER_DECISION → now decided (D1–D5).

## 3. Executive conclusion

**PAUSE_DEEP_TESTING_AND_FIX_CORE_LOGIC_FIRST.**

Day 02 independently re-confirms what AQA-019 exposed: the gap between quote and invoice (group truth, supplier assignment, document generation) is structural. Deep Phase B/C testing keeps producing findings that all reduce to the same missing core. Light testing (catalogues, settings, partner CRM, quotation pricing) may continue in parallel, but realistic end-to-end testing should resume **after Batch 0–2 land** — otherwise every day produces duplicate findings against known gaps.

## 4. Core product model (the full flow)

**Itinerary Constructor** (draft programme builder: no partner, no markup, no exact dates; stores title, nights, involved offices/countries, halal flag, day-by-day items with typical meals + non-service notes)
→ **Quotation Builder** ("Use saved itinerary plan": filter by nights + involved countries/offices; plan adapts to the quotation's dates/pax tiers/markup rules)
→ **Quote / Sales Itinerary** (commercial pax tiers = price options; "or similar" hotels; typical meals; validity)
→ **Reservation opened** (main status machine unchanged; selected tier optional, never auto)
→ **Rooms held / expected pax** (held-rooms summary + release deadline + adjustment log)
→ **Adjustments** (expected pax and block move; log records changes)
→ **Rooming received / actual pax** (rooming status; actual pax/FOC; room mix SNGL/DBL/TWN/DBL+EXB/TRPL/Other)
→ **Supplier assignment & confirmation** (concrete hotel, restaurants+menus, guide, transport company — assigned and confirmed per category, per country later)
→ **Ready for Final Itinerary** (rooming received + required suppliers confirmed)
→ **Ready for Invoice** (same gate; invoice draft always allowed, sending stays behind the existing guard + later explicit workflow).

Supplier **cost lines remain the financial ledger**; the new assignment/confirmation workflow is the operational layer that references catalogue entities. They meet in Beta (a confirmed service should have a cost line).

## 5. Day 02 intake (issues continue after Day 01)

| ID | Module | Type | Severity | Source page | Problem | Expected behavior | Batch | Owner decision? | Status |
|---|---|---|---|---|---|---|---|---|---|
| AQA-022 | Transport catalogue | Bug / UX | Minor | Transport → Vehicle types | MAX CAP and SUGGESTED PAX columns render glued ("3215–32 pax"); "off" button overflows the row frame (same glued-header issue visible on cost-lines AMOUNT/CUR, USD/STATUS) | Separate columns/spacing; "off" fits inside the row | Later | no | New |
| AQA-023 | Itinerary Constructor | Product logic | Major | Constructor | Constructor behaves as quote-tied; owner defines it as a **draft programme builder**: no partner, no markup, no exact dates; fields: title, nights, involved offices/countries, halal/non-halal; saved as raw programme | Constructor saves reusable raw plans with exactly those fields (D7) | 1 | no (D7 approved) | New |
| AQA-024 | Quotation Builder | Product logic | Major | Quotation Builder | No flow to pull a saved Constructor plan into a quotation; must filter plans by nights + involved countries/offices; plan then adapts to the quotation's parameters | "Use saved itinerary plan" button (wording — see §8 note) with nights/countries filter; imported plan re-prices under quotation rules (D8) | 1 | no (wording default given) | New |
| AQA-025 | Constructor UI | UX | Minor | Constructor day cards | Card captions (Yanardağ, Ateşgah…) don't fit; owner proposes bottom line right-aligned on the same level so narrow items fit | Re-layout card meta line per owner's suggestion | 1 | no | New |
| AQA-026 | Itinerary content | Product logic | Major | Constructor / Sales stage | Real restaurants offered at sales stage (re-confirms AQA-009) | Typical meals only (Asian lunch, Local dinner…) in draft/sales content; real restaurants at supplier-assignment stage | 1 | no | New |
| AQA-027 | Itinerary content / docs | Product logic | Major | Sales + Final itineraries | No way to add **non-service programme notes**: "Overnight in Baku", "Free time for shopping", "Meet with your guide", "Return to Baku" — no price, no supplier, but must appear in programmes | Note-type programme items: library of typical phrases + free text per day; auto-lines (overnight/airport/return — AQA-010/012/013) become special cases of this item type | 1 | no | New |
| AQA-028 | Navigation / shell | UX / Architecture | Major | Top navigation | Quotation/Constructor/Templates/Tour Library are scattered | Unified **ITINERARIES** section with sub-pages: New Quotation, Quotation Builder, Itinerary Constructor, Templates, Tour Library (tabbed section, same routes grouped — good for code, logic, UX and speed) | 1 | no | New |
| AQA-029 | Final Itinerary document | Bug / Document | Major | Final Itinerary render | 3-night reservation renders 6 day-cards; hotel duplicated on every day; meaningless [TBC] chains; no day programme content | Days = nights+1; day content from programme; suppliers shown once confirmed; clean layout | 4 | no | New |
| AQA-030 | Reservation operations | Product logic | Major (core) | Reservation card | After confirm, owner must select/confirm concrete suppliers — hotel, restaurants **with menus**, guide, transport company — before Final Itinerary/Invoice; no such workflow exists | Supplier assignment + confirmation workflow per category (catalogue-linked), per-country later; gates the Ready badges (D6) | 2 | no (D6 approved) | New |
| AQA-031 | Reservation costs / ops | Product logic | Major | Supplier Cost Lines | Cost lines (screenshot: hotel/restaurant/entrance/guide rows, pending/confirmed) confirm **money**, not **which supplier is booked** — not an operational confirmation workflow | Keep cost lines as financial ledger; add the §4 assignment layer; link them in Beta (confirmed service ⇒ cost line prompt) | 2 (+5 fin) | no | New |

**Day 02 total: 10 issues (AQA-022…AQA-031). Running total: 31.**

## 6. Revised batch plan

Adopting the ordered sequence with **one recommended adjustment**: move the two reservation-card date fields (tour end date AQA-005, DURATION=nights AQA-014) from old Batch B into **Batch 0**, because they live in the same migration + card as the lifecycle fields — one coherent "what is this reservation" slice. The recomputation/generation logic (AQA-004, AQA-011) stays in Batch 3.

| Batch | Scope | Issues |
|---|---|---|
| **0 — Core lifecycle (first)** | Selected/expected/actual pax + FOC, rooming status + room mix counts, held rooms + adjustment log, tour end date + DURATION=nights, reservation card display, soft-A conversion | AQA-019, 005, 014 (+ card part of 017) |
| **1 — Itineraries backbone** | Constructor as draft builder; "Use saved itinerary plan" in Quotation Builder (nights/countries filter); unified ITINERARIES section; typical meals; non-service programme notes; constructor card layout | AQA-023, 024, 025, 026 (=009), 027, 028 (closes much of 003) |
| **2 — Supplier assignment & readiness** | Assignment/confirmation per category (hotel, restaurants+menus, guide, transport), catalogue-linked; readiness badges; Ready-for-Final/Invoice gates | AQA-030, 031, (021 investigation) |
| **3 — Dates/nights/days logic** | Header nights/dates recompute on accommodation edits; day slots = nights+1 | AQA-004, 011 |
| **4 — Final Itinerary & documents** | Final Itinerary render rebuild on top of 0–3 data; INCLUDED guide/coach day-list logic; per-tier/hotel-option price tables | AQA-029, 015, 016, auto-lines render of 010/012/013 |
| **5 — Pricing/P&L clarity** | Margin-vs-markup display, empty-cost-lines state, cost-line drafting UX | AQA-020, 021, 031 (fin part) |
| **Later — polish** | Nav consistency/back button (partly superseded by 028), autocomplete, favicon "K", layout overflows, new-tab link | AQA-001, 002, 017 (rest), 018, 022 |

Rationale for order: 0 is the data truth everything reads; 1 unblocks realistic programme creation (the owner's daily workflow); 2 unblocks the operational half and the Ready gates; 3 is contained logic; 4 depends on 0–3; 5 is clarity, not correctness.

## 7. Alpha MVP vs Beta

| Area | Alpha MVP | Beta / later |
|---|---|---|
| Lifecycle | Fields + card + soft-A conversion + manual sales stage | Auto-stage hints, timeline view |
| Rooming | Status + actual pax/FOC + mix counts | Full rooming table (reuse travelers), Excel/Word import (AI name-list reader), hotel rooming export |
| Supplier confirmation | Per-category assignment (pick from catalogue) + confirmed flag + note; manual | Per-service rows, per-country matrices, cost-line linkage, auto-readiness |
| Itinerary Constructor | Draft plans: title/nights/countries/halal + day items; save/list/filter; import to QB | Plan versioning, tags/search, richer adaptation rules |
| Programme notes | Note-type items + phrase library + free text; auto overnight/airport lines at render | Smart return-leg detection, multilingual phrasing |
| Hotel room blocks | Summary (qty+type+hotel) + existing release deadline + append-only adjustment log | Per-hotel/per-date block table, quantitative release/pickup tracking |
| Passenger list import/export | — (avoid real PII in Alpha) | Full import/export, name lists |
| Supplier cost reconciliation | Keep current cost lines + clarity fixes (Batch 5) | Expected-vs-actual reconciliation (Cost Sheet concept), supplier AP |
| Multi-office AZ/GE/AM | Optional per-country flags on the checklist | Full per-country assignment matrices, settlement polish |

## 8. Owner decisions still needed (blocking only)

1. **Batch 0 scope adjustment** — approve moving tour end-date + DURATION=nights into Batch 0 (recommended above). One word: yes/no.
2. **Required supplier categories for "Ready"** — default proposal: all four (hotel, transport, guide, restaurants/menus) must be confirmed **or explicitly marked N/A for this tour** (e.g. no-guide tour). Confirm this default.
3. **Sales-stage dropdown labels** — proposed: Quote sent · Partner interested · Rooms held / on sale · Adjusting · Rooming received · Sales closed. Confirm or edit wording.

Everything else proceeds on recommended defaults, including **D8 wording**: recommend the button label **“Use saved itinerary plan”** (from the Quotation Builder's viewpoint "export FROM constructor" points the wrong way, and "import" is developer language; "Use saved itinerary plan" says exactly what the user does). Constructor side can keep "Save as plan".

## 9. Implementation recommendation — first code slice

**CORE-1: "Reservation truth fields + card + conversion"** (= Batch 0, tight):

- One migration (next free number): reservation columns — `selected_tier_label/pax/foc`, `expected_pax/foc/note`, `rooming_status`, `actual_pax/foc`, `room_mix` (counts SNGL/DBL/TWN/DBL+EXB/TRPL/Other), `held_rooms_summary`, `block_log` (append-only), `end_date`, sales_stage. Additive only; no changes to status machine, RLS pattern per existing can_see/can_manage.
- Conversion dialog: optional tier picker + Skip ("PAX not selected"); tier selectable later from the card.
- Reservation card: the §6 lifecycle block (Quoted tier / Expected / Held / Rooming / Actual / stage), DURATION shows nights from start–end dates; **never auto-shows a quote tier** (AQA-019 fix).
- Document pax fallback rule: actual → expected → visible placeholder.
- Tests: conversion behavior, fallback rule, mix count validation, DURATION=nights; existing suites stay green.

Explicitly OUT of CORE-1: supplier checklist (Batch 2), constructor/QB flow (Batch 1), Final Itinerary render (Batch 4), any header-recompute logic (Batch 3). Rhythm as проверено: local branch → tests/lint/build → staging apply + smoke → protected PR (each its own order).

## 10. Final verdict

**READY_FOR_FIRST_CORE_LOGIC_IMPLEMENTATION_ORDER.**

## 11. Next recommendation

Owner answers §8 (three one-liners), then issues the next order: **“P2-CORE-1 — implementation branch (Batch 0: reservation truth fields + card + conversion)”** with the §9 scope, local-only first per the established B1→B2→B3 rhythm. Light Alpha testing (catalogues/settings/partners/pricing) may continue meanwhile; deep Phase B/C testing resumes after Batches 0–2.

---
*Decision plan only. No code/tests/migrations; no production/staging/Supabase; nothing created. HARD STOP after commit.*
