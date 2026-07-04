# P1-A2/S2 — Quotation Commercial Defaults (Markup Ladder + Leaders): Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented, no migration needed or created.**
**Branch:** `p0-implementation` (latest `b7902c1`, tracked clean).
**Inputs:** live inspection (this session) of `DEMO_INPUT` (`app/pricing/demoInput.ts`), `QuoteClient.tsx` seed paths (tiers/leaders/fx/validity), `lib/pricing/engine` types (`Tier`, `Leader`, `VEH_CAP`), `lib/settings/config.ts(+tests)` (A1/S1), settings managers/actions, save/template/version paths, guard-path test suites (355 baseline).

---

## 1. Executive summary

S2 moves the last hardcoded commercial defaults — the **pricing-tier ladder** and the **leader/FOC count** — into `tenant_settings.config`, seeding **blank NEW quotations only**. It is pricing-sensitive by design: tiers carry markup % and vehicle choice, and the leader count feeds FOC distribution and vehicle-capacity checks — configured values will (intentionally, per your Q2) change the prices of NEW quotes. The engine math itself is untouched; only its **inputs'** initial values become configurable. **No migration** (config JSONB from A1). Empty config = byte-for-byte current pricing (regression-guarded). Ready to implement after §14 answers.

## 2. Current state (exact values from code)

- **Tiers (hardcoded `DEMO_INPUT.tiers`, engine field names `{pax, veh, pct, pp, note?}`):**
  1. `{pax: 40, veh: "bus", pct: 11, pp: 0}` — no note (screen shows "From 40 paying pax" derived at doc level)
  2. `{pax: 30, veh: "bus", pct: 12, pp: 0}` — no note
  3. `{pax: 10, veh: "sprinter", pct: 17, pp: 0, note: "Sprinter"}`
  4. `{pax: 10, veh: "midi", pct: 16, pp: 0, note: "Midi-bus"}`
  — `note` = the tier **label** (free text, e.g. "23+1 FOC"); `pp` = fixed markup **per person in sale currency** (all currently 0); `pct` = markup %.
- **Leaders/FOC:** `DEMO_INPUT.leaders = [{cost: null}]` → **1 tour leader**. Affects pricing: FOC cost distribution over paying pax + capacity check `pax + leaders.length > VEH_CAP[veh]`. The builder's "Leaders/TL" control edits the count per quote.
- **Vehicles:** allowed keys `sedan | sprinter | midi | bus` (`VEHS`/`VEH_CAP`); per-tier choice; vehicle **costs** come from `DEMO_INPUT.veh` (NOT in S2 — stays hardcoded, catalogue-domain later).
- **Persistence:** tiers/leaders live **in the snapshot**; `parseSnapshot` coerces them; loaded quotes/templates initialize from `init.tiers/init.leaders` (never from defaults); version-save freezes on-screen values; reservations copy the snapshot. Only the `!init` (blank new quote) branch uses `DEMO_INPUT` — the exact branch A1 (fx) and S1 (validity) already made config-driven.
- **Pricing-affecting:** pax, veh, pct, pp, leaders count. **Label-only:** `note`.

## 3. Proposed S2 scope

| Part | Detail |
|---|---|
| **quoteDefaults.leaders** | int 0–10 (fallback 1). Seeds N `[{cost:null}]` rows for blank new quotes. |
| **quoteDefaults.tiers** | ladder of 1–10 rows `{pax, veh, pct, pp, note}` (fallback = the 4 demo tiers above). Seeds the tier table for blank new quotes. |
| **markupPresets** | **NOT recommended** — the ladder already encodes the markup policy; a separate presets list is over-engineering (Q-decision if you disagree). |
| Validation/coercion | §9; invalid rows **dropped**, empty result → fallback (same philosophy as S1 doc lines). |
| Settings UI | §8 — one compact "Quotation commercial defaults" card. |
| Seeding | `!init` branch only; per-quote editing unchanged. |
| Out of scope | vehicle costs, service lines/combos, engine child-policy %, pricing formulas, templates behavior, S1 keys, A3/A4/A5. |
| Files | `lib/settings/config.ts(+tests)`, `settings/actions.ts` (extend or sibling action `saveCommercialDefaults`), new `settings/CommercialDefaultsManager.tsx`, `SettingsClient/page` wiring, `quote/page.tsx` (pass values), `QuoteClient.tsx` (two seed lines). |
| Migration | **No.** Pricing risk: medium-by-design (§7/§13). Snapshot risk: low (proven pattern). Role risk: low (existing 3-layer gate). |
| Rollback | one revert; config keys inert. |

## 4. Proposed config shape (additive; matches real engine field names)

```json
{
  "fxDefaults": { ... },                          // A1 — untouched
  "quoteDefaults": {
    "validityDays": 30,                            // S1 — untouched
    "leaders": 1,                                  // S2
    "tiers": [                                     // S2 — engine field names, NOT renamed
      { "pax": 40, "veh": "bus",      "pct": 11, "pp": 0, "note": "" },
      { "pax": 30, "veh": "bus",      "pct": 12, "pp": 0, "note": "" },
      { "pax": 10, "veh": "sprinter", "pct": 17, "pp": 0, "note": "Sprinter" },
      { "pax": 10, "veh": "midi",     "pct": 16, "pp": 0, "note": "Midi-bus" }
    ]
  },
  "documentDefaults": { ... }                      // S1 — untouched
}
```
*(Deliberately `veh/pct/pp/note`, not `vehicle/markupPct/markupPpUsd/label` — zero mapping layer, tiers drop straight into the existing seed path and `coerceTier` semantics.)*

## 5. Default values proposal

Initial fallback **and** seeded staging values = the current hardcoded behavior (4 tiers exactly as §2, leaders = 1) so empty/new config preserves current prices to the cent. **No new commercial values invented** — your real ladder replaces these via Settings whenever you provide it (§14 Q-values or later, live).

## 6. Backward compatibility

Blank new quotes → config (fallback demo). Loaded quotes → `init.tiers/init.leaders`, never reseeded. Templates → their saved snapshot values (Q7 of S1 confirmed; the template path passes through `init`). Version-save → freezes on-screen values. Reservations → snapshot copy. Sales Itineraries → print snapshot `results` (frozen); S1 render-time texts unaffected by S2.

## 7. Pricing behavior

Changes pricing (intended): configured pct/pp/pax/veh/leaders on **new** quotes only. Must not change: engine formulas, resolver, FX behavior, existing quotes/templates/reservations, and **new quotes under empty config** (regression guard: seeded tiers/leaders deep-equal `DEMO_INPUT` ⇒ identical `results`). Per-quote edits override seeds exactly as today. Verification: unit deep-equality test + live before/after price capture with empty vs demo-equal config + the standing zero-diff git guard on `lib/pricing`/`lib/rates`/`lib/quote`.

## 8. Settings UI proposal

Card **"Quotation commercial defaults"** under "Quote & document defaults": leaders number input (0–10) with hint "tour leaders / FOC included in every new quote"; tier rows editor (columns: label(note), pax, vehicle select [sedan/sprinter/midi/bus], markup %, markup /pp USD; ✕ remove; "+ tier" until 10; min 1 row); helper text "Seeds NEW quotations only — saved quotes, templates and prices already sent are never changed. Markup values are internal."; optional **"Reset to built-in defaults"** button (recommended — restores the §5 ladder locally before save; §14 Q9); admin/master edit, `fieldset:disabled` read-only otherwise (same as A1/S1 managers).

## 9. Validation rules (server-side, mirrored in the parser)

leaders: integer 0–10 else 1 · tiers: array, valid rows 1–10 kept in order, extra truncated · per row: `pax` int 1–500 (else row dropped) · `veh` ∈ {sedan, sprinter, midi, bus} (else dropped) · `pct` finite 0–100 (else dropped) · `pp` finite 0–10000 (else dropped) · `note` trimmed ≤60 chars (bad → "") · **invalid rows dropped, not rejected** (recommended: consistent with S1/A1 tolerance; the UI still shows what was actually saved after refresh) · empty valid set → fallback ladder · action merges only `quoteDefaults.leaders/tiers`, preserving `validityDays`, `fxDefaults`, `documentDefaults` and unknown future keys · input never mutated.

## 10. Security / roles

`saveCommercialDefaults` guarded admin/master **server-side** (+ RLS 0019; UI disabling is presentation only). Ladder = internal margin policy: lives only in Settings (admin/master page) and the builder (which already shows margins to its users today — unchanged exposure). Client documents keep printing snapshot sale prices only — no cost/net/margin/profit/P&L/AP/commission anywhere new. No production access.

## 11. Tests

Parser: leaders bounds (−1/0/10/11/junk), tier row coercion (each invalid field drops the row), truncation >10, empty→fallback, order preserved, input immutability, unknown keys tolerated. **Regression: parse({}) tiers/leaders deep-equal `DEMO_INPUT.tiers`/`[{cost:null}]`** (byte-for-byte pricing guarantee). Action: merge preserves fxDefaults + validityDays + documentDefaults + future keys (fixture round-trip). Seed: blank-quote branch uses config; `init` branch ignores it (loaded quote/template protection). Existing 355 tests green; engine tests untouched.

## 12. Browser QA plan (staging)

`settings_commercial_defaults_p1a2_s2.png` (section, admin/master values) · save/refresh round-trip (SQL-verified as in A1/S1; admin click pending fresh cookies) · new blank quote: configured leaders/tiers appear; **prices equal current values while config = demo ladder**, then flip one pct via SQL → new quote reprices, reopened AUDIT-P01/P1C quotes unchanged → restore · template open (`Azerbaijan 4N Classic (AUDIT)`) → its own tiers, not config · Regular read-only check · Sales Itinerary of a saved quote → prices unchanged. All fixture flips restored and recorded.

## 13. Risks & mitigation

**Pricing: medium-by-design** — configured values reprice new quotes (the feature); mitigated by demo-equal fallback + deep-equality regression test + live flip/restore proof. **Snapshot: low** — third use of the proven `!init` seed pattern. **UI complexity: low-medium** — tier rows editor is the busiest Settings widget yet; mitigated by reusing the FX-rows pattern + reset button. **Role/security: low** — existing 3-layer gate. **Rollback: low** — one commit, inert config keys.

## 14. Owner decisions required before implementation

1. **Q1:** Confirm S2 = leaders + tier ladder together (recommended), and **no separate markupPresets** (§3).
2. **Q2:** Confirm current hardcoded 4-tier ladder + leaders=1 as the initial fallback/seeded values (§5) — your real ladder can replace them later via Settings.
3. **Q3:** Leaders default stays **1** — confirm.
4. **Q4:** Configured defaults affect **blank new quotes only** (not templates/saved quotes) — confirm.
5. **Q5:** Vehicle choices for tier defaults = existing four (sedan/sprinter/midi/bus) — confirm.
6. **Q6:** Staff (admin/master) may **add/remove** tier rows (1–10), not just edit — confirm.
7. **Q7:** markupPct allowed range 0–100 — confirm (or a narrower business range, e.g. 0–50?).
8. **Q8:** Keep `pp` (fixed markup per person, USD/sale-ccy) editable in the ladder (recommended — the builder supports it) or hide it (always 0)?
9. **Q9:** Include the "Reset to built-in defaults" button — yes (recommended)?
10. **Q10:** S2 committed separately from A3/A4/A5 (standing batch discipline) — confirm.

## 15. Recommended implementation order

**S2.1** parser + fallbacks + tests (incl. the deep-equality regression) → **S2.2** save action + Settings UI → **S2.3** blank-quote seed (two lines in `QuoteClient`) → **S2.4** regression + browser QA + report. Rationale: the regression guard exists **before** any seed line changes, so every later step is verified against it; each step is independently revertible.

## 16. Acceptance checklist (pre-commit gate)

- [ ] parse({}) → tiers deep-equal DEMO ladder, leaders=1 (regression test green)
- [ ] Configured ladder/leaders seed blank new quotes; per-quote edits still override
- [ ] Loaded quotes/templates/version-saves never reseeded (tests + live check)
- [ ] Empty-config new-quote prices identical to today (live capture)
- [ ] Configured pct change reprices ONLY new quotes (live flip/restore, recorded)
- [ ] Action merge preserves fxDefaults/validityDays/documentDefaults/future keys
- [ ] Admin/master-only editing (3 layers); Regular read-only verified
- [ ] Validation bounds enforced server-side; invalid rows dropped; ≤10 tiers; ≤60-char labels
- [ ] 355-baseline + new tests green; build + lint green; guard paths zero diff
- [ ] Screenshots captured; fixture flips restored; no migration; production untouched; no dependency; nothing committed

## 17. Final recommendation

S2 is **ready after your §14 answers** (minimum: Q1–Q4; Q7/Q8 have recommended defaults). **Migration: NOT needed.** Pricing risk **acceptable** — intentional for new quotes, regression-guarded for everything else. Approve next: §14 answers → S2 implementation (order §15) → stop → review; then A4 per the approved A-sequence.

---

**HARD STOP.** Plan only — no code, no migration, no dependency, no commit, production untouched. A3/A4/A5 not started. Awaiting owner/auditor review.
