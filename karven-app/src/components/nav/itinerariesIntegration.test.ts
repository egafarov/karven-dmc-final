// P2-CORE-2D B3 — Page & Dashboard integration tests (static source pins + B1 model reuse).
// The five module clients require router/server-action context and the Dashboard is an async server
// component hitting Supabase, so neither renders under react-dom/server. Per repo convention we assert
// integration via stable source pins (readFileSync) plus reuse of the frozen B1 model.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ITINERARIES_NAV_ITEMS } from "../../lib/nav/itinerariesNav";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const read = (rel: string): string => readFileSync(resolve(SRC, rel), "utf8");
const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

const CLIENTS: Record<string, string> = {
  quote: "app/quote/QuoteClient.tsx",
  quotations: "app/quotations/QuotationsClient.tsx",
  constructor: "app/constructor/ConstructorClient.tsx",
  templates: "app/templates/TemplatesClient.tsx",
  library: "app/library/LibraryClient.tsx",
};
const DASH = "app/dashboard/page.tsx";
const dash = read(DASH);
const ITIN_ROUTES = ["/quote", "/quotations", "/constructor", "/templates", "/library"];
const MODULE_ROUTES = [
  "/reservations", "/partners", "/hotels", "/landmarks", "/restaurants", "/guides", "/transport",
  "/optionals", "/extra-services", "/reports", "/settings", "/offices", "/users", "/pricing",
];

describe("CORE-2D B3 — five-page integration (§11.1–10)", () => {
  for (const [key, rel] of Object.entries(CLIENTS)) {
    it(`${key}: imports the shared component from one canonical path`, () => {
      expect(
        /import\s+ItinerariesNav\s+from\s+["'][^"']*components\/nav\/ItinerariesNav["']/.test(read(rel)),
      ).toBe(true);
    });
  }
  it("6: each target mounts exactly one self-closing <ItinerariesNav />", () => {
    for (const rel of Object.values(CLIENTS)) {
      const src = read(rel);
      expect(count(src, /<ItinerariesNav\b/g)).toBe(1);
      expect(src).toContain("<ItinerariesNav />");
    }
  });
  it("7: no non-target page imports the shared component", () => {
    const importers: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        const rel = p.replace(/\\/g, "/");
        if (rel.includes("components/nav/")) continue;
        if (/components\/nav\/ItinerariesNav/.test(readFileSync(p, "utf8"))) importers.push(rel.slice(rel.indexOf("src/")));
      }
    };
    walk(SRC);
    expect(importers.sort()).toEqual([
      "src/app/constructor/ConstructorClient.tsx",
      "src/app/library/LibraryClient.tsx",
      "src/app/quotations/QuotationsClient.tsx",
      "src/app/quote/QuoteClient.tsx",
      "src/app/templates/TemplatesClient.tsx",
    ]);
  });
  it("8: the shared nav is not duplicated inline in any target or the dashboard", () => {
    for (const rel of [...Object.values(CLIENTS), DASH]) {
      expect(read(rel).includes('aria-label="Itineraries"')).toBe(false);
      expect(read(rel).includes("aria-label={ITINERARIES_LABEL}")).toBe(false);
    }
  });
  it("9: the ← Dashboard link remains on every target", () => {
    for (const rel of Object.values(CLIENTS)) expect(read(rel).includes('href="/dashboard"')).toBe(true);
  });
  it("10: no target introduced an /itineraries route", () => {
    // route literal `"/itineraries"`, not the itinerariesNav module import path
    for (const rel of Object.values(CLIENTS)) expect(read(rel).includes('"/itineraries"')).toBe(false);
  });
});

describe("CORE-2D B3 — dashboard grouping (§11.11–22)", () => {
  it("11: dashboard imports the B1 navigation model", () => {
    expect(/import\s*\{[^}]*ITINERARIES_NAV_ITEMS[^}]*\}\s*from\s*["'][^"']*lib\/nav\/itinerariesNav["']/.test(dash)).toBe(true);
    expect(dash.includes("ITINERARIES_LABEL")).toBe(true);
  });
  it("12: a visible Itineraries section is rendered from the model", () => {
    expect(dash.includes("{ITINERARIES_LABEL}")).toBe(true);
    expect(count(dash, /ITINERARIES_NAV_ITEMS\.map/g)).toBe(1);
  });
  it("13: the model exposes exactly five itinerary cards", () => {
    expect(ITINERARIES_NAV_ITEMS).toHaveLength(5);
  });
  it("14: exact B1 order is preserved", () => {
    expect(ITINERARIES_NAV_ITEMS.map((i) => i.id)).toEqual([
      "new_quotation", "saved_quotations", "itinerary_constructor", "templates", "tour_library",
    ]);
  });
  it("15: exact hrefs are preserved", () => {
    expect(ITINERARIES_NAV_ITEMS.map((i) => i.href)).toEqual(ITIN_ROUTES);
  });
  it("16: exact descriptions are preserved and rendered via the model field", () => {
    expect(dash.includes("{c.description}")).toBe(true);
    ITINERARIES_NAV_ITEMS.forEach((i) => expect(i.description.trim().length).toBeGreaterThan(0));
  });
  it("17: no /itineraries link on the dashboard", () => {
    // route literal `"/itineraries"`, not the itinerariesNav module import path
    expect(dash.includes('"/itineraries"')).toBe(false);
  });
  it("18: no duplicate 'Quotation Builder' card", () => {
    expect(dash.includes("Quotation Builder")).toBe(false);
  });
  it("19: the five itinerary routes are absent from the general Modules (navCards) collection", () => {
    for (const r of ITIN_ROUTES) expect(dash.includes(`href: "${r}"`)).toBe(false);
  });
  it("20: all existing non-itinerary cards remain", () => {
    for (const r of MODULE_ROUTES) expect(dash.includes(`href: "${r}"`)).toBe(true);
  });
  it("21: non-itinerary module order is unchanged", () => {
    const positions = MODULE_ROUTES.map((r) => dash.indexOf(`href: "${r}"`));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
  it("22: itinerary routes render exactly once (single model map, no literals)", () => {
    expect(count(dash, /ITINERARIES_NAV_ITEMS\.map/g)).toBe(1);
    for (const r of ITIN_ROUTES) expect(dash.includes(`"${r}"`)).toBe(false);
  });
});

describe("CORE-2D B3 — accessibility & regression safeguards (§11.23–30)", () => {
  const NAV = read("components/nav/ItinerariesNav.tsx");
  it("23: the shared nav component is unchanged and remains semantic", () => {
    expect(NAV.includes("aria-label={ITINERARIES_LABEL}")).toBe(true);
    expect(NAV.includes('aria-current={isActive ? "page" : undefined}')).toBe(true);
  });
  it("24: integration adds no aria-current logic in clients or dashboard", () => {
    for (const rel of [...Object.values(CLIENTS), DASH]) expect(read(rel).includes("aria-current")).toBe(false);
  });
  it("25: no duplicate nav; the dashboard groups with cards, not the sub-nav bar", () => {
    expect(dash.includes("<ItinerariesNav")).toBe(false);
    for (const rel of Object.values(CLIENTS)) expect(count(read(rel), /<ItinerariesNav\b/g)).toBe(1);
  });
  it("26: no auth/permission filtering is introduced on the nav", () => {
    expect(dash.includes("ITINERARIES_NAV_ITEMS.filter")).toBe(false);
    for (const rel of Object.values(CLIENTS)) expect(read(rel).includes("<ItinerariesNav />")).toBe(true);
  });
  it("27: the shared nav introduces no router push/redirect", () => {
    for (const t of ["router.push", "router.replace", "useRouter", "redirect("]) {
      expect(NAV.includes(t), `nav references ${t}`).toBe(false);
    }
  });
  it("28: the B1 model is frozen and only mapped (never mutated) by the dashboard", () => {
    expect(Object.isFrozen(ITINERARIES_NAV_ITEMS)).toBe(true);
    expect(dash.includes("ITINERARIES_NAV_ITEMS.push")).toBe(false);
    expect(/ITINERARIES_NAV_ITEMS\s*\[/.test(dash)).toBe(false);
  });
  it("29: business logic is preserved in each client", () => {
    expect(read(CLIENTS.quote)).toContain("@/lib/pricing/engine");
    expect(read(CLIENTS.quotations)).toContain("convertToReservation");
    expect(read(CLIENTS.constructor)).toContain("savePlanItems");
    expect(read(CLIENTS.templates)).toContain("deleteTemplate");
    expect(read(CLIENTS.library)).toContain("filterTours");
  });
  it("30: no new /itineraries route file or directory is introduced", () => {
    expect(existsSync(resolve(SRC, "app/itineraries"))).toBe(false);
  });
});
