# P2.1B-3 — FX + Commercial + Quote Defaults Report (incl. owner-review fixes)

**Date:** 8 July 2026 · Risk tier: **RED — production Settings write** · Session: Fable (no model switch)

---

## 1. Conflict check

No conflict. This records P2.1B-3 (FX + commercial + quote-document defaults) and the owner's follow-up decisions on Leaders/FOC and child policy. The FX direction requirement, markup, validity and child-policy handling all align with the merged P2.1B plan and prior owner inputs.

## 2. Preflight

- Git: branch `p0-implementation`, tracked tree clean, HEAD `9ecd45b`, ahead 0 / behind 0, no locks.
- Production app only (`https://www.karvensoft.com`); no staging.
- State consistent with P2.1B-2: 3 brands exist, AZ brand default; bank/requisites fields not opened.
- No SQL; verification via UI reload + read-only source inspection (reading code, not the database).

## 3. FX values saved (verified after reload)

FX direction confirmed: **units per USD** (section labeled "FX DEFAULTS (UNITS PER USD)"; e.g. 1 USD = 1.70 AZN — not inverted).

| Currency | Rate (units per USD) | Saved |
|---|---|---|
| USD | 1 | auto (always 1) |
| AZN | 1.70 | ✓ |
| GEL | 2.70 | ✓ |
| AMD | 360 | ✓ |
| EUR | 0.87 | ✓ |

## 4. Markup tiers

All 4 default pricing tiers set to **10%** (were 11 / 12 / 17 / 16). Verified after reload.

## 5. Quote validity

**21 days** (was 30). Verified after reload.

## 6. Leaders/FOC result — NOT SUPPORTED by current UI

Owner's intended rule: **0 tour leaders/FOC below 10 pax; 1 at 10 pax and above.**

**This rule cannot be implemented in the current UI, for two independent reasons (confirmed in UI and source, read-only):**

1. **No pax-threshold logic.** "LEADERS / FOC DEFAULT (0–10)" is a single flat count that seeds every new quote; the pricing engine stores `leaders` as a flat array with no group-size condition. There is no mechanism to make the default depend on pax.
2. **Flat 0 cannot even be saved (falsy-zero bug).** The config model *permits* 0 (`LEADERS_MIN = 0`; the parser `coerceLeaders(0)` returns 0), but the **save path treats 0 as empty** and drops it, so on reload it is re-parsed as `DEFAULT_LEADERS = 1`. I attempted a flat **0** (and, in P2.1B-3, blank) and saved; each time it **reverted to 1** after reload. The field is effectively stuck at **1** and cannot be lowered via the UI.

Per the owner's instruction ("if not supported, do not save a misleading value; report the limitation; recommend a code slice"), I did **not** force a misleading value. The field currently shows **1** because the UI will not persist anything lower. **Recommended app-code slice:** (a) fix the falsy-zero save so a flat 0 persists, and (b) add conditional Leaders/FOC logic (0 below 10 pax, 1 at ≥10 pax).

## 7. Child (CHD) policy result — kept as already set

Per the owner ("keep the company/default CHD policy as already written/decided; do not rewrite; do not invent a new structure"), the child policy was **left unchanged** and not rewritten in this step. It currently holds the wording set in P2.1B-1b/B-3:

- Children 3–11 years, sharing parents' room with an extra bed: 10% discount.
- Children 3–11 years, sharing parents' room without an extra bed: 20% discount.
- From 11 years: charged as an adult.

**Open confirmation (not changed):** "company/default CHD policy" is slightly ambiguous — it could mean this current wording (entered in B-3) or the *original* built-in default that preceded B-3 ("Children 0–2 free; 3–10 reduced; from 11 adult"). Also noted earlier: the age-11 boundary appears in both the child band (3–11) and adult (11+), and infants 0–2 are not mentioned in the current wording. I did **not** change anything; please confirm the intended final wording (and whether to re-add an infants 0–2 line).

## 8. Package excludes

Unchanged (International & domestic flights; Visa fees & insurance; Personal expenses/tips; Optional tours) and confirmed **editable** (textarea).

## 9. Confirmations / no-touch areas

- No brands touched; no bank/requisites opened or printed (tenant bank left empty; brand forms never opened).
- No offices touched; no numbering touched (patterns still the built-in defaults).
- No quotation / reservation / invoice / payment / user / partner / traveler created.
- No SQL, no Supabase settings change, no code/tests/CI/RLS/package/.gitignore changes, no migrations. (One read-only source inspection was used to determine the Leaders/FOC behavior.)
- No bank values, IBANs, passwords, hashes, tokens, or secrets printed.

## 10. Owner-review resolution (08 Jul 2026)

Owner reviewed this report and resolved both open items:

1. **Leaders/FOC** — Owner confirms the current UI cannot support the intended rule (0 FOC below 10 pax; 1 FOC at 10 pax and above). This must **not** be approximated with the flat field, and a flat **1 must not be silently accepted** as the business rule. Recorded as a **known limitation**, carried forward to a future app-code slice: (a) fix the falsy-zero save bug so 0 can persist; (b) add conditional FOC logic (0 below 10 pax, 1 at 10+ pax). No production value is treated as the rule in the meantime.

2. **Child (CHD) policy** — Owner: leave the current company/default CHD wording **unchanged for now**; do not rewrite it in this step. Recorded that the **final CHD wording must be confirmed before Beta**, because the current wording has an age-boundary ambiguity (child band 3–11 vs adult 11+, and infants 0–2 unaddressed).

## 11. Final verdict

**SAFE_TO_CONTINUE_P2_1B_4.**

Core defaults are saved and verified (FX units-per-USD; markup 10%; validity 21 days; child policy retained; package excludes editable). The two previously-open items are now owner-resolved: the Leaders/FOC rule is a recorded known limitation for a future code slice, and the CHD wording is intentionally deferred to a pre-Beta confirmation. Nothing blocks continuing.

## 12. Next recommendation

**P2.1B-4 — numbering review** (separate RED order). Bundle the Leaders/FOC code slice (falsy-zero fix + conditional pax-threshold logic) with the earlier-identified tagline/contact `DEFAULT_BRAND` fallback fix, office-sleeping behavior, the pre-Beta CHD-wording confirmation, and P2.1C partner invoice numbering into one app-code slice.

---
*P2.1B-3 recorded and owner-review-closed (verdict SAFE_TO_CONTINUE_P2_1B_4). No SQL/Supabase/code/migration changes; no secrets. HARD STOP after commit.*
