// SLICE-02 — remove profit/margin PERCENTAGE display + exports (source-pin).
// Node-env static pins (these pages use hooks / are large, so no render): the margin-%
// column is gone from the reports CSV and the reports / pricing / quote / reservation
// UIs, while the quote snapshot's `margin` PERSISTENCE (results[].margin = marginPct(...))
// and all monetary columns stay. Mirrors components/nav/pageShellRolloutB2C.test.ts style.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../.."); // .../src
const read = (rel: string) => readFileSync(resolve(SRC, rel), "utf8");

const plSrc = read("lib/reservation/pl.ts");
const exportCsvSrc = read("lib/reports/exportCsv.ts");
const reportsSrc = read("app/reports/page.tsx");
const reservationSrc = read("app/reservations/[id]/ReservationDetailClient.tsx");
const pricingSrc = read("app/pricing/page.tsx");
const quoteSrc = read("app/quote/QuoteClient.tsx");

describe("SLICE-02 — profit/margin % display removed; monetary + persistence kept", () => {
  it("reservation P&L helper no longer exposes marginPct (PL / reservationPL)", () => {
    expect(plSrc).not.toMatch(/marginPct/);
  });

  it("reports CSV serializers drop the Margin % column + margin field", () => {
    expect(exportCsvSrc).not.toContain("Margin %");
    expect(exportCsvSrc).not.toMatch(/margin\s*\??:/); // no `margin:` / `margin?:` field or key
  });

  it("reports page: no pl.marginPct, no Margin column header, no {r.margin}%/{g.margin}% cells", () => {
    expect(reportsSrc).not.toContain("marginPct");
    expect(reportsSrc).not.toMatch(/>\s*Margin\s*</); // <th>Margin</th> headers gone
    expect(reportsSrc).not.toMatch(/\br\.margin\b/);  // {r.margin}% management cell gone
    expect(reportsSrc).not.toMatch(/\bg\.margin\b/);  // {g.margin ?? 0}% summary cell gone
    // monetary columns stay:
    expect(reportsSrc).toContain(">Profit<");
    expect(reportsSrc).toContain(">Revenue<");
  });

  it("reservation detail P&L: provisional-profit copy, no margin %, never 'Final profit'", () => {
    expect(reservationSrc).not.toContain("marginPct");
    expect(reservationSrc).toContain("Profit not calculated");
    expect(reservationSrc).toContain("Provisional profit");
    expect(reservationSrc).not.toContain("Final profit");
  });

  it("pricing tool: Margin derivation gone, Markup column kept", () => {
    expect(pricingSrc).not.toContain("marginPct");
    expect(pricingSrc).toContain("Markup");
  });

  it("quote: results[].margin persistence + marginPct import kept; tier Margin column removed", () => {
    expect(quoteSrc).toMatch(/margin:\s*marginPct\(/); // saved snapshot field preserved
    expect(quoteSrc).toMatch(/\bmarginPct\b/);         // engine import still present
    expect(quoteSrc).not.toMatch(/>\s*Margin\s*</);    // tier-table Margin header removed
    expect(quoteSrc).toContain("Markup %");            // Markup % input kept
  });
});
