// P2-CORE-2D B2 — Shared Itineraries navigation component tests.
// Presentational core rendered via react-dom/server (node env, no jsdom, no next-navigation mock),
// matching the repo convention (see ItineraryReadviewPanel.test / vitest.config.ts F5.1).
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ItinerariesNavView } from "./ItinerariesNav";
import { ITINERARIES_LABEL, ITINERARIES_NAV_ITEMS } from "../../lib/nav/itinerariesNav";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const COMPONENT_SRC = readFileSync(resolve(SRC, "components/nav/ItinerariesNav.tsx"), "utf8");

const render = (pathname: string): string =>
  renderToStaticMarkup(<ItinerariesNavView pathname={pathname} />);
const anchors = (html: string): string[] => html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
const hrefOf = (a: string): string => (a.match(/href="([^"]*)"/) ?? ["", ""])[1];
const textOf = (a: string): string => (a.match(/>([^<]*)<\/a>/) ?? ["", ""])[1];
const currentAnchors = (html: string): string[] =>
  anchors(html).filter((a) => a.includes('aria-current="page"'));

const expectActive = (pathname: string, expectedHref: string, expectedLabel: string): void => {
  const cur = currentAnchors(render(pathname));
  expect(cur).toHaveLength(1);
  expect(hrefOf(cur[0])).toBe(expectedHref);
  expect(textOf(cur[0])).toBe(expectedLabel);
};

describe("ItinerariesNav — structure & model reuse (§9.1–8)", () => {
  const html = render("/quote");
  it("1: renders a single semantic <nav>", () => {
    expect(html).toContain("<nav");
    expect(html).toContain("</nav>");
    expect((html.match(/<nav\b/g) ?? []).length).toBe(1);
  });
  it("2: accessible name is 'Itineraries'", () => {
    expect(html).toContain(`aria-label="${ITINERARIES_LABEL}"`);
    expect(ITINERARIES_LABEL).toBe("Itineraries");
  });
  it("3: renders exactly five links", () => {
    expect(anchors(html)).toHaveLength(5);
  });
  it("4: labels appear in B1 order", () => {
    expect(anchors(html).map(textOf)).toEqual(ITINERARIES_NAV_ITEMS.map((i) => i.label));
  });
  it("5: hrefs match B1 exactly and in order", () => {
    expect(anchors(html).map(hrefOf)).toEqual(ITINERARIES_NAV_ITEMS.map((i) => i.href));
  });
  it("6: descriptions are not rendered", () => {
    ITINERARIES_NAV_ITEMS.forEach((i) => expect(html).not.toContain(i.description));
  });
  it("7: no /itineraries link", () => {
    expect(html).not.toContain('href="/itineraries"');
  });
  it("8: no duplicate 'Quotation Builder' item", () => {
    expect(html).not.toContain("Quotation Builder");
  });
});

describe("ItinerariesNav — active state (§9.9–18)", () => {
  it("9: /quote marks New Quotation current", () => expectActive("/quote", "/quote", "New Quotation"));
  it("10: /quote/multi marks New Quotation current", () =>
    expectActive("/quote/multi", "/quote", "New Quotation"));
  it("11: /quotations marks Saved Quotations current", () =>
    expectActive("/quotations", "/quotations", "Saved Quotations"));
  it("12: quotation detail marks Saved Quotations current", () =>
    expectActive("/quotations/449c8b2f", "/quotations", "Saved Quotations"));
  it("13: Sales Itinerary detail marks Saved Quotations current", () =>
    expectActive("/quotations/449c8b2f/sales-itinerary", "/quotations", "Saved Quotations"));
  it("14: /constructor marks Itinerary Constructor current", () =>
    expectActive("/constructor", "/constructor", "Itinerary Constructor"));
  it("15: template detail marks Templates current", () =>
    expectActive("/templates/tmpl-1", "/templates", "Templates"));
  it("16: /library marks Tour Library current", () =>
    expectActive("/library", "/library", "Tour Library"));
  it("17: unknown path marks no link current", () => {
    expect(currentAnchors(render("/dashboard"))).toHaveLength(0);
    expect(currentAnchors(render("/reservations"))).toHaveLength(0);
  });
  it("18: exactly one aria-current for a known route", () => {
    expect((render("/templates").match(/aria-current="page"/g) ?? []).length).toBe(1);
  });
});

describe("ItinerariesNav — accessibility & invariants (§9.19–28)", () => {
  it("19: inactive links omit aria-current", () => {
    const html = render("/quote");
    expect(currentAnchors(html)).toHaveLength(1);
    expect(anchors(html).length - currentAnchors(html).length).toBe(4);
  });
  it("20: all interactive items are native anchors (no button/input/form)", () => {
    const html = render("/quote");
    expect(anchors(html)).toHaveLength(5);
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<form");
  });
  it("21: every link has non-empty accessible text", () => {
    anchors(render("/quote")).forEach((a) => expect(textOf(a).trim().length).toBeGreaterThan(0));
  });
  it("22: no duplicate interactive copy of the nav", () => {
    const html = render("/quote");
    expect((html.match(/<nav\b/g) ?? []).length).toBe(1);
    expect(anchors(html)).toHaveLength(5);
  });
  it("23: active identity carries a non-color-only signal (weight + aria-current)", () => {
    const cur = currentAnchors(render("/quote"))[0];
    expect(cur).toContain('aria-current="page"');
    expect(cur).toContain("font-semibold");
  });
  it("24: DOM order matches the model order", () => {
    const html = render("/library");
    const positions = ITINERARIES_NAV_ITEMS.map((i) => html.indexOf(`href="${i.href}"`));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
  it("25: rendering does not mutate ITINERARIES_NAV_ITEMS", () => {
    const snapshot = JSON.stringify(ITINERARIES_NAV_ITEMS);
    ["/quote", "/quotations/x/sales-itinerary", "/templates/y", "/dashboard", "", "/"].forEach(render);
    expect(JSON.stringify(ITINERARIES_NAV_ITEMS)).toBe(snapshot);
  });
  it("26: routes come from the B1 model, not duplicated literals", () => {
    expect(COMPONENT_SRC).toContain('from "../../lib/nav/itinerariesNav"');
    ["/quote", "/quotations", "/constructor", "/templates", "/library"].forEach((r) =>
      expect(COMPONENT_SRC.includes(`"${r}"`)).toBe(false));
  });
  it("27: no auth/permission metadata or filtering", () => {
    for (const t of ["permission", "role", "canAccess", "hasRole", ".filter("]) {
      expect(COMPONENT_SRC.includes(t), `component references ${t}`).toBe(false);
    }
  });
  it("28: render has no navigation side effect (declarative only)", () => {
    for (const t of ["router.push", "router.replace", "useRouter", "redirect("]) {
      expect(COMPONENT_SRC.includes(t), `component calls ${t}`).toBe(false);
    }
    expect(typeof render("/quote")).toBe("string");
  });
});

describe("ItinerariesNav — client wrapper & no-integration pins", () => {
  it("29: is a client component that reads usePathname()", () => {
    expect(COMPONENT_SRC.includes('"use client"')).toBe(true);
    expect(COMPONENT_SRC.includes("usePathname")).toBe(true);
  });
  it("30: empty / root / unknown pathname yields no active item", () => {
    ["", "/", "/settings", "/random"].forEach((p) =>
      expect(currentAnchors(render(p))).toHaveLength(0));
  });
  it("31: imported only by the five approved module clients (B3 integration)", () => {
    const importers: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) {
          walk(p);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        const rel = p.replace(/\\/g, "/");
        if (rel.includes("components/nav/")) continue;
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*components\/nav\/ItinerariesNav/.test(readFileSync(p, "utf8"))) {
          importers.push(rel.slice(rel.indexOf("src/")));
        }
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
});
