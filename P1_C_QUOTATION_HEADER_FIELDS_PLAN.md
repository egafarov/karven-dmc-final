# P1-C — Quotation Header Fields + "Generate Sales Itinerary" Button: Implementation PLAN

**Date:** 2 July 2026 · **Status: PLAN ONLY — nothing implemented.** No app code, schema, migration, dependency, or commit was made while producing this plan. Awaiting explicit owner approval.
**Owner decisions already applied:** order-type list fixed (§2); tour code = free text (auto-numbering deferred to P1-A); no migration; no dependencies; P0 batch discipline.
**Inputs:** live inspection (this session) of `QuoteClient.tsx`, `lib/quote/snapshot.ts` + `hotelOptions.ts`, `quote/actions.ts`, `sales-itinerary/page.tsx`, `QuotationsClient.tsx`, `reservations/[id]/page.tsx`, `ReservationHeader.tsx`, `lib/reservation/header.ts`, and the P0-1/P0-2 test suites.

---

## 1. Current state (verified)

- **Builder top fields:** start date, market, sale currency only ("Tour" card). Save panel: partner, partner name, title, status, countries, halal, valid-until. **No tour code / order type / airports / flights anywhere.**
- **Snapshot:** `onSave` freezes `{startDate, market, stays(+alts/orSimilar), checkIns, lines, fx, leaders, tiers, overrides, nights, hotelAgg, results, warnings, saleCurrency, countries, halalFriendly, program, savedAt}`. Two load paths: `parseSnapshot()` (typed coercion for pricing fields) **plus raw reads** for top-level extras (`saleCurrency`, `program` via `cleanProgram`) — the raw-read pattern is the precedent for new top-level fields.
- **Sales Itinerary meta block:** Prepared for / Date / Programme / Duration / Type (Group vs Individual-FIT from `market`). No code/order-type/flight rows.
- **Save/reopen/version:** reopen via `/quote?from=id` (kind "version"); save creates a new version in the chain; templates reuse the same snapshot shape. **P0-1 lesson:** anything loaded through `parseSnapshot`'s fixed-field coercers is silently dropped unless the coercer carries it; anything loaded via raw reads must be explicitly re-included in `onSave`.
- **Conversion:** `convertToReservation` copies the whole snapshot (through `applyPicksToSnapshot` when options exist — **unit-proven to preserve all unknown top-level keys**) into `reservation.snapshot`.
- **P0-2 header reads:** `headerFieldsFromSnapshot(reservation.snapshot)` → `snapshot.route` (string) + `snapshot.flights.{arrival,departure}` (strings, capped 160); route falls back to `routeFromProgram(snapshot.program)`. **Consequence: if the quotation snapshot stores `flights` in exactly this shape, the reservation header is pre-filled with ZERO conversion-code changes** — the copy does it, and the header's existing edit action keeps working on the same keys.

## 2. P1-C scope

Builder fields (all optional): **Tour code** (free text) · **Order type** select — `Cultural Tour, MICE, Incentive, Corporate, FIT / Private, Series, On request, Custom` · **Arrival airport** · **Departure airport** · **Arrival flight** · **Departure flight**. All stored in the quotation snapshot; shown on the Sales Itinerary meta block; carried into `reservation.snapshot` on conversion so the P0-2 header shows the flights; **"Generate Sales Itinerary"** button on the builder after a successful save.

## 3. Out of scope

Auto-numbering (P1-A) · Settings migration · any schema change / new DB columns · pricing/engine/resolver changes · P1-A/B/D/E/F/G · document redesign beyond the meta rows · production · dependencies · displaying tour code/order type/airports on the *reservation* header (flights only pre-fill; the rest sits in the snapshot ready for a later rider if wanted).

## 4. Proposed snapshot shape (backward-compatible, additive)

```json
{
  ...existing keys unchanged (fx, results, program, stays+alts/orSimilar, tiers, leaders, lines, overrides, ...),
  "tourCode": "KRV-CLASSIC-01",             // free text, trimmed, capped
  "orderType": "Cultural Tour",              // one of the approved list, else absent
  "arrivalAirport": "GYD",                   // free text, capped
  "departureAirport": "TBS",
  "flights": { "arrival": "J2 023 · 10:40", "departure": "J2 024 · 18:15" }
}
```
- **`flights` deliberately reuses the exact P0-2 header shape** (`headerFieldsFromSnapshot` reads it as-is) — this is what makes conversion pre-fill free.
- New pure module **`lib/quote/headerMeta.ts`**: `ORDER_TYPES` const list; `headerMetaFromSnapshot(raw)` tolerant reader (trim, cap via one shared max — reuse `HEADER_TEXT_MAX`-style 160-char cap; unknown orderType → ""); `mergeHeaderMeta(snapshot, meta)`-style builder for `onSave`. Fully unit-tested — this is the P0-1 coercion lesson applied up front.
- Old quotes: fields absent → everything renders as today. `parseSnapshot` untouched (these are top-level raw-read fields like `saleCurrency`; nothing passes through `coerceStay`), so **P0-1 `alts`/`orSimilar` and all pricing fields are untouched by construction.**

## 5. Data flow

1. **Builder → save:** six `useState` fields initialized from `headerMetaFromSnapshot(loaded?.snapshot)` (raw-read pattern, same as `saleCurrency`); `onSave` and `onSaveTemplate` spread them into the snapshot object.
2. **Save → reopen:** reopen reads them back via the same helper → fields populated; save again → preserved (round-trip test).
3. **Templates:** fields ride along; a quote built from a template pre-fills them (tour code editable per quote).
4. **Recalculate/version:** version-save includes current field values; old versions keep theirs (frozen snapshots, unchanged rule).
5. **Sales Itinerary:** meta block reads the same helper → rows rendered only when non-empty.
6. **Conversion:** no `actions.ts` logic change needed — snapshot copy (incl. `applyPicksToSnapshot`, which preserves unknown keys) carries everything into `reservation.snapshot`.
7. **Reservation header:** `headerFieldsFromSnapshot` finds `flights` → Arrival/Departure cells pre-filled and still editable via the existing P0-2 action (same keys, same merge). Route continues to derive from `program` / manual override — **route behavior unchanged by P1-C.**

## 6. UI design

- **Placement:** in the existing **"Tour" card** (top of builder), one new compact row under start-date/market/currency: Tour code (`w-40`) · Order type `Sel` (`w-40`, first option "—" = unset) · Arrival airport (`w-24`) · Departure airport (`w-24`) · Arrival flight (`w-44`) · Departure flight (`w-44`). Same `TxtIn`/`Sel` components and label style as the rest of the card; wraps on small screens (existing flex-wrap pattern).
- **"Custom" order type:** a plain list value (owner decision) — no extra free-text sub-field in P1-C.
- **Validation:** trim + 160-char cap (shared helper); airports uppercased on save (cosmetic, e.g. "gyd" → "GYD"); no required fields; no format enforcement on flight strings (operators write "J2 023 · 10:40" or "TK332 08 Nov 14:05").
- **Blank fallback:** builder shows empty inputs; document simply omits the rows; reservation header shows editable empty flights (today's behavior).
- **Generate Sales Itinerary button:** appears in the save panel **after a successful save** (new-quote path keeps the saved id in state; version path currently auto-navigates to /quotations — see decision Q3). Style: secondary bordered button "Generate Sales Itinerary ↗". Target: existing route `/quotations/{id}/sales-itinerary`. **Proposed: opens in a new tab** (operator keeps the builder open) — owner may prefer same tab (Q2).

## 7. Conversion behavior

- Copied into `reservation.snapshot`: all six fields (via the normal snapshot copy — no new code path, no client-supplied values).
- `reservation.snapshot.flights` **is** the P0-2 structure — header pre-filled; later edits on the card merge into the same keys via the existing `updateHeaderFields` action (no conflict: conversion creates a brand-new reservation, so no pre-existing header values to collide with).
- Blank quote fields → absent keys → header behaves exactly as today.
- Route: **not affected** (P1-C stores no `route`; derivation/override unchanged).
- Hotel-options pick flow (P0-1 modal) unchanged; `applyPicksToSnapshot` already passes unknown keys through (existing test: "other keys preserved").

## 8. Role / security

- All six fields are operational, client-safe strings (they appear on the client-facing Sales Itinerary by design). **No cost/net/margin/profit/P&L/AP/commission data is introduced anywhere.**
- Sales Itinerary payload stays names/dates/prices-only; `/quotations` list payload unchanged (snapshot still stripped server-side).
- No new role gating needed; `canSeeProfit` and all P0-3/P0-2 gates untouched.

## 9. Files likely affected

- **UI:** `src/app/quote/QuoteClient.tsx` (Tour-card row, six states, save-panel button, spread into both save paths).
- **Snapshot/helper (new):** `src/lib/quote/headerMeta.ts` (ORDER_TYPES, tolerant reader, caps).
- **Actions/conversion:** **none expected** (`quote/actions.ts` untouched — copy semantics suffice; noted for the verifier to confirm).
- **Sales Itinerary:** `src/app/quotations/[id]/sales-itinerary/page.tsx` (meta rows).
- **Tests (new/extend):** `src/lib/quote/headerMeta.test.ts`; one conversion-carry-through case added to `hotelOptions.test.ts` fixtures (snapshot with `flights`+`tourCode` survives `applyPicksToSnapshot`); `header.test.ts` already covers `headerFieldsFromSnapshot` reading `flights`.
- **Untouched:** `parseSnapshot`/`coerceStay`, pricing engine, resolver, `QuotationsClient.tsx`, reservation pages, `headerActions.ts`.

## 10. Tests

1. `headerMetaFromSnapshot`: round-trip; missing/junk → empty defaults; trim + cap; airport uppercasing; `orderType` coercion (approved list only; anything else → "").
2. Old-quote compatibility: snapshot without the fields → all-empty meta; builder/doc behavior unchanged.
3. Save-shape test: snapshot builder output contains the six keys alongside all existing keys (fx/results/program/stays/tiers preserved — object-spread assertion).
4. Conversion carry-through: `applyPicksToSnapshot` on a snapshot containing `tourCode`/`flights` keeps them (extends existing "other keys preserved" test with the real fields).
5. Sales Itinerary formatting helper: rows only for non-empty fields; no finance strings.
6. **Pricing regression:** engine input/results identical with the new fields present (they never touch `apiStays`/tiers — assertion mirrors P0-1's guard).
7. Baseline **331 tests stay green**; nothing removed.

## 11. Browser smoke plan (staging only)

Screenshots under `prototype_audit/screenshots/app/`:
1. `quote_header_fields_p1c.png` — builder Tour card with all six fields filled (reuse the existing AUDIT-P01 pattern; a **new** `AUDIT-P1C` quotation will be created rather than touching deferred fixtures).
2. `quote_header_fields_reopen_p1c.png` — saved → reopened, fields preserved (+ version save keeps them).
3. `sales_itinerary_meta_p1c.png` — doc meta block showing Tour code / Order type / Airports / Flights; no internal data.
4. `reservation_header_prefilled_p1c.png` — after converting the AUDIT-P1C quote: reservation header Arrival/Departure flight cells pre-filled from the quote; still editable.
Plus: pricing sanity (tier prices identical before/after filling the fields), old-quote doc renders unchanged, hotel-options modal still works when converting (fields+options together).

## 12. Acceptance criteria (PASS/FAIL)

- [ ] Builder captures tour code / order type (approved list) / arrival+departure airports / arrival+departure flights; all optional.
- [ ] Fields persist through save → reopen → new version; templates carry them; old quotes open unchanged.
- [ ] Sales Itinerary meta block shows the filled fields; blank fields omitted; client-safe (no finance strings).
- [ ] Converting a quote pre-fills the P0-2 reservation header flights; header editing still works; route behavior unchanged.
- [ ] "Generate Sales Itinerary" button appears after save and opens the existing doc route.
- [ ] P0-1 options (alts/orSimilar) and all pricing fields preserved; tier prices identical with fields filled (regression guard).
- [ ] `npm test` (331 baseline + new) and `npm run build` green; no schema change, no migration, no dependency, production untouched, no secrets.
- [ ] 4 screenshots captured; owner smoke test signed off.

## 13. Risks & rollback

- **Risk: LOW.** Additive snapshot strings via the twice-proven pattern (P0-1 options, P0-2 header); zero pricing surface; zero conversion-code change; zero schema.
- **Residual risk points:** (a) forgetting a field in one of the two save paths (`onSave` vs `onSaveTemplate`) — covered by the save-shape test; (b) version-path UX for the new button (Q3).
- **Rollback:** one commit → one `git revert`; stored fields in existing snapshots become inert unknown keys (ignored by all readers — same property verified in P0-1 rollback analysis).
- **Would stop implementation:** discovery that any consumer re-serializes snapshots through a strict whitelist that drops unknown keys on write (none found in inspection — `applyPicksToSnapshot` and `mergeHeaderIntoSnapshot` both preserve; the verifier re-confirms during implementation).

## 14. Final recommendation

**P1-C is ready for implementation upon your approval.** Small, low-risk, no approvals pending (no migration, no dependency), high daily value, and it completes the quote→reservation hand-off started in P0-2.

**Owner questions (non-blocking defaults proposed):**
- **Q1.** Airports auto-uppercased on save (GYD/TBS style) — OK? *(default: yes)*
- **Q2.** "Generate Sales Itinerary" opens in a **new tab** — OK, or same tab? *(default: new tab)*
- **Q3.** Version-save currently auto-navigates to /quotations; keep that (button only on fresh saves, doc reachable via the list's "doc ↗") or stop auto-navigation so the button shows there too? *(default: keep current navigation, button on fresh saves)*

---

**HARD STOP.** Plan only — no code, schema, migration, dependency, or commit. Awaiting owner/auditor approval and Q1–Q3 answers before implementation.
