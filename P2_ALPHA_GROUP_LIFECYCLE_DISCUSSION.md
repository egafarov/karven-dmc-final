# P2 — Alpha Group Lifecycle Discussion (quote tiers → live reservation → invoice)

**Date:** 9 July 2026 · Risk tier: **GREEN — product-logic memo only, nothing implemented** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict — with one important alignment note. The project brief fixes the reservation status machine (**Option / Confirmed / In Operation / Completed / Cancelled / Archived**) and it is wired into code, RLS phase gates and auto-archive. This memo therefore proposes the group lifecycle as **orthogonal operational dimensions on top of** that machine, not as a replacement. Everything else builds on already-existing machinery (reservation holds with release deadlines, travelers/Rooming List documents, supplier cost lines) rather than inventing parallel structures. Nothing is implemented in this step.

## 2. Problem summary

AQA-019 ("where did 40+1 FOC come from?") is not just a display bug. The card shows the **first/default quote tier** because the system currently has **no concept of what the group actually is** between "quote sent" and "final invoice": no selected tier, no expected pax, no held-rooms picture, no rooming state, no supplier readiness. Without these, realistic Alpha testing of the operational half of the product (Phases B/C of the QA protocol) cannot go deep: every screen after conversion shows commercial guesses instead of operational truth.

## 3. Real-world workflow (owner's DMC practice)

1. **Quote / Sales Itinerary:** we calculate and send a proposal with several pax tiers (40+1, 35+1, 30+1, 25+1, 20+1, 15+1, 10+1×2 transport variants). These are **price options**, not a group size.
2. **Partner interest / initial booking:** partner picks dates (sometimes flights) and says e.g. "I plan ~35 pax, rooming unknown". We estimate rooms from experience (e.g. ~35 pax → block ~20 TWN) and tell the partner what we hold.
3. **Sales / adjustment:** partner sells; expected pax and the room block move up/down several times; we track the block, release deadlines and notes.
4. **Rooming received:** partner closes sales and sends the rooming/name list — exact pax, who-with-whom, final room mix (SNGL/DBL/TWN/DBL+EXB…). Unsold blocked rooms are released back to the hotel (normally without no-show penalties since the group itself stands).
5. **Supplier finalization:** hotels, restaurants+menus, guides, transport, per country (AZ/GE/AM); guests allocated to rooms; rooming sent to hotels.
6. **Ready:** when all services are confirmed, the system should say so — then Final Itinerary and Invoice go out.

## 4. Proposed lifecycle statuses

**Keep the main status machine untouched** (commercial/legal state): Option → Confirmed → In Operation → Completed (+ Cancelled, Archived). Add two light **operational dimensions**:

| Dimension | Values | Nature |
|---|---|---|
| **Sales stage** (commercial progress) | Quote sent → Partner interested → Rooms held / on sale → Adjusting → Rooming received → Sales closed | Optional, manual, informational — helps the office see where the group is |
| **Supplier readiness** (operational progress) | Pending → Partial → Confirmed | **Derived** from the supplier checklist (§10), not typed by hand |
| **Doc/finance readiness** | Ready for Final Itinerary · Ready for Invoice | **Derived**: rooming received + suppliers confirmed (invoice draft is always allowed; *sending* stays behind the existing guard + later explicit workflow) |

Mapping guidance: "Reservation opened / rooms held / on sale / adjusting / rooming received" all normally live under main status **Option** or **Confirmed**; "suppliers pending/confirmed" under **Confirmed**. This avoids a second competing status machine — the main one stays the single source of truth for money/phase logic.

## 5. Proposed reservation data fields

**Quote-side (frozen at conversion):** `selected_tier_label` (e.g. "35+1 FOC · midi-bus"), `selected_tier_pax` + FOC, source quote id + version (already exists as snapshot/source link).

**Sales expectation (editable):** `expected_pax` (int), `expected_foc` (int, default from tier rule later), `expected_pax_note` (free text: "partner aims 35, min 30"), `sales_stage` (§4).

**Hotel block (Alpha-simple, see §8):** `held_rooms_summary` (structured-lite: qty + room type + hotel/city + note, e.g. "20 TWN · Hilton Baku 17–20 Jul"), `release_deadline` (**already exists** on reservation holds — reuse, do not duplicate), `block_adjustment_log` (append-only notes with date/author), `released_rooms_note`.

**Rooming:** `rooming_status`: not received / partial / received / sent to hotel; `actual_pax` (int), `actual_foc`; `actual_room_mix` counts: SNGL / DBL / TWN / DBL+EXB / TRPL / other (NB: per the standing TRPL-vs-DBL+EXB rule, TRPL is sold at DBL PP while DBL+EXB is a cost-side distinction — keep both countable); rooming file/table and passenger names = later (travelers module already exists; **no real personal data during Alpha**).

**Supplier readiness:** per-category confirmation flags — hotels, transport, guides, restaurants/menus (+ optional per-country split AZ/GE/AM for multi-country tours); each flag: pending/confirmed + note.

**Finalization (derived):** `ready_for_final_itinerary`, `ready_for_invoice` (computed, shown as badges; invoice *draft* allowed anytime; invoice *sending* unchanged — guard + explicit later workflow).

## 6. Reservation card display (Alpha)

```
Quoted tier:      35+1 FOC (midi-bus)        ← only if explicitly selected, else "—  (not selected)"
Expected pax:     35        Expected FOC: 1
Held rooms:       20 TWN · Hilton Baku · release 05 Aug
Rooming:          Not received
Actual pax:       —         Actual rooms: —
Suppliers:        Partial (hotel ✓ · transport ✓ · guide — · restaurants —)
Ready:            Final Itinerary ✗ · Invoice ✗
```

**Explicit rule: the card must NOT auto-show the first/default quote tier.** If nothing was selected, show "PAX: — (not selected)" — never a silent 40+1. Documents (Voucher/Rooming/Guide sheet) should use `actual_pax` when present, else `expected_pax`, else show a visible placeholder — never a tier guess.

## 7. Quote → reservation conversion

- **Option A** — require choosing one quoted tier at conversion. Clean data, but blocks the real case "partner books before pax is known".
- **Option B** — convert without a tier; card shows "PAX not selected". Honest, zero friction, matches real life.
- **Option C** — expected pax entered manually after conversion.

**Recommendation (Alpha MVP): B + C, with an optional tier picker = soft-A.** The conversion dialog offers the tier list ("what does the partner seem to be buying?") but allows Skip; after conversion `expected_pax` is editable on the card. Choosing a tier later (when it becomes clear) must also be possible. Nothing is ever auto-selected.

## 8. Room block logic

- **Alpha MVP:** one structured-lite summary field (qty + type + hotel + note) **plus** the existing hold/release-deadline mechanism (already built, with the 4-day reminder) **plus** an append-only adjustment log (date + change + who). This covers "we hold 20 TWN, deadline X, partner asked +5" honestly with tiny code.
- **Beta:** per-hotel/per-date room-block table (linked to accommodation rows and allotments), quantitative release tracking (blocked → adjusted → released → picked-up), automatic deadline derivation from hotel confirmations (ties into the existing group-option-release logic).

## 9. Rooming logic

- **Alpha MVP:** `rooming_status` + counts only (`actual_pax`, room-mix counters). No names. This is enough for the card, documents fallback logic and P&L sanity.
- **Beta:** full rooming table reusing the existing travelers module (names, who-with-whom, room assignment), Excel/Word import (the planned AI name-list reader fits here), hotel rooming export per property, and "sent to hotel" tracking per hotel.

## 10. Supplier confirmation logic

- **Alpha MVP:** a manual **checklist** on the reservation: hotels / transport / guides / restaurants+menus (optionally per country). All checked → readiness = Confirmed; some → Partial. Simple, visible, testable.
- **Beta:** per-service flags on itinerary/service rows; later tie to supplier **cost lines** (a confirmed service should have a cost line — closing the loop with AQA-020/021 and the Cost Sheet/Reconciliation concept).

## 11. Impact on existing Day 01 issues

- **AQA-019** — resolved by §6/§7: card shows selected/expected/actual, never the first tier.
- **AQA-016** — hotel-option price tables are quote-side *commercial options*; the selected tier (+ hotel option) at conversion is exactly what fixes the reservation's commercial reference.
- **AQA-020** — P&L margin stops being misleading when readiness/cost-drafting is visible: "suppliers partial, 0 cost lines" explains a 100% margin.
- **AQA-021** — the supplier checklist naturally prompts "Draft from quotation" for cost lines; investigation of the dead buttons stays in Batch F.
- **Future rooming / Final Itinerary / Voucher / Invoice** — all consume `actual_*` fields; the deferred first-live-invoice precheck later rides on "Ready for invoice".

## 12. Implementation slicing proposal (NOT now)

- **Slice 1:** data model + UI fields — selected tier, expected pax/FOC/note, held-rooms summary, rooming status + counts (migration + card form).
- **Slice 2:** conversion behavior — optional tier picker, "PAX not selected" state, later tier selection.
- **Slice 3:** reservation card display block (§6) incl. document pax-fallback rule.
- **Slice 4:** room-block adjustment log + released-rooms note (reusing hold deadline).
- **Slice 5:** supplier readiness checklist + derived Ready badges.
- **Later (Beta):** full rooming table/import/export, per-date block table, cost-line linkage.

Slices 1–3 pair naturally with Day-01 **Batch B/C**; 5 pairs with Batch F.

## 13. Decisions needed from owner

**Blocking before coding:**
1. Approve the two-axis model (main status untouched + sales stage + derived readiness) — §4.
2. Approve conversion rule soft-A/B+C (optional tier picker, never auto-selected) — §7.
3. Confirm the card field set and their exact English labels — §6.
4. Confirm room-mix categories to count: SNGL / DBL / TWN / DBL+EXB / TRPL / Other — §5 (incl. TRPL shown separately).

**Can decide during implementation:** held-rooms format (one summary line vs qty+type rows); which sales-stage names appear in the dropdown; per-country split of the supplier checklist on multi-country tours; where the adjustment log lives on the card.

**Can defer to Beta:** full rooming table/import/export; per-hotel/per-date block table; automatic readiness from cost lines; hotel rooming export.

## 14. Recommended verdict

**READY_FOR_OWNER_DECISION.**

## 15. Next recommendation

Owner reviews this memo and answers §13 (the four blocking items are enough — one line each). Then decide: make **Group Lifecycle Slices 1–3 the first real fix batch** (merged with Day-01 Batch B/C) before continuing deep Alpha testing — recommended, because Phases B/C of testing keep hitting this gap — or continue Day 02 testing first and batch it after 2–3 daily files as originally planned. Either path is safe; no implementation until the explicit order.

---
*Discussion memo only. No code/tests/migrations; no production/staging/Supabase; nothing created. HARD STOP after commit.*
