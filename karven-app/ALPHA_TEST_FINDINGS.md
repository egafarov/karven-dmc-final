# Karven — Alpha Test Findings (owner smoke test)

Running log of the owner's observations during the staging smoke test. Recorded **verbatim**, in order.
**No fixes are made until the owner explicitly approves.** Baseline: tag
`alpha-smoke-test-baseline-2026-06-30` (commit `9810227`), migration 0040, staging
`gkdevhytpemrziqxzyeq`.

Status values: **Open** (recorded, not touched) · **Confirmed** (reproduced/understood) · **Approved-to-fix** · **Fixed** · **Won't-fix/expected**.
Category (assigned later, for triage): Blocker · Functional · Cosmetic · Question · Needs-review.

---

| # | Time | Area / Step | Category | Owner's note (verbatim) | Status |
|---|------|-------------|----------|--------------------------|--------|
| 1 | 2026-06-30 | Quote builder · PRICE PER PAX TIER table (MARKUP % column) | Functional / UX | "если мы вносим Default mark-up при создании партнера, то на странице создания itinerary желательно чтобы он уже выводил такой маркап, который прописан в карточке." | Open |
| 2 | 2026-06-30 | Quote builder · PRICE PER PAX TIER default rows | Functional / default data | "default разбивка по количеству людей должна быть всегда такой как я показал на скриншоте." | Open |
| 3 | 2026-06-30 | Quote builder · PRICE PER PAX TIER table + bottom table (Tour leaders) | Functional / UX + pricing | "убрать Tour leaders из таблицы снизу и поднять сюда, сразу после pax... небольшое поле ввода количества турлидера... до 35 туристов 1 турлидер, при 40 — 2 турлидера. везде по умолчанию 1 турлидер." | Open |

| 4 | 2026-06-30 | Numeric inputs (rate fields: SGL / DBL suppl / EXB; likely ALL number fields) | Functional / UX bug | "там где в ячейке 0, не получается внести цифру вручную. точнее получается, но в начале остается 0. потом приходится его отдельно удалять." (screenshot showed SGL = '0100') | Open |

| 5 | 2026-06-30 | Quote builder · SERVICES & RATES section | Design gap / Question | Owner expectation: "при составлении новой программы, после выбора отелей, тут я должен выбрать, сколько у меня будет обедов, сколько ужинов, какие посещения... я вижу ВСЕ услуги которые есть в системе." Reality: NOT a catalogue — it's a carried list from the standard programme. | Open — needs design decision |

### Technical context (for me — where to look / what it means)
**Screen:** the quotation/itinerary builder ("PRICE PER PAX TIER" section). Columns today: LABEL, PAX, VEHICLE (with cap), MARKUP %, MARKUP /PP (USD). Likely `src/app/quote/*` client (single-country builder) and possibly mirror in `/quote/multi`.

- **#1 — Auto-fill partner default markup.** When a partner is selected for the quote, pre-populate the MARKUP % column with that partner's default markup (`partner.default_commission_pct` from the partner card, migration 0010). Today the column is blank/0 / hand-typed (screenshot shows 11,12,17,10,10,0,0,0 — clearly manual). Desired: new tiers default to the partner's card markup; user can still override per tier. Edge: if no partner / no default → keep 0. Don't overwrite a value the user already typed.
- **#2 — Standard default pax ladder.** The builder should ALWAYS seed these default tiers (from the screenshot): 40 / bus (cap 55), 35 / bus, 30 / bus, 25 / bus, 20 / midi (cap 32), 15 / midi, 10 / midi, 10 / sprinter (cap 14). I.e. ship this fixed default ladder of (pax, vehicle, cap) rows on a fresh quote.
- **#3 — Tour Leaders (TL) per tier.** Move TL out of the bottom table into the PRICE PER PAX TIER table as a small numeric input **right after PAX** (e.g. "TL" column). Default **1** for every tier. Must allow a different TL count per tier (e.g. 1 TL up to 35 pax, 2 TL at 40 pax). This feeds the FOC/TL cost distribution per tier in the pricing engine — confirm engine reads per-tier TL count, not a single global value. Remove the now-duplicate TL field from the lower table.
- **Status:** ALL THREE are real product/engine changes (not pure cosmetics) → do NOT implement yet; owner will batch-approve after the test. #1/#2 are builder defaults; #3 touches the pricing engine + data model (per-tier TL).

**#5 — Services are a carried list, not a system catalogue (ARCHITECTURE).** Today the quote builder's SERVICES & RATES rows come from the "standard programme" snapshot — currently hardcoded demo data in `src/app/pricing/demoInput.ts` (Typical local lunch / Gobustan / Ateshgah / guide / transport), surfaced in `QuoteClient.tsx` (and `MultiQuoteClient.tsx`). The user edits these rows manually. There is **no master services/rates catalogue** in the DB to pick from (unlike hotels, which are real DB catalogue via `supplier`/`hotel_rate`, migration 0006). NOTE: the `supplier` table already supports categories restaurant/guide/entrance/transport/other — so the data home exists, but there's no services-catalogue UI nor a picker wired into the builder. Owner's mental model = pick services from a full library + set quantities. To deliver that: (a) build a Services/Rates catalogue (name, category, scope PP/GRP, default unit price + currency, validity), (b) add a picker in the quote builder to add catalogue services into the program with quantities, (c) keep manual/off-catalogue rows as today, (d) decide how this interacts with program templates (template stores chosen services + the catalogue is the source for new ones). This is a real FEATURE, not a bug — **needs owner's design decision and is bigger than the alpha tweaks**. Do NOT build yet. Possible MVP-friendly middle step: make the standard-programme service list editable/savable per tenant (a "service library") instead of hardcoded demo.

**#4 — Leading-zero in number inputs (SYSTEMIC).** Fields default to value `0`; typing into them keeps the `0` prefix → e.g. typing 100 yields "0100"; user must delete the 0 manually. Classic controlled `<input type="number">` issue where state holds numeric 0 and onChange appends. Affects the rate row (SGL/DBL suppl/EXB) and almost certainly EVERY numeric input in the app (pax, markup %, markup/pp, amounts, payments, etc.). Fix approach (when approved): show empty string instead of literal 0 (or select-all on focus / strip leading zeros / store as string and coerce on blur). Make it a shared input helper so it's fixed everywhere at once (ties to the deferred shared-UI component work). Pure UX bug — no calc-logic risk, but high annoyance for data entry. Do NOT fix yet.

---

## Notes for me (Claude)
- Append each new item as a numbered row; keep the owner's wording exactly, add my classification only in the Category column.
- Do NOT change any code, data, or config in response to these until the owner says "fix" (or similar).
- When fixing later, update the row Status and reference the commit.
