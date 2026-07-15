// SLICE-01B2B (partial) — canonical page-shell rollout across the non-builder B2 surfaces.
// Source-pin (these pages use hooks or are server components, so no react-dom/server render):
// each adopts the shared PageHeader; Reports + Template-detail stay server components; Hotels
// renders ONE header (HotelsManager) with HotelsClient demoted to an embedded panel; the two
// AQA-028 ItinerariesNav clients here (Library, Templates) keep exactly one <ItinerariesNav />
// via sectionNav + the literal href="/dashboard". The full-screen builders (Constructor, Quote,
// Multi-Quote) are intentionally OUT OF SCOPE — deferred to a separate final builder slice.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "../../app");
const read = (rel: string) => readFileSync(resolve(APP, rel), "utf8");
const countOf = (s: string, sub: string) => s.split(sub).length - 1;

describe("SLICE-01B2B (partial) — non-builder page-shell rollout", () => {
  // ---- P1: Reports (server page) ----
  describe("reports (server page)", () => {
    const src = read("reports/page.tsx");
    it("renders exactly one server-safe PageHeader (Dashboard -> Reports)", () => {
      expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
      expect(countOf(src, "<PageHeader")).toBe(1);
      expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
      expect(src).toContain('{ label: "Reports" }');
    });
    it("stays a server component and keeps its export/print actions", () => {
      expect(src).not.toContain('"use client"');
      expect(src).toContain("ReportExportButton");
      expect(src).toContain("<PrintButton />");
    });
    it("keeps the header out of print and drops the ad-hoc logo/h1", () => {
      expect(src).toContain('className="no-print"');
      expect(src).not.toContain("karven-logo");
      expect(src).not.toContain("<h1");
    });
  });

  // ---- P1: Hotels — exactly one shell owner (HotelsManager); HotelsClient demoted ----
  describe("hotels (single shell owner = HotelsManager)", () => {
    const mgr = read("hotels/HotelsManager.tsx");
    const cli = read("hotels/HotelsClient.tsx");
    it("HotelsManager owns the one PageHeader (Dashboard -> Hotels) + keeps '+ New hotel'", () => {
      expect(mgr).toContain('import PageHeader from "@/components/nav/PageHeader"');
      expect(countOf(mgr, "<PageHeader")).toBe(1);
      expect(mgr).toContain('{ label: "Hotels" }');
      expect(mgr).toContain("+ New hotel");
      expect(mgr).not.toContain("karven-logo");
      expect(mgr).not.toContain("<h1");
    });
    it("embedded HotelsClient renders NO page header (no PageHeader, no <main>, no <h1>, no logo)", () => {
      expect(countOf(cli, "<PageHeader")).toBe(0);
      expect(cli).not.toContain("<main");
      expect(cli).not.toContain("<h1");
      expect(cli).not.toContain("karven-logo");
    });
  });

  // ---- P2: itinerary-module list pages (AQA-028) ----
  const P2: ReadonlyArray<readonly [string, string, string]> = [
    ["library", "library/LibraryClient.tsx", "Library"],
    ["templates", "templates/TemplatesClient.tsx", "Templates"],
  ];
  for (const [name, rel, crumb] of P2) {
    describe(`${name} (itinerary module)`, () => {
      const src = read(rel);
      it("renders one PageHeader with Dashboard -> Itineraries -> section", () => {
        expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
        expect(countOf(src, "<PageHeader")).toBe(1);
        expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
        expect(src).toContain('{ label: "Itineraries" }');
        expect(src).toContain(`{ label: "${crumb}" }`);
      });
      it("keeps ItinerariesNav exactly once via sectionNav + the AQA-028 href=/dashboard literal", () => {
        expect(src).toContain('import ItinerariesNav from "@/components/nav/ItinerariesNav"');
        expect(countOf(src, "<ItinerariesNav")).toBe(1);
        expect(src).toContain("sectionNav={<ItinerariesNav />}");
        expect(src).toContain('href="/dashboard"');
      });
      it("drops the ad-hoc logo header", () => {
        expect(src).not.toContain("karven-logo");
      });
    });
  }

  // Library keeps ONE <h1> — the "open tour" detail overlay (a separate view), not the list header.
  it("library's only remaining <h1> is the open-tour overlay (list header is the PageHeader)", () => {
    const src = read("library/LibraryClient.tsx");
    expect(countOf(src, "<h1")).toBe(1);
    expect(src).toContain("{open.name}</h1>");
  });

  // Templates list has no leftover ad-hoc h1 (title moved into PageHeader).
  it("templates list drops its ad-hoc <h1>", () => {
    expect(read("templates/TemplatesClient.tsx")).not.toContain("<h1");
  });

  // ---- P2: Template detail (server) ----
  describe("templates/[id] (server detail)", () => {
    const src = read("templates/[id]/page.tsx");
    it("renders one PageHeader with the 4-level Dashboard -> Itineraries -> Templates -> {name} crumb", () => {
      expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
      expect(countOf(src, "<PageHeader")).toBe(1);
      expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
      expect(src).toContain('{ label: "Itineraries" }');
      expect(src).toContain('{ label: "Templates", href: "/templates" }');
      expect(src).toContain("{ label: tpl.name }");
    });
    it("stays a server component and keeps the Use / Recalculate actions", () => {
      expect(src).not.toContain('"use client"');
      expect(src).toContain("Use for a partner");
      expect(src).toContain("Recalculate");
      expect(src).not.toContain("karven-logo");
      expect(src).not.toContain("<h1");
    });
  });
});
