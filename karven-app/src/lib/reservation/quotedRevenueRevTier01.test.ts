// REVTIER01 — REVENUE IS THE TIER THE PARTNER AGREED TO, NOT THE BIGGEST ONE QUOTED.
//
// The overnight finding was CONFIRMED, and this file is the proof, not the report. Measured against
// production TEST data before a line was changed: 41 reservations take their revenue from this
// helper, 10 carry a tier recorded at conversion, and 6 of those displayed a different number —
// 148,288.40 USD shown against 118,288.24 USD actually sold. The old rule took whichever row had
// the most pax.
//
// The finding was also INCOMPLETE in two ways this file pins:
//   · the proposed "fall back to the largest tier when no tier was selected" is kept ONLY for
//     reservations that never had a tier to be wrong about, under its own name, and is stated on
//     the screen rather than presented as the agreed sale;
//   · `selected_tier_label` cannot identify a row. It is built from pax and FOC alone, and the
//     per-row qualifier that exists in stored snapshots is `note`, which nothing reads. So when a
//     snapshot offers two rows of the same size the tier is genuinely ambiguous, and the answer is
//     withheld rather than guessed. 42 of the 45 live quote-based snapshots contain a repeated pax.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  quotedRevenue, quotedRevenueUsd, quotedRevenueSource, isRevenueUnavailable,
  legacyLargestTierUsd, resultRows, rowRevenueUsd,
  REVENUE_SOURCE_SELECTED_TIER, REVENUE_SOURCE_LEGACY,
  REVENUE_SOURCE_TIER_MISSING, REVENUE_SOURCE_TIER_AMBIGUOUS,
} from "./quotedRevenue";
import { quotedRevenueUSD } from "./pl";
import { tierOptionsFromSnapshot, buildTruthOnConvert } from "./truth";

const SRC = join(process.cwd(), "src");
const read = (...p: string[]) => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

const DETAIL = () => strip(read("app", "reservations", "[id]", "page.tsx"));
const REPORTS = () => strip(read("app", "reports", "page.tsx"));
const CARD = () => strip(read("app", "reservations", "[id]", "ReservationDetailClient.tsx"));
const ENGINE = () => read("lib", "pricing", "engine.ts");

/** A quotation snapshot as production actually stores it: the row keys observed live are
 *  margin, net, note, pax, sell, sellLocal, veh — and NO `label`. */
const row = (pax: number, sell: number, note?: string) =>
  ({ pax, sell, sellLocal: sell, net: sell * 0.8, margin: 0.2, veh: "sprinter", ...(note ? { note } : {}) });
const snap = (rows: ReturnType<typeof row>[], leaders = 1) =>
  ({ results: rows, leaders: Array.from({ length: leaders }, () => ({ cost: null })), saleCurrency: "USD" });

/** THE LIVE SHAPE, transcribed from a production snapshot family (24 reservations carry it). */
const EIGHT_TIERS = snap([
  row(40, 640), row(35, 665), row(30, 700), row(25, 760),
  row(20, 850), row(15, 980), row(10, 1310, "Sprinter"), row(10, 1180, "Midi-bus"),
]);

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE PROVEN UNIT — pax × sell, and why FOC is neither added nor subtracted
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §1 — the formula, derived from the pricing engine", () => {
  it("the engine prices PER PAYING PERSON and spreads FOC across those payers", () => {
    const e = ENGINE();
    expect(e, "the documented unit").toContain("Net cost per paying person for a tier (FOC/TL spread over paying pax)");
    expect(e, "group cost divided by the tier's pax").toContain("(groupTotalUSD(i.lines, i.fx) + transportUSD(i.veh, t.veh, i.fx)) / pax");
    expect(e, "and the whole FOC bill divided by the same pax").toContain("const focDist = pax ? focTotal(i) / pax : 0;");
    expect(e, "sell = that per-person figure plus the tier markup").toContain("export function sellLocal(ti: number, i: PricingInput): number {");
    expect(e, "and `sell` is the same number in USD").toContain("return saleCcy(i) === \"USD\" ? local : round2(local / saleRate(i));");
  });

  it("so revenue is pax × sell — FOC places are already paid for inside `sell`", () => {
    // 25 paying pax at 760 = 19,000. A tier with 1 FOC leader sells the SAME 25 places: the
    // leader's cost is inside the 760. `pax - foc` (24 × 760 = 18,240) would discount the sale a
    // second time; `pax + foc` (26 × 760) would charge for a free place.
    const r = quotedRevenue(snap([row(25, 760)]), 25);
    expect(r).toEqual({ kind: "selected_tier", usd: 19000, pax: 25, sell: 760 });
    expect(quotedRevenueUsd(r)).toBe(19000);
    expect(quotedRevenueUsd(r), "not pax - foc").not.toBe(18240);
    expect(quotedRevenueUsd(r), "not pax + foc").not.toBe(19760);
  });

  it("the FOC count in the snapshot changes the LABEL, never the money", () => {
    const noFoc = quotedRevenue(snap([row(25, 760)], 0), 25);
    const twoFoc = quotedRevenue(snap([row(25, 760)], 2), 25);
    expect(noFoc).toEqual(twoFoc);
    // …and the tier vocabulary is where FOC shows up, exactly as PR #17 designed it.
    expect(tierOptionsFromSnapshot(snap([row(25, 760)], 2))[0].label).toBe("25+2 FOC");
    expect(tierOptionsFromSnapshot(snap([row(25, 760)], 0))[0].label).toBe("25 pax");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE DEFECT, AND ITS REGRESSION
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §2 — a smaller selected tier is no longer overstated", () => {
  /** The OLD implementation, transcribed verbatim from the shipped source it replaced. */
  const oldAlwaysLargestPax = (snapshot: unknown): number => {
    const results = (snapshot as { results?: { pax: number; sell: number }[] } | null)?.results;
    if (!results?.length) return 0;
    const top = results.reduce((a, b) => (b.pax > a.pax ? b : a));
    return Math.round(((Number(top.pax) || 0) * (Number(top.sell) || 0) + Number.EPSILON) * 100) / 100;
  };

  it("SELECTED SMALLER TIER — the money follows the tier, not the biggest row", () => {
    const r = quotedRevenue(EIGHT_TIERS, 20);
    expect(r).toMatchObject({ kind: "selected_tier", pax: 20, sell: 850 });
    expect(quotedRevenueUsd(r)).toBe(17000);
  });

  it("REGRESSION — the old rule really did answer differently, and would still be wrong", () => {
    expect(oldAlwaysLargestPax(EIGHT_TIERS), "40 × 640, whatever was sold").toBe(25600);
    expect(quotedRevenueUsd(quotedRevenue(EIGHT_TIERS, 20)), "what was actually sold").toBe(17000);
    expect(oldAlwaysLargestPax(EIGHT_TIERS)).not.toBe(quotedRevenueUsd(quotedRevenue(EIGHT_TIERS, 20)));
    // The overstatement, in the shape production showed it: bigger, and always in one direction.
    expect(oldAlwaysLargestPax(EIGHT_TIERS)).toBeGreaterThan(quotedRevenueUsd(quotedRevenue(EIGHT_TIERS, 20)));
  });

  it("SELECTED LARGEST TIER — the answer is unchanged, because it was already right", () => {
    const r = quotedRevenue(EIGHT_TIERS, 40);
    expect(quotedRevenueUsd(r)).toBe(25600);
    expect(quotedRevenueUsd(r)).toBe(oldAlwaysLargestPax(EIGHT_TIERS));
  });

  it("MULTIPLE TIERS — every distinct size resolves to its own row", () => {
    for (const [pax, sell] of [[40, 640], [35, 665], [30, 700], [25, 760], [20, 850], [15, 980]] as const)
      expect(quotedRevenue(EIGHT_TIERS, pax)).toMatchObject({ kind: "selected_tier", pax, sell });
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · WHEN THE TIER CANNOT BE RESOLVED — withheld, never substituted
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §3 — ambiguity and absence are answers, not excuses to guess", () => {
  it("AMBIGUOUS — two rows of the same size, and no way to tell them apart", () => {
    // This is the live shape: pax 10 twice, different sell, different note. 42 of the 45
    // quote-based snapshots in production carry a repeated pax.
    const r = quotedRevenue(EIGHT_TIERS, 10);
    expect(r).toEqual({ kind: "unavailable", reason: "tier_ambiguous" });
    expect(isRevenueUnavailable(r)).toBe(true);
    expect(quotedRevenueUsd(r), "an unknown sale adds NOTHING to a total").toBe(0);
    // …and it must not have quietly taken either of them.
    expect(quotedRevenueUsd(r)).not.toBe(13100);
    expect(quotedRevenueUsd(r)).not.toBe(11800);
  });

  it("the LABEL cannot break that tie, and this slice does not pretend it can", () => {
    // `tierOptionsFromSnapshot` builds the label from pax + FOC and reads `results[i].label`,
    // a key production never writes; the qualifier that IS stored is `note`.
    const opts = tierOptionsFromSnapshot(EIGHT_TIERS);
    const tens = opts.filter((o) => o.pax === 10);
    expect(tens).toHaveLength(2);
    expect(tens[0].label, "identical labels for two different prices").toBe(tens[1].label);
    expect(read("lib", "reservation", "truth.ts"), "the label reads `label`, not `note`")
      .toContain('capText((r as { label?: unknown })?.label, 60)');
    expect(strip(read("lib", "reservation", "quotedRevenue.ts")), "so the helper never consults it")
      .not.toContain("selectedTierLabel");
  });

  it("MISSING — a tier that is no longer in the quotation is withheld, not swapped", () => {
    const r = quotedRevenue(EIGHT_TIERS, 12);
    expect(r).toEqual({ kind: "unavailable", reason: "tier_not_in_snapshot" });
    expect(quotedRevenueUsd(r)).toBe(0);
    expect(quotedRevenueUsd(r), "not the largest tier").not.toBe(25600);
  });

  it("a matched row whose own numbers are junk is also withheld, never a zero-value sale", () => {
    const junk = { results: [{ pax: 25, sell: "n/a" }] };
    expect(quotedRevenue(junk, 25)).toEqual({ kind: "unavailable", reason: "tier_not_in_snapshot" });
  });

  it("each state has an authored sentence, and none of them leaks a field name", () => {
    expect(quotedRevenueSource(quotedRevenue(EIGHT_TIERS, 20))).toBe(REVENUE_SOURCE_SELECTED_TIER);
    expect(quotedRevenueSource(quotedRevenue(EIGHT_TIERS, 10))).toBe(REVENUE_SOURCE_TIER_AMBIGUOUS);
    expect(quotedRevenueSource(quotedRevenue(EIGHT_TIERS, 12))).toBe(REVENUE_SOURCE_TIER_MISSING);
    expect(quotedRevenueSource(quotedRevenue(EIGHT_TIERS, null))).toBe(REVENUE_SOURCE_LEGACY);
    for (const s of [REVENUE_SOURCE_SELECTED_TIER, REVENUE_SOURCE_LEGACY, REVENUE_SOURCE_TIER_MISSING, REVENUE_SOURCE_TIER_AMBIGUOUS])
      for (const bad of ["selected_tier_pax", "snapshot", "null", "undefined", "PGRST", "42501", "results", "NaN"])
        expect(s.toLowerCase(), bad).not.toContain(bad.toLowerCase());
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · LEGACY — no tier was ever selected, so there is no wrong tier to fix
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §4 — the 31 reservations that never had a tier", () => {
  it("a null selected tier keeps the pre-existing estimate, under its own name", () => {
    const r = quotedRevenue(EIGHT_TIERS, null);
    expect(r).toEqual({ kind: "legacy_no_tier", usd: 25600 });
    expect(quotedRevenue(EIGHT_TIERS, undefined)).toEqual(r);
    // Same number the screen has always shown — this slice moves no legacy figure.
    expect(quotedRevenueUsd(r)).toBe(legacyLargestTierUsd(EIGHT_TIERS));
    expect(quotedRevenueUsd(r)).toBe(quotedRevenueUSD(EIGHT_TIERS));
  });

  it("it is NOT silent: the screen names it as the largest quoted tier", () => {
    // REVTIER02 RESTATED, not deleted. The claim this line owns — the legacy figure is NAMED on
    // the screen as the largest quoted tier with no tier chosen, never presented as the agreed
    // sale — is unchanged. The sentence now leads with its own state, because the screen prints it
    // whole instead of introducing it with "from", and "from largest quoted tier" read as a fact
    // about where an agreed price came from.
    expect(REVENUE_SOURCE_LEGACY).toBe("Estimate from largest quoted tier — no tier was recorded at conversion");
    expect(REVENUE_SOURCE_LEGACY).toContain("largest quoted tier");
    expect(REVENUE_SOURCE_LEGACY).toContain("no tier was recorded at conversion");
    expect(quotedRevenueSource(quotedRevenue(EIGHT_TIERS, null))).toBe(REVENUE_SOURCE_LEGACY);
  });

  it("`buildTruthOnConvert` really does leave a null tier when none was chosen", () => {
    // The product decision this legacy population comes from: conversion NEVER auto-selects.
    expect(buildTruthOnConvert(EIGHT_TIERS, null).selected_tier_pax).toBeNull();
    expect(buildTruthOnConvert(EIGHT_TIERS, undefined).selected_tier_pax).toBeNull();
    expect(buildTruthOnConvert(EIGHT_TIERS, 4).selected_tier_pax, "and an index selects a real row").toBe(20);
  });

  it("there is exactly ONE largest-pax rule in the app — pl.ts delegates to it", () => {
    expect(strip(read("lib", "reservation", "pl.ts")))
      .toContain("export const quotedRevenueUSD = (snapshot: unknown): number => legacyLargestTierUsd(snapshot);");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · MALFORMED INPUT — deterministic, and never a thrown page
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §5 — nothing that is not a quotation can make it guess or throw", () => {
  it("empty, absent and malformed results", () => {
    for (const s of [null, undefined, {}, { results: null }, { results: "x" }, { results: [] }, 42, "snap", []])
      expect(quotedRevenue(s, null), String(s)).toEqual({ kind: "no_results", usd: 0 });
    // …and with a tier selected there is simply no row to confirm it.
    for (const s of [null, {}, { results: [] }])
      expect(quotedRevenue(s, 25), String(s)).toEqual({ kind: "unavailable", reason: "tier_not_in_snapshot" });
  });

  it("junk rows are skipped, real rows are still found", () => {
    const mixed = { results: [null, "x", 7, { pax: "25", sell: "760" }, { nope: 1 }] };
    // Exactly two survive: { pax: "25", sell: "760" } and { nope: 1 }. `null`, "x" and 7 are dropped
    // by the object guard. `{ nope: 1 }` IS a plain object, so it is kept here and rejected later by
    // rowRevenueUsd — shape filtering and value validation are deliberately separate steps, so a row
    // that merely lacks a price can never be silently read as a sale worth zero.
    expect(resultRows(mixed), "only plain objects survive").toHaveLength(2);
    expect(quotedRevenue(mixed, 25), "numeric strings are numbers").toMatchObject({ kind: "selected_tier", usd: 19000 });
  });

  it("non-numeric and non-finite values never become money", () => {
    expect(rowRevenueUsd({ pax: 25, sell: null })).toBeNull();
    expect(rowRevenueUsd({ pax: "abc", sell: 760 })).toBeNull();
    expect(rowRevenueUsd({ pax: Infinity, sell: 760 })).toBeNull();
    expect(rowRevenueUsd({ pax: 25, sell: NaN })).toBeNull();
    expect(legacyLargestTierUsd({ results: [{ pax: "x", sell: 1 }, { pax: 3, sell: 2 }] }), "junk skipped").toBe(6);
    expect(legacyLargestTierUsd({ results: [{ pax: "x", sell: 1 }] }), "nothing usable").toBe(0);
  });

  it("cents are rounded once, the same way the rest of the P&L rounds", () => {
    expect(quotedRevenueUsd(quotedRevenue(snap([row(3, 10.005)]), 3))).toBe(30.02);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · IT CHANGES NOTHING IT READS
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §6 — pure, and provably so", () => {
  it("a frozen snapshot survives every path", () => {
    const frozen = Object.freeze({ results: Object.freeze([Object.freeze(row(25, 760)), Object.freeze(row(40, 640))]) });
    const before = JSON.stringify(frozen);
    for (const tier of [25, 40, 12, null]) quotedRevenue(frozen, tier);
    legacyLargestTierUsd(frozen);
    expect(JSON.stringify(frozen), "not one byte moved").toBe(before);
  });

  it("the module reads nothing but its arguments", () => {
    const m = strip(read("lib", "reservation", "quotedRevenue.ts"));
    for (const bad of ["supabase", "createClient", "fetch(", "Date.now", "new Date", "process.env",
      "insert(", "update(", "delete(", "upsert(", "revalidate"])
      expect(m, bad).not.toContain(bad);
    expect(m, "and it imports nothing at all").not.toMatch(/^\s*import\s/m);
  });

  it("MULTI-RESERVATION — each row is answered on its own, with no aggregation anywhere", () => {
    // Two reservations converted from the SAME quotation at different tiers keep different money.
    const a = quotedRevenue(EIGHT_TIERS, 20);
    const b = quotedRevenue(EIGHT_TIERS, 15);
    expect(quotedRevenueUsd(a)).toBe(17000);
    expect(quotedRevenueUsd(b)).toBe(14700);
    expect(quotedRevenueUsd(a) + quotedRevenueUsd(b), "the caller may sum; the helper never does").toBe(31700);
    const m = strip(read("lib", "reservation", "quotedRevenue.ts"));
    for (const bad of ["reservationId", "quotation_id", "group(", "aggregate", "Map("])
      expect(m, bad).not.toContain(bad);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · BOTH SCREENS, ONE HELPER
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §7 — reservation detail and the P&L report cannot disagree", () => {
  it("both import the canonical helper, and neither calls the superseded one", () => {
    for (const [name, src] of [["detail", DETAIL()], ["reports", REPORTS()]] as const) {
      expect(src, `${name} imports it`).toContain('from "@/lib/reservation/quotedRevenue"');
      expect(src, `${name} calls it`).toContain("quotedRevenue(");
      expect(src, `${name} no longer calls the largest-pax helper`).not.toContain("quotedRevenueUSD(");
    }
  });

  it("both pass the tier the reservation recorded at conversion", () => {
    expect(DETAIL()).toContain("quotedRevenue(snap, r.selected_tier_pax as number | null)");
    expect(REPORTS()).toContain("quotedRevenue(r.snapshot, (r as { selected_tier_pax?: number | null }).selected_tier_pax ?? null)");
    expect(REPORTS(), "and the report actually reads that column").toContain("quotation_id, snapshot, selected_tier_pax");
  });

  it("the revenue precedence above the quoted fallback is untouched on both screens", () => {
    for (const [name, src] of [["detail", DETAIL()], ["reports", REPORTS()]] as const) {
      const cancelled = src.indexOf("cancelled");
      expect(cancelled, `${name}: cancelled still first`).toBeGreaterThan(-1);
      expect(src, `${name}: an invoice still wins`).toContain("invoiceTotal(");
      expect(src, `${name}: direct still uses its service lines`).toContain("serviceLinesRevenueUSD(");
    }
  });

  it("the card prints no figure and no profit when revenue is unknown", () => {
    const c = CARD();
    expect(c).toContain("revenueUnavailable?: boolean;");
    // MONEYCURR-04 — RESTATED. Both authored phrases are unchanged, and so is the state they
    // describe: no figure, and no profit built on one. The hints now name WHICH of two causes
    // applies — an unresolvable tier (this slice's subject) or a sale currency with no exchange
    // rate. Sharing one sentence between two causes would have made this pin protect a sentence
    // that was sometimes false.
    expect(c).toContain('<Stat label="Revenue" value="Revenue not shown" hint={props.revenueUntranslated ? "the sale currency has no exchange rate on file, so the sale cannot be valued in USD" : props.revenueSource}');
    expect(c).toContain('<Stat label="Profit" value="Profit not calculated" hint={props.revenueUntranslated ? "the sale currency has no exchange rate on file" : "revenue is not known for this reservation"} />');
    // the existing "no cost lines yet" state is still there, after the new one
    expect(c.indexOf('hint="revenue is not known for this reservation"'))
      .toBeLessThan(c.indexOf('hint="no supplier costs entered yet"'));
  });

  it("only the QUOTED branch can be unknown — an invoice or a cancellation is a fact", () => {
    // MONEYCURR-04 — RESTATED. The REVTIER condition is intact, character for character, and is
    // still the only way a QUOTED reservation becomes unavailable.
    expect(DETAIL()).toContain("const revenueUnavailable = revenueOrNull === null || (!cancelled && !inv && !direct && isRevenueUnavailable(quoted));");
    expect(DETAIL()).toContain("!cancelled && !inv && !direct && isRevenueUnavailable(quoted)");
  });

  it("no reservation or snapshot data is written by either screen's revenue path", () => {
    for (const [name, src] of [["detail", DETAIL()], ["reports", REPORTS()]] as const)
      for (const bad of ['from("reservation").update', 'from("reservation").insert', ".upsert(", "revalidatePath("])
        expect(src, `${name} ${bad}`).not.toContain(bad);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · THE SINGLE-TIER QUOTATION, which was never wrong and must stay right
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER01 §8 — one tier, selected or not, answers the same", () => {
  const one = snap([row(30, 700)]);
  it("selected", () => expect(quotedRevenueUsd(quotedRevenue(one, 30))).toBe(21000));
  it("not selected — the legacy estimate is the same single row", () =>
    expect(quotedRevenueUsd(quotedRevenue(one, null))).toBe(21000));
  it("and it matches what the screen showed before this slice", () =>
    expect(quotedRevenueUSD(one)).toBe(21000));
});
