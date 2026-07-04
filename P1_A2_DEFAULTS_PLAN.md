# P1-A2 — Settings Production Defaults (beyond FX): Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented, no migration created or needed.**
**Branch:** `p0-implementation` (latest `f0ea38d`, tracked clean).
**Inputs:** live inspection of the A1 stack (`lib/settings/config.ts(+tests)`, `FxDefaultsManager`, `settings/actions|page`, `quote/page|QuoteClient`, migration 0052), `DEMO_INPUT` (`app/pricing/demoInput.ts`), Sales Itinerary page, quote save/template/version paths, role guards.

---

## 1. Executive summary

A2 moves the remaining **hardcoded quotation/document defaults** into the A1 `tenant_settings.config` foundation: offer validity, markup-ladder/tier presets, leaders/FOC count, child-policy text and package-excludes text. **No migration is needed** — the `config jsonb` column from 0052 covers everything (config-safety check: the A1 parser tolerates unknown sections, and `saveFxDefaults` merges per-key, so new sections slot in without touching `fxDefaults`). One notable bug-level finding: the Sales Itinerary **ignores the quotation's own `valid_until`** and always prints `created_at + 14 days` — A2 fixes this properly. After your §13 answers, A2 is ready to implement in two small slices.

## 2. Current state (verified)

**Hardcoded today (all in code):**
- **Validity:** doc prints `created_at + 14d` (sales-itinerary page), even when the builder saved a `valid_until` (pipeline uses it for Expired status; the doc does not). Builder's "Valid until" field starts empty.
- **Markup ladder / tiers:** new quotes seed 4 demo tiers (40 bus 11% / 30 bus 12% / 10 sprinter 17% / 10 midi 16%) from `DEMO_INPUT.tiers`.
- **Leaders/FOC:** new quotes seed `[{cost:null}]` = 1 tour leader from `DEMO_INPUT.leaders`.
- **Child policy TEXT:** three hardcoded bullets on the Sales Itinerary (0–2 free / 3–10 reduced / 11+ adult).
- **Package excludes:** four hardcoded bullets (flights / visa+insurance / personal expenses / optional tours).
- **Also hardcoded but proposed OUT of A2:** engine `childPolicy` percentages (bed 10 / noBed 20 / adult 11 — **pricing math**), vehicle cost presets (`veh` 1100/1850/2300/3050), demo service `lines`/`combos` (supplier-cost presets — belong to catalogue work later).
- **Configurable since A1:** FX only.

**Frozen-snapshot rule:** tiers/leaders/FX live **in the snapshot** — saved quotes never change. Doc texts (validity/child policy/excludes) are **render-time**, not snapshot-frozen — today every old doc already shows the current hardcoded text; A2 keeps those semantics (decision Q8).

## 3. Proposed A2 scope — two slices

### Slice A2-S1 — Validity + document text defaults (no pricing surface)
| Item | Detail |
|---|---|
| **Validity default** | `quoteDefaults.validityDays` (fallback 14). Builder: "Valid until" pre-fills `startDate→today + validityDays` (still editable/clearable). Doc: prints **`q.valid_until` when set, else `created_at + validityDays`** — fixes the ignored-field finding. |
| **Child-policy text** | `documentDefaults.childPolicy: string[]` — Sales Itinerary bullets; empty config = current three lines. |
| **Package excludes** | `documentDefaults.packageExcludes: string[]` — excludes list; empty = current four lines. *(Includes stay derived from priced lines/nights — out of scope.)* |
| Business value | correct offer validity; company-standard client wording without code changes |
| Files | `lib/settings/config.ts(+tests)`, `settings/actions.ts` (one `saveConfigSection` or per-section action), new `settings/QuoteDefaultsManager.tsx` (or one combined "Quote & document defaults" section), `quote/QuoteClient.tsx` (validUntil pre-fill), `quotations/[id]/sales-itinerary/page.tsx` |
| Migration | **No** |
| Affects | validity: new quotes (+ doc fallback for all); texts: **all docs at render time** (same as today's hardcode — Q8) |
| Risks | document-text only; no pricing |
| Tests | parser sections; validity fallback chain (valid_until → config → 14); text fallback to current bullets; merge preserves fxDefaults |
| Smoke | set values in Settings → new quote pre-filled validity; doc shows configured texts + correct validity; old doc unchanged when config empty |
| Rollback | one revert; config keys inert |

### Slice A2-S2 — Markup ladder / tier presets + leaders (pricing-adjacent, new quotes only)
| Item | Detail |
|---|---|
| **Tier presets** | `quoteDefaults.tiers: [{pax,veh,pct,pp,note}]` — seeds the builder's tier table for **new quotes only** (validated: pax>0, veh in sedan/sprinter/midi/bus, pct/pp finite ≥0; junk → demo fallback). Fully editable per quote as today. |
| **Leaders/FOC** | `quoteDefaults.leaders: number` (0–5) — seeds N `{cost:null}` leader rows for new quotes. |
| Business value | your real markup policy pre-fills every offer; no more demo percentages |
| Files | config lib(+tests), Settings section rows-editor, `QuoteClient.tsx` (tiers/leaders seed, same pattern as A1 fx) |
| Migration | **No** |
| Affects | **new quotes only** — loaded snapshots keep frozen tiers/leaders (same guarantee as A1 FX, live-provable the same way) |
| Risks | pricing of NEW quotes changes by design when you set different pcts (Q2); engine math untouched — only inputs seeded. Regression guard: empty config ⇒ tiers/leaders identical to DEMO_INPUT ⇒ prices byte-identical |
| Tests | tier coercion; empty-config equality with DEMO tiers (pricing regression); leaders count bounds; snapshot-frozen check |
| Smoke | set ladder → new quote shows it + prices recompute from it; reopen old quote → frozen tiers/prices unchanged |
| Rollback | one revert; keys inert |

**Deferred (explicitly out of A2):** engine child-policy percentages (pricing math — later, with its own guard), vehicle cost presets and default service lines (catalogue-domain), package-includes derivation, per-brand texts.

## 4. Proposed config shape (additive; `fxDefaults` untouched)

```json
{
  "fxDefaults": { "USD": 1, "AZN": 1.7, "GEL": 2.7, "AMD": 387, "EUR": 0.92 },
  "quoteDefaults": {
    "validityDays": 14,
    "leaders": 1,
    "tiers": [ { "pax": 40, "veh": "bus", "pct": 11, "pp": 0, "note": "" } ]
  },
  "documentDefaults": {
    "childPolicy": ["Children 0–2 years: …", "…", "…"],
    "packageExcludes": ["International & domestic flights (unless stated)", "…"]
  }
}
```
Parser: extend `parseTenantConfig` with tolerant `quoteDefaults`/`documentDefaults` (junk-safe, length-capped strings, bounded numbers); **absent section = current hardcoded behavior** (the A1 rule). Save action: per-section merge like `saveFxDefaults` (each save replaces only its own key).

## 5. Backward compatibility

Old quotes: snapshots frozen — tiers/leaders/FX/prices never change; A1 pattern already live-proven. Doc texts: render-time now and after — old docs show current config text exactly as they show current hardcoded text today (Q8 confirms). Validity on old docs: quotes with `valid_until` finally print it (improvement); without it, `created_at + validityDays` (14 default = unchanged). New quotes: seeded, fully editable. Templates: snapshots carry tiers/leaders — template reuse keeps the template's values (defaults apply only to blank new quotes); Q7 confirms.

## 6. Settings UI proposal

One new section **"Quote & document defaults"** under FX defaults (same card style, same `fieldset disabled` read-only pattern): validity days (number 1–120) · leaders (0–5) · tier rows editor (pax/veh/pct/pp/note, add/remove — reuse the FX-manager row pattern) · child-policy lines (textarea, one per line, capped 300/line, ≤10 lines) · excludes lines (same). Admin/master only (UI + action guard + RLS, unchanged). Two sub-cards (S1 texts / S2 ladder) keep the page uncluttered.

## 7. Quote Builder behavior

New quotes: seed validity/tiers/leaders from config (fallback = today's demo values). Loaded quotes (`init` present): **never reseeded** — same branch that protects FX since A1. Per-quote editing unchanged; save/version freeze whatever is on screen. Pricing changes **only** for new quotes **only** when you configure different tier percentages (Q2 — that is the feature); empty config = current prices, guarded by test.

## 8. Document behavior

**Sales Itinerary:** affected (validity line, child-policy bullets, excludes bullets). **Invoice:** not affected (its notes/bank already come from brand — A2 adds nothing). **Voucher / Final Itinerary / Rooming / Guide Sheet:** not affected. **Reports/exports:** not affected.

## 9. Security / roles

All A2 values are commercial-internal (ladder) or client-facing text — **no supplier cost/net/margin/profit/P&L/AP/commission introduced anywhere**; the ladder (markup %) lives in Settings, already admin/master-gated at UI + server action + RLS (0019) — same exposure class as the builder's existing markup fields. Finance/Regular/Supervisor: read-only page view, no edit (server-enforced). No client document ever prints markup values.

## 10. Tests

Parser: sections coercion (junk/bounds/caps), absent-section defaults, unknown-future-keys tolerated. Actions: per-section merge preserves `fxDefaults` + other sections (fixture round-trip). Builder: empty-config seeds equal DEMO values (**pricing regression** — tier/leader equality ⇒ identical results); configured seeds applied; loaded-snapshot protection. Doc: validity chain (valid_until → config → 14); text fallbacks; formatting helper outputs contain no finance strings. Baseline 350 green.

## 11. Browser QA plan (staging)

`settings_defaults_p1a2.png` (section filled) · save + refresh round-trip · `quote_defaults_seed_p1a2.png` (new quote: validity pre-filled, configured tiers/leaders) · old-quote reopen: frozen tiers/prices (repeat A1's flip-and-restore proof on one tier pct) · `sales_itinerary_defaults_p1a2.png` (configured child policy/excludes/validity) · Regular user: section read-only, save absent. Admin click-path: pending fresh admin cookies (same note as A1) — action/SQL round-trip otherwise.

## 12. Risks

Migration: **none**. Pricing: **medium-by-design for S2** (new quotes reprice from your ladder — intended; empty-config regression-guarded); **zero for S1**. Document text: low (fallbacks = current wording; owner supplies text). Snapshot compatibility: low (A1-proven pattern). Role/security: low (existing gates, no new finance surface).

## 13. Owner decisions required

1. **Q1 — Scope split:** approve two slices S1 (validity+texts) → S2 (ladder+leaders)? Or S1 only for now?
2. **Q2 — Ladder effect:** confirm configured markup presets should reprice **new** quotes immediately (old ones frozen).
3. **Q3 — Default validity days:** value? (current behavior = 14).
4. **Q4 — Leaders default:** keep 1 tour leader (current) or another number?
5. **Q5 — Excludes text:** editable in A2-S1 (recommended) or stay hardcoded until later?
6. **Q6 — Child-policy text:** editable in A2-S1 (recommended)? Provide your standard wording (or start with the current three lines).
7. **Q7 — Templates:** defaults apply to **blank new quotes only**, templates keep their own saved values (recommended) — confirm.
8. **Q8 — Old docs & text:** confirm render-time semantics — all Sales Itineraries (old and new) print the **current** configured text, exactly as they print the current hardcoded text today. (Alternative — freezing text per quote — would need snapshot changes; not recommended in A2.)
9. **Q9 — Initial values:** provide ladder/texts with approval, or start config empty (= zero behavior change) and fill via Settings later.

## 14. Recommended first slice: **A2-S1 (validity + child policy + excludes)**

Safest useful start: zero pricing surface, fixes the real `valid_until`-ignored bug, delivers client-visible polish, and extends the config parser/UI patterns S2 will reuse.
**Acceptance checklist:** parser sections + merge tests green; builder pre-fills Valid-until from config (editable/clearable); doc validity = `valid_until` → config → 14 (all three cases verified); configured child-policy/excludes render, empty config = current wording byte-identical; fxDefaults untouched by saves; admin/master-only editing; 350-baseline + new tests green; build green; screenshots; nothing committed; no migration; production untouched.

## 15. Final recommendation

A2 is **ready after your §13 answers** (minimum: Q1 scope, Q3 validity days, Q8 render-time confirmation; texts/ladder values can arrive later — empty config changes nothing). **Migration: NOT needed.** Alpha testing continues in parallel safely. Approve next: §13 answers → A2-S1 implementation → stop → review; then S2.

---

**HARD STOP.** Plan only — no code, no migration, no dependency, no commit, production untouched. A3/A4/A5 not started. Awaiting owner/auditor review.
