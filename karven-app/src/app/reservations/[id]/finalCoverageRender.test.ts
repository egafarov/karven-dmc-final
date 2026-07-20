// S4c (LEG-014/025) — Final itinerary SERVICE COVERAGE wiring, source-pin (async server page + large, so
// no render; mirrors finalMenusRender.test.ts). Pins category+status-only loads (no supplier/cost), a flat
// internal (no-print) status panel, and the absence of any commercial supplier/cost column.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const pageSrc = readFileSync(resolve(HERE, "final-itinerary/page.tsx"), "utf8");

describe("final-itinerary coverage (LEG-014/025) is wired client-/internal-safe", () => {
  it("imports and uses the finalCoverage lib", () => {
    expect(pageSrc).toContain('from "@/lib/reservation/finalCoverage"');
    expect(pageSrc).toContain("coverageSummary(");
  });

  it("loads coverage as category+status ONLY from the two operational tables", () => {
    expect(pageSrc).toContain('.from("reservation_supplier_assignment").select("category, status")');
    expect(pageSrc).toContain('.from("reservation_supplier_category").select("category, status")');
  });

  it("never loads a supplier id / transport company / cost for coverage (LEG-025 / AQA-030/031)", () => {
    expect(pageSrc).not.toContain("transport_company_id");
    expect(pageSrc).not.toContain("hotel_supplier_id");
    expect(pageSrc).not.toContain("guide_id");
    expect(pageSrc).not.toContain("cost_pp");
    expect(pageSrc).not.toMatch(/reservation_supplier_[a-z]+"\)\.select\("[^"]*(cost|price|currency)/i);
  });

  it("renders a flat status+counts panel that is no-print AND outside #finaldoc (excluded from print + Word export)", () => {
    expect(pageSrc).toContain("coverage.map(");
    expect(pageSrc).toContain("c.statusLabel");
    expect(pageSrc).toContain("c.confirmed");
    expect(pageSrc).toContain("c.total");
    expect(pageSrc).toMatch(/no-print"[\s\S]{0,300}coverage\.map\(/);
    // the readiness panel must sit OUTSIDE the exported document (#finaldoc is what print + Word serialize),
    // so the internal status can never reach the client copy via either export path.
    expect(pageSrc.indexOf("coverage.map(")).toBeGreaterThan(0);
    expect(pageSrc.indexOf("coverage.map(")).toBeLessThan(pageSrc.indexOf('id="finaldoc"'));
  });
});
