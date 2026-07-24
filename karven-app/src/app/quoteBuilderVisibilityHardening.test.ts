// Quote-builder visibility hardening (post role/finance audit). Source-pin style (matches
// alphaRepairPack*.test.ts). Owner decision: building quotations is an OPERATIONAL function —
// Regular/Supervisor MAY see the quote-builder pricing INPUTS (net cost, sale price, markup rule)
// needed to prepare an offer, so those are NOT hidden. But the builder must not FRAME those inputs
// as final P&L / profit / management-profit analytics, and reservation profit stays fail-closed
// (a missing showProfit prop hides profit, never shows it).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

describe("reservation detail — profit visibility is fail-closed", () => {
  const src = stripComments(read("./reservations/[id]/ReservationDetailClient.tsx"));

  it("hides profit when the showProfit prop is missing (=== true, never !== false)", () => {
    expect(src).toContain("const showProfit = props.showProfit === true");
    expect(src).not.toContain("props.showProfit !== false");
  });
});

describe("quote builder — Regular/Supervisor keep operational pricing inputs (owner decision)", () => {
  const src = stripComments(read("./quote/QuoteClient.tsx"));

  it("shows net cost + sale + markup columns to every role and does NOT profit-gate them", () => {
    expect(src).toContain("Net /pp");
    expect(src).toContain("Sale /pp");
    expect(src).toContain("Markup %");
    // Quote-building is operational; the pricing inputs are intentionally NOT hidden behind
    // canSeeProfit. If this ever changes, the owner decision must be revisited.
    expect(src).not.toContain("canSeeProfit");
  });
});

describe("quote builder — pricing inputs are NOT framed as final P&L / profit analytics", () => {
  const quote = stripComments(read("./quote/QuoteClient.tsx"));
  const multi = stripComments(read("./quote/multi/MultiQuoteClient.tsx"));

  it("QuoteClient carries no P&L / management-profit framing in its visible labels", () => {
    expect(quote).not.toContain("P&L");
    expect(quote).not.toContain("management/P&L");
    expect(quote).not.toContain("markup/fixed profit");
    // the operational reword is present instead
    expect(quote).toContain("converted to USD for reference");
  });

  it("MultiQuoteClient presents the combined sale, with no P&L framing", () => {
    expect(multi).toContain("Combined quote");
    expect(multi).not.toContain("P&L");
  });
});
