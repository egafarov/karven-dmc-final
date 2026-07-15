// SLICE-01B2C — final builder shell alignment. Constructor LIST mode + Quote + Multi-Quote adopt
// the canonical PageHeader; Constructor BUILD/workspace mode stays a documented builder-specific
// workspace (owner-approved exception) — no PageHeader / no ItinerariesNav there, toolbar untouched.
// Source-pin (these pages use hooks, so no react-dom/server render). AQA-028: Constructor + Quote
// keep exactly one self-closing <ItinerariesNav /> via sectionNav + the literal href="/dashboard".
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "../../app");
const read = (rel: string) => readFileSync(resolve(APP, rel), "utf8");
const countOf = (s: string, sub: string) => s.split(sub).length - 1;

describe("SLICE-01B2C — final builder shell alignment", () => {
  describe("constructor (list migrated; build-mode workspace kept as documented exception)", () => {
    const src = read("constructor/ConstructorClient.tsx");
    it("list mode renders exactly one PageHeader (Dashboard -> Itineraries -> Constructor) via sectionNav", () => {
      expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
      expect(countOf(src, "<PageHeader")).toBe(1);
      expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
      expect(src).toContain('{ label: "Itineraries" }');
      expect(src).toContain('{ label: "Constructor" }');
      expect(src).toContain("sectionNav={<ItinerariesNav />}");
    });
    it("keeps ItinerariesNav exactly once (AQA-028) + href=/dashboard; no logo, no ad-hoc h1", () => {
      expect(src).toContain('import ItinerariesNav from "@/components/nav/ItinerariesNav"');
      expect(countOf(src, "<ItinerariesNav")).toBe(1);
      expect(src).toContain('href="/dashboard"');
      expect(src).not.toContain("karven-logo");
      expect(src).not.toContain("<h1");
    });
    it("build/workspace mode stays builder-specific — no PageHeader/ItinerariesNav added, toolbar preserved", () => {
      // The single PageHeader + single ItinerariesNav live only in the list-mode branch (asserted above),
      // so the build-mode workspace has NEITHER. Its toolbar controls remain intact:
      expect(src).toContain("← Drafts");
      expect(src).toContain("Save draft");
      expect(src).toContain("Use in quotation");
      expect(src).toContain("Delete this draft");
    });
  });

  describe("quote (app strip migrated; builder body untouched)", () => {
    const src = read("quote/QuoteClient.tsx");
    it("renders one PageHeader (Dashboard -> Itineraries -> Quotation Builder) via sectionNav", () => {
      expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
      expect(countOf(src, "<PageHeader")).toBe(1);
      expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
      expect(src).toContain('{ label: "Quotation Builder" }');
      expect(src).toContain("sectionNav={<ItinerariesNav />}");
    });
    it("keeps ItinerariesNav once (AQA-028) + href=/dashboard; preserves status/origin badges; no logo/h1", () => {
      expect(countOf(src, "<ItinerariesNav")).toBe(1);
      expect(src).toContain('href="/dashboard"');
      expect(src).toContain("Recalculating from v");
      expect(src).toContain("From template");
      expect(src).toContain("originUi");
      expect(src).not.toContain("karven-logo");
      expect(src).not.toContain("<h1");
    });
  });

  describe("quote/multi (standard page migrated)", () => {
    const src = read("quote/multi/MultiQuoteClient.tsx");
    it("renders one PageHeader (Dashboard -> Multi-country Quote); keeps sale-currency + single-quote", () => {
      expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
      expect(countOf(src, "<PageHeader")).toBe(1);
      expect(src).toContain('{ label: "Multi-country Quote" }');
      expect(src).toContain("setSaleCurrency");
      expect(src).toContain("Single quote");
      expect(src).not.toContain("karven-logo");
      expect(src).not.toContain("<h1");
    });
    it("has no ItinerariesNav (not an AQA-028 client; no invented section hierarchy)", () => {
      expect(src).not.toContain("ItinerariesNav");
    });
  });
});
