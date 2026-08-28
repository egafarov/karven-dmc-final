// D0 - SOURCE pins for the season / date-range merge UX (the repo's structural-guard convention).
//
// D0 is not a new feature: merge + label + reset shipped with S3b/S3c. D0 hardens the LIVE
// mechanism, so these pins exist to stop the things that were actually wrong from coming back:
//   1. a merged range priced from its START date (cheap date, expensive stay) - owner decision A
//      replaces it with the HIGHEST price inside the merged span, scanned date by date;
//   2. a range whose stored split no longer matches today's hotel rates being priced by a guess;
//   3. no way out of a single merge except discarding every row ("Reset to derived").
// Plus the guarantees that must survive: approval is voided by every structural edit, nothing is
// persisted before approval, and none of this operator vocabulary reaches the partner document.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const CLIENT = read("app", "quote", "QuoteClient.tsx");
const PANEL = read("components", "pricing-range", "DateRangePreviewPanel.tsx");
const MERGE = read("lib", "pricing-range", "mergeAdjacent.ts");
const PRICE = read("lib", "quote", "mergedRangePrice.ts");
const DOC = read("app", "quotations", "[id]", "sales-itinerary", "page.tsx");
const BUILD = read("lib", "quote", "build.ts");
const MERGE_PRICE_DOC = PRICE;

describe("D0 - the merged range is priced by the HIGHEST departure, not by its start date", () => {
  it("the builder scans EVERY departure in the range and picks the highest per tier", () => {
    expect(CLIENT).toContain('import { highestPerTier } from "@/lib/quote/mergedRangePrice";');
    expect(CLIENT).toContain("const departures = departuresInRange(r, D0_MAX_DEPARTURE_SCAN_DAYS);");
    expect(CLIENT).toContain("highestPerTier(pricings.map((p) => p.results))");
  });

  it("the OLD start-date-only resolver is gone, and no guessed departure survives anywhere", () => {
    expect(CLIENT).not.toContain("(r) => resultsForDeparture(r.start),");
    expect(CLIENT).not.toContain("parts.map((p) => p.start) : [r.start]");
  });

  it("a range too long to scan is REFUSED, never sampled", () => {
    expect(CLIENT).toContain("const D0_MAX_DEPARTURE_SCAN_DAYS = 400;");
    expect(CLIENT).toContain("if (!departures) return null;");
    expect(MERGE).toContain("export function departuresInRange(");
  });

  it("a departure with a 0-priced night can neither set nor drag down a frozen price", () => {
    // The engine prices a night with no rate at 0 and only warns. Such a departure looks cheap for
    // the wrong reason, so it must never end up inside the candidate set of a saved range.
    // MAJOR-1: read off the STRUCTURED per-night source, never off the warning prose - a guard a
    // reword can switch off is not a guard. Behaviour proven in lib/quote/buildUnpricedNights.test.ts.
    expect(BUILD).toContain("export function unpricedNights(built: BuiltQuote): string[]");
    // QUOTEUNPRICED01 - RESTATED, not deleted. The literal moved out of `unpricedNights` into the
    // exported predicate `isUnpricedNightRow`, because the send/convert gate has to apply the SAME
    // rule to night rows read back out of a saved snapshot, and a second copy of the rule is how a
    // screen badge and a write gate end up disagreeing. The guarantee this line defends is
    // unchanged and is now asserted in three parts: the detector still reads the STRUCTURED source,
    // it reads it through one definition, and that definition still tests the same value.
    expect(BUILD).toContain("built.nights.filter(isUnpricedNightRow)");
    expect(BUILD).toContain(".source === UNPRICED_NIGHT_SOURCE");
    expect(BUILD).toContain('export const UNPRICED_NIGHT_SOURCE = "none" as const;');
    expect(CLIENT).toContain("unpricedDates: unpricedNights(b)");
    expect(CLIENT).not.toContain('w.includes("priced at 0")');
    expect(CLIENT).toContain("if (pricings.some((p) => p.unpricedDates.length > 0)) return null;");
    expect(PANEL).toContain("const hasUnpricedNights = analysis.some((a) => a.unpricedNights);");
    expect(PANEL).toContain("have a hotel night with no rate");
    // and the reason NAMES the dates, capped, instead of counting them
    expect(PANEL).toContain("allBadDates.slice(0, 3).join(\", \")");
    expect(PANEL).toContain("more` : \"\"");
  });

  it("the picker is PURE - it selects among engine outputs and never prices anything itself", () => {
    for (const forbidden of ["supabase", "createClient", "/actions", "hotelAgg", "buildQuoteHotels", ".insert(", ".upsert("]) {
      expect(PRICE, `mergedRangePrice must not contain "${forbidden}"`).not.toContain(forbidden);
    }
    expect(PRICE).toContain('import { type SaleRangeResult } from "./saleRanges";'); // type-only dependency
  });
});

describe("D0 - nothing is persisted before approval, and never from a guess", () => {
  it("saleRanges are built ONLY from an active approval over a fully covered window", () => {
    expect(CLIENT).toContain("if (!approvedRanges || approvedRanges.length === 0 || !s3bWin) return null;");
    expect(CLIENT).toContain("if (!s3bDerivedNow || !s3bDerivedNow.ok || !s3bDerivedNow.fullyCovered) return null;");
  });

  it("a split with a gap, an overlap, or short cover is refused at the save path too", () => {
    expect(CLIENT).toContain("if (validateCommercialChain(approvedRanges, s3bWin)) return null;");
  });

  it("a STALE approval - one that no longer matches today's derived split - writes NOTHING", () => {
    expect(CLIENT).toContain("if (approvedRanges.some((r) => partsOf(r, s3bDerivedNow.ranges).length === 0)) return null;");
  });

  it("the approval is voided by anything that moves the frozen figures, not just the dates", () => {
    expect(CLIENT).toContain("stays, offerWindow: s3bWindow, veh,");
  });

  it("the same reasons gate the Approve control, so approval can never outrun the save", () => {
    expect(PANEL).toContain("validateCommercialChain(commercial, win)");
    expect(PANEL).toContain("const approveBlockedReason = blocked");
    expect(PANEL).toContain("disabled={blocked || (!approved && !!approveBlockedReason)}");
    expect(PANEL).toContain("You cannot approve yet. {approveBlockedReason}");
  });
});

describe("D0 - single-row unmerge, and approval voided by every structural edit", () => {
  it("the panel offers Unmerge on a merged row and wires it to the pure helper", () => {
    expect(PANEL).toContain("unmergeRange(commercial, i, partRanges)");
    expect(PANEL).toContain("onClick={() => doUnmerge(i)}");
    expect(PANEL).toContain("{a.parts.length} periods merged");
  });

  it("the Unmerge button names the range it splits, for a screen reader and for a keyboard user", () => {
    expect(PANEL).toContain("aria-label={`Unmerge ${r.start} to ${r.end}");
    expect(PANEL).toContain("focus-visible:outline");
  });

  it("merge, unmerge, label and reset ALL clear the approval", () => {
    for (const handler of ["doMerge", "doUnmerge", "resetRanges", "setLabel"]) {
      const at = PANEL.indexOf(`const ${handler} =`);
      expect(at, `${handler} must exist`).toBeGreaterThan(-1);
      const body = PANEL.slice(at, at + 460);
      expect(body, `${handler} must clear the approval`).toContain("clearApproval()");
    }
  });

  it("unmerge is the pure inverse of merge and lives beside it", () => {
    expect(MERGE).toContain("export function unmergeRange(");
    expect(MERGE).toContain("export function partsOf(");
    expect(MERGE).toContain("export function validateCommercialChain(");
    for (const forbidden of ["supabase", "createClient", "lib/quote/snapshot", "saveQuotation", ".insert("]) {
      expect(MERGE, `mergeAdjacent must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });

  it("a STALE row is shown as stale on its own line, not disguised as an ordinary range", () => {
    expect(PANEL).toContain("const stale = parts.length === 0;");
    expect(PANEL).toContain("does not match the current hotel price periods");
  });
});

describe("D0 - the operator is told the rule, and the real figures, BEFORE approving", () => {
  it("states the highest-price rule and rules out the two wrong answers by name", () => {
    expect(PANEL).toContain("Merged ranges: the partner pays the highest price");
    expect(PANEL).toContain("It does not use the first");
    expect(PANEL).toContain("It does not use an average.");
  });

  it("says there is NO threshold - any difference at all resolves upward", () => {
    expect(PANEL).toContain("A difference of one dollar is enough");
    expect(PANEL).toContain("there is no");
  });

  it("shows the PARTNER price the save will freeze, from the same scan - not a cost proxy", () => {
    expect(PANEL).toContain("pricesFor?: (range: DateRange) => { date: string; pax: number; sell: number; unpricedDates: string[] }[] | null;");
    expect(CLIENT).toContain("const s3bPricesFor = (range: { start: string; end: string })");
    expect(CLIENT).toContain("pricesFor={s3bPricesFor}");
    expect(PANEL).toContain("will use the higher price from");
    expect(PANEL).toContain("for a group of {a.dearest.pax}, instead of");
  });

  it("every row shows the PARTNER price that will be frozen, and the cost column says which period it is", () => {
    // The cost columns show the FIRST period's basis. Left unlabelled next to a row sold at the
    // highest period's price, they recreate the very margin error D0 exists to remove.
    expect(PANEL).toContain('<th className="py-1.5 pr-2">Partner pays / pp</th>');
    expect(PANEL).toContain("Hotel cost / pp (first period)");
    expect(PANEL).toContain("vs first range");
    expect(PANEL).toContain('{a.dearest ? usd(a.dearest.sell) : "-"}');
    expect(PANEL).toContain("<span className=\"block text-[11px] font-normal text-sky-800\">from {a.dearest.date}</span>");
  });

  it("names the TIER the shown date belongs to, and says other group sizes freeze on their own date", () => {
    // MAJOR-2: the save freezes a winner PER pax tier, so one date can never explain every tier.
    expect(PANEL).toContain("for a group of {a.dearest.pax}");
    expect(PANEL).toContain("Every other group size freezes at");
    expect(PANEL).toContain("its OWN highest price inside this range, and that price can fall on a different date");
    expect(PANEL).toContain("is the price for a group of {leadPax}");
    expect(MERGE_PRICE_DOC).toContain("DIFFERENT tiers may win on DIFFERENT dates");
  });

  it("a sub-dollar difference is not rounded into two identical numbers", () => {
    expect(PANEL).toContain("const usd2 = (x: number) =>");
    expect(PANEL).toContain("(a.upliftUSD < 1 ? usd2 : usd)");
  });

  it("the merged-range announcement lives in a region that is always mounted", () => {
    expect(PANEL).toContain('<div role="status" aria-live="polite" className="sr-only">{d0LiveSummary}</div>');
  });

  it("tells the operator that a label is read by the partner, next to the label column", () => {
    expect(PANEL).toContain("The partner reads this label.");
    expect(PANEL).toContain("printed on the Sales Itinerary next to the dates");
    expect(PANEL).toContain("aria-label={`Label for ${r.start} to ${r.end}");
  });

  it("still refuses to invent commercial vocabulary", () => {
    expect(PANEL).toContain("KARVEN never labels a range High or Low by itself");
  });

  it("a refusal is a real alert with a border, not a bare coloured string", () => {
    expect(PANEL).toContain('{err && <span role="alert"');
    expect(PANEL).not.toContain('"merge failed"');
    expect(PANEL).not.toContain('"unmerge failed"');
  });
});

describe("D0 - anti-leak: none of this reaches the partner document", () => {
  it("the operator's merge vocabulary never appears on the Sales Itinerary", () => {
    for (const operatorOnly of [
      "periods merged", "Unmerge", "highest price", "will use the higher price from",
      "Hotel cost / pp", "Reset to derived", "Approve commercial ranges", "You cannot approve",
      // added with the pre-merge findings fix: the new operator vocabulary must stay operator-only.
      // NB "Group size" and the prose "the partner pays" DO legitimately live on the document, so
      // these pins are the exact operator strings, not loose fragments of them.
      "Partner pays / pp", "for a group of", "hotel night with no rate", "group size is frozen",
    ]) {
      expect(DOC, `sales itinerary must not contain "${operatorOnly}"`).not.toContain(operatorOnly);
    }
  });

  it("the document never re-derives or re-picks a price - it prints the FROZEN figures", () => {
    for (const forbidden of ["resultsForDeparture", "highestPerTier", "deriveHotelDateRanges", "mergedRangePrice", "rangeHotelCost"]) {
      expect(DOC, `sales itinerary must not contain "${forbidden}"`).not.toContain(forbidden);
    }
    expect(DOC).toContain("priceBlocksForDocument");
  });

  it("no cost / margin / supplier / internal identifiers in the partner price surface", () => {
    for (const leak of ["netCost", "supplierCost", "markup", "marginPct", "profit", "supplier_id", "hotelDblPpUSD"]) {
      expect(DOC, `sales itinerary must not contain "${leak}"`).not.toContain(leak);
    }
  });
});
