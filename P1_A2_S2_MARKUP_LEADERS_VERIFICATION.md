# P1-A2/S2 — Quotation Commercial Defaults (Markup Ladder + Leaders): Verification Report

**Date:** 2 July 2026 · **Result:** ✅ **PASS** — all acceptance criteria met.
**No secret value appears anywhere in this file or in any artifact of this batch.**

---

## 1. Environment & git state

| Item | Value |
|---|---|
| Branch | `p0-implementation` · latest commit before work `b7902c1` |
| Modified (uncommitted) | `lib/settings/config.ts` (+62: leaders/tiers sections, DEMO-equal fallbacks, coercers, `leadersToRows`) · `config.test.ts` (+73: 6 new tests) · `settings/actions.ts` (+33: `saveCommercialDefaults`) · `settings/SettingsClient.tsx` (+4) · `quote/page.tsx` (+3) · `quote/QuoteClient.tsx` (+14/−…: blank-quote tiers/leaders seed) |
| New (untracked) | `settings/CommercialDefaultsManager.tsx` · this report |
| **Guard diff (must-be-empty — confirmed)** | `lib/pricing/*`, `lib/rates/*`, `lib/quote/*`, `lib/reservation/**`, `app/reservations/**` — **zero diff** (engine math, resolver, hotel options, conversion, sales-itinerary rendering untouched) |
| Migration / production / dependency / commit | **No / untouched / No / nothing committed** |

## 2. Owner decisions applied (Q1–Q10)

Q1 leaders + ladder, **no markupPresets** ✔ · Q2 DEMO_INPUT values as fallback **and** seeded staging config (exact 4 tiers) ✔ · Q3 leaders = 1 ✔ · Q4 blank new quotes only — saved/loaded quotes, templates, version-saves, reservations, old docs never reseeded ✔ · Q5 vehicles sedan/sprinter/midi/bus only ✔ · Q6 add/remove rows, min 1 / max 10 ✔ · Q7 pct 0–100 ✔ · Q8 `pp` editable ✔ · Q9 Reset-to-built-in button ✔ · Q10 separate batch, A3/A4/A5 untouched ✔.

## 3. Config shape & validation implemented

`quoteDefaults.leaders` (int 0–10, missing/invalid → 1 — **incl. a real bug caught by the new test:** `null` was coercing to 0 leaders via `Number(null)=0`; fixed to fall back to 1) · `quoteDefaults.tiers` (engine field names `{pax, veh, pct, pp, note?}`; pax int 1–500, veh ∈ VEH_CAP, pct 0–100, pp 0–10000, note trim ≤60; invalid rows dropped; >10 truncated in order; empty set → built-in DEMO ladder). `fxDefaults` / `validityDays` / `documentDefaults` / unknown future keys untouched by parse and by the action merge; input never mutated.

## 4. Settings UI

Card "Quotation commercial defaults": leaders input (0–10) · tier rows (label/pax/vehicle/markup %/markup pp, ✕ remove disabled at 1 row, "+ tier" until 10) · **Reset to built-in defaults** (restores DEMO ladder + leaders 1 locally, save applies) · Save (admin/master only; server action guard + RLS; fieldset read-only otherwise) · helper text: seeds new quotations only, markup values internal.

## 5. Pricing verification (live, staging)

| Check | Result |
|---|---|
| Config seeded with DEMO-equal ladder → new blank quote tiers/leaders | seeded exactly (40/11 bus, 30/12 bus, 10/17 Sprinter, 10/16 Midi-bus; leaders 1) |
| **New-quote prices under DEMO-equal config** | **461.03 / 505.06 / 720.45 / 766.49 — identical to the pre-S2 baseline** (matches P1-C and A1 captures) |
| **Intentional flip** tier1 pct 11→25 (SQL) | new quote showed pct 25 and tier-1 price **519.18**; tiers 2–4 prices unchanged — reprice affects only the changed tier of NEW quotes |
| Loaded quote (AUDIT-P01) during the flip | frozen tiers 40/11… and frozen prices 543.69/589.70/819.14/864.34 — unchanged |
| Template (`Azerbaijan 4N Classic (AUDIT)`) | its own snapshot tiers; not reseeded |
| Sales Itinerary (saved quote) during the flip | frozen printed prices 672/721/970/1,014 — unchanged |
| **Restore** pct → 11 (SQL + SELECT) | config verified restored; new-quote prices back to 461.03/… baseline |
| Unit regression | `parse({})` tiers deep-equal `DEMO_INPUT.tiers`, `leadersToRows(1)` deep-equal `DEMO_INPUT.leaders`, plus engine-level `netCost`/`sell` equality |

## 6. Tests & build & lint

`npm test` ✅ **361 passed / 44 files** (baseline 355 + **6 new**: deep-equality regression incl. engine output, leaders bounds (0/10 accepted; −1/11/2.5/junk/null→1), ladder parse+note caps, invalid-row dropping/all-invalid fallback, >10 truncation+order, cross-section isolation+immutability). `npm run build` ✅ (re-run after the coercion fix). `npm run lint` ✅ PASS.

## 7. Role / security

Admin/master-only at three layers (UI fieldset, `saveCommercialDefaults` server guard, RLS 0019); Regular live check: inputs `:disabled`, Save absent, Reset visible-but-disabled-context. Ladder values are internal (Settings + builder only — unchanged exposure class); client documents keep printing frozen snapshot sale prices; no supplier cost/net/margin/profit/P&L/AP/commission surface added. No production access.

## 8. Browser QA & screenshots (staging; Regular session — standing admin-cookie note)

`settings_commercial_defaults_p1a2_s2.png` (seeded section) · `settings_commercial_defaults_saved_p1a2_s2.png` (post-restore state) · `quote_commercial_seed_p1a2_s2.png` (new quote seeded, baseline prices) · `quote_commercial_pricing_flip_p1a2_s2.png` (tier1 25% → 519.18). Save/refresh persistence via SQL round-trip (admin click path pending fresh cookies — accepted note carried from A1/S1); reset button present; all temporary flips restored and verified.

## 9. Fixture changes (recorded)

`tenant_settings.config.quoteDefaults` extended with Q2 leaders/tiers (intended production-shaped data). Temporary flip pct 11→25→**11 restored** (SELECT-verified). Nothing else changed; nothing deleted.

## 10. Acceptance checklist

- [x] parse({}) deep-equals DEMO ladder + leaders behavior (unit + engine-level)
- [x] Configured ladder/leaders seed blank new quotes; per-quote edits unchanged
- [x] Loaded quotes / templates / docs never reseeded (live-verified during the flip)
- [x] Empty/DEMO-equal config → prices identical to pre-S2 baseline (live)
- [x] Intentional pct change reprices ONLY new blank quotes (live flip/restore, recorded)
- [x] Action merge preserves fxDefaults / validityDays / documentDefaults / future keys
- [x] Validation bounds server-side; invalid rows dropped; 1–10 tiers; ≤60-char labels; leaders 0–10
- [x] Reset-to-built-in button implemented (Q9)
- [x] Admin/master-only (3 layers); Regular read-only verified
- [x] 361/361 tests + build + lint green; guard paths zero diff
- [x] 4 screenshots; flips restored; no migration; production untouched; no dependency; nothing committed; A3/A4/A5 not started

## 11. Git diff summary (uncommitted)

```
 M lib/settings/config.ts          | 62 ++++++++++++--
 M lib/settings/config.test.ts     | 73 +++++++++++++++-
 M app/settings/actions.ts         | 33 +++++++-
 M app/settings/SettingsClient.tsx |  4 +
 M app/quote/page.tsx              |  3 +-
 M app/quote/QuoteClient.tsx       | 14 ++--
 ?? app/settings/CommercialDefaultsManager.tsx (new)
 6 files changed, 180 insertions(+), 9 deletions(-)  (tracked)
 Guard paths (pricing/rates/quote-libs/reservations): zero diff.
```

*S2 complete. Nothing committed. A3/A4/A5 not started. Awaiting owner/auditor review.*
